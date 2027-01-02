// Read-only access to the book catalog (catalog/ pipeline, D-023).
// Goodreads model: a work groups editions; ratings and reviews belong to the work.
// The pipeline adds serving columns over time (popularity, registered, subjects …):
// queries check which exist and fall back, so the app works on any build.
import "server-only";
import { demoOffer, demoOffersOn, isDemoPartner } from "@/server/catalog/demo-offers";
import { Pool } from "pg";
import { CLASSIC_UNTIL, GENRES, genreHas, genreOfSubjectParam, genresOfSubjects, getGenre, NO_BANGLA_MARK, TOPIC_MARK, type Genre, type Period } from "@/lib/genres";
import { TOPICS } from "@/lib/topics";
import { type MagazineAbout, majorAuthors, type Placed, type SeriesKind } from "@/lib/catalog-series";
import { type BookType, SCRIPTURE_PAGES, bookType } from "@/lib/book-types";
import { LIST_TYPES, type ListType, PAGE, pageCount } from "@/lib/catalog-params";
import { fieldHas, getStudyField, STUDY_FIELDS } from "@/lib/study";
import { byFaith, SACRED_MAKER, sacredCover, sacredCoverSql, type SacredCredit, type SacredShelf, sacredText } from "@/server/catalog/sacred";
import { unstable_cache } from "next/cache";
import { latinPhonKey } from "./phon";
import THEME_WORDS from "./theme-words.json";

const g = globalThis as unknown as { catalogPool2?: Pool };
const pool =
  g.catalogPool2 ??
  new Pool({
    connectionString: process.env.CATALOG_DATABASE_URL ?? "postgresql://boio:boio_local_only@127.0.0.1:5433/boio_catalog",
    max: 5,
    // During a pipeline rebuild the serving view is locked: fail fast (pages show their
    // offline state, Discover serves cached rails) instead of piling up waiting requests.
    lock_timeout: 2000,
    statement_timeout: 8000,
  });
if (process.env.NODE_ENV !== "production") g.catalogPool2 = pool;

/**
 * True when the catalog can't answer right now rather than the request being wrong: a pipeline
 * rebuild holds its tables (lock timeout 55P03, statement timeout 57014) or the database is down.
 * Pages render a "being updated" state for these instead of an error.
 */
export function isCatalogUnavailable(e: unknown): boolean {
  const code = (e as { code?: string } | null)?.code;
  return code === "55P03" || code === "57014" || code === "ECONNREFUSED" || code === "57P03";
}

/** The live catalog snapshot (snap_meta, catalog/boio_catalog/snapshot.py), "local" on a build DB. Checked once a minute. */
let catalogVer: { at: number; v: string } | null = null;
export async function catalogVersion(): Promise<string> {
  if (catalogVer && Date.now() - catalogVer.at < 60_000) return catalogVer.v;
  let v = "local";
  try {
    const { rows } = await pool.query<{ name: string }>("SELECT name FROM snap_meta.version WHERE state = 'live' LIMIT 1");
    v = rows[0]?.name ?? "local";
  } catch {}
  catalogVer = { at: Date.now(), v };
  return v;
}

/**
 * Results shared by every visitor (Discover and genre rails, genre counts, top authors), kept on
 * disk by Next's data cache: they survive restarts, a stale copy is served while a fresh one is
 * computed in the background, and a new catalog snapshot starts a new key. A cold query here
 * takes seconds on the 1 GB server; a cached one, milliseconds. A cover taken down or put back also
 * starts new keys: a rights holder's request can't wait hours (D-078). Under a new key the last answer is
 * given while the new one is computed (seconds): no visitor waits for a snapshot or a cover. The stored
 * copy of a cover taken down is refused by its own route at once (coverTakenDown).
 */
type Kept = { stamp: string; at: number; v: unknown };
const lastingMem = new Map<string, Kept>();
const lastingBusy = new Map<string, Promise<unknown>>();
const LASTING_MEM = 300;
/** Raise it when what a kept list holds or means changes: the key no longer sees the code (see pageCached). */
const LIST_SHAPE = "1";
/** How long memory answers before asking the disk cache, which knows when six hours are over. */
const LASTING_LOOK = 5 * 60_000;
/**
 * Renewals nobody waits for run one after another. A new snapshot makes every kept list stale at once, and one
 * list can take two connections: all together they held the whole pool, and a page not yet kept waited behind them.
 */
let renewals: Promise<unknown> = Promise.resolve();
function inLine<T>(compute: () => Promise<T>): Promise<T> {
  const p = renewals.then(compute);
  renewals = p.catch(() => {});
  return p;
}
const atOnce = <T>(compute: () => Promise<T>): Promise<T> => compute();
async function lasting<T>(key: string, compute: () => Promise<T>): Promise<T> {
  const [ver, { covers }] = await Promise.all([catalogVersion(), editStamps()]);
  const stamp = `${ver}|${covers}`;
  const renew = (run: typeof inLine): Promise<T> => {
    const id = `${stamp}|${key}|${run === inLine}`; // a visitor never joins a renewal that is still in line
    const busy = lastingBusy.get(id);
    if (busy) return busy as Promise<T>;
    // Bound, as in pageCached: the key stays the same from one build to the next.
    const p = unstable_cache((() => run(compute)).bind(null), ["catalog", LIST_SHAPE, ver, covers, key], { revalidate: 6 * 60 * 60 })()
      .then((v) => {
        lastingMem.delete(key);
        lastingMem.set(key, { stamp, at: Date.now(), v });
        if (lastingMem.size > LASTING_MEM) lastingMem.delete(lastingMem.keys().next().value!);
        return v;
      })
      .finally(() => lastingBusy.delete(id));
    lastingBusy.set(id, p);
    return p;
  };
  const m = lastingMem.get(key);
  if (!m) return renew(atOnce);
  if (m.stamp !== stamp || Date.now() - m.at > LASTING_LOOK) void renew(inLine).catch(() => {});
  return m.v as T;
}

/**
 * Staff, owner and curator edits apply to catalog.* at once and always add or delete a
 * catalog.override row (review.ts setField / revertOverride), so `edits` changes with every edit (and
 * with a book marked as about a person);
 * `covers` changes when a cover is taken down or put back (cover_block decisions).
 * Checked once a minute; catalogEdited() makes this process see an edit at once.
 */
type EditStamps = { edits: string; covers: string };
let editStampMemo: { at: number; v: EditStamps } | null = null;
async function editStamps(): Promise<EditStamps> {
  if (editStampMemo && Date.now() - editStampMemo.at < 60_000) return editStampMemo.v;
  let v: EditStamps = { edits: "0", covers: "0" };
  try {
    const { rows } = await pool.query<EditStamps>(
      `SELECT (SELECT count(*) || ':' || coalesce(max(created_at)::text, '') FROM catalog.override)
                || (SELECT ':' || count(*) || ':' || coalesce(max(id), 0) FROM catalog.decision WHERE kind = 'about_person' AND revoked_at IS NULL) AS edits,
              (SELECT count(*) || ':' || coalesce(max(id), 0) FROM catalog.decision WHERE kind = 'cover_block' AND revoked_at IS NULL) AS covers`,
    );
    v = rows[0] ?? v;
  } catch {}
  editStampMemo = { at: Date.now(), v };
  return v;
}

/** Call after writing to catalog.* so the next page read here sees the change. */
export function catalogEdited(): void {
  editStampMemo = null;
}

/**
 * One entity's page data (book, author, publisher pages): the same for every visitor, so it is kept
 * on disk like the rails (lasting). The key holds the snapshot, the edit stamp (an edit shows within
 * a minute, at once for its editor's server) and the day in Dhaka (today's edition and cover rotate daily).
 * Next adds the callback's source to the key, and a build may rename its variables: bound, every callback reads
 * the same, so a deploy keeps what is kept. Two askers of one page (its metadata and itself) share the work.
 * Never call one cached function inside another's compute: Next does not read the cache there.
 */
const PAGE_SHAPE = "12"; // raise it when what a page's data holds changes: pages kept by older code are then not used
const pageBusy = new Map<string, Promise<unknown>>();
async function pageCached<T>(kind: string, id: string, compute: () => Promise<T>): Promise<T> {
  const [ver, stamp] = await Promise.all([catalogVersion(), editStamps()]);
  const parts = ["catalog-page", PAGE_SHAPE, ver, stamp.edits, stamp.covers, dhakaDay(), kind, id];
  const key = parts.join("|");
  const busy = pageBusy.get(key) as Promise<T> | undefined;
  if (busy) return busy;
  const p = unstable_cache(compute.bind(null), parts, { revalidate: 6 * 60 * 60 })().finally(() => pageBusy.delete(key));
  pageBusy.set(key, p);
  return p;
}
/** The day serving.daily_pick rotates by (002_serving.sql): Dhaka is UTC+6 all year. */
const dhakaDay = () => new Date(Date.now() + 6 * 60 * 60_000).toISOString().slice(0, 10);

export type WorkHit = {
  work_id: string;
  title: string;
  title_rom: string | null;
  /** As the Bangla view shows them; authors_en: the English view (nameIn, lib/names.ts). */
  authors: string | null;
  authors_en?: string | null;
  year: number | null;
  lang: string | null;
  publisher_bn: string | null;
  publisher_en: string | null;
  edition_count: number;
  cover_url: string | null;
  /** URL key (/book/<slug>); null on builds without catalog.slug. */
  slug: string | null;
  /** Its book type as stored (lib/book-types.ts bookType); null = a book. */
  kind_hint?: string | null;
  /** With no author: who else made it, for the line under the title. */
  maker?: { role: "editor" | "compiler" | "translator" | "author"; name: string; alt: string | null } | null;
  /** We hold no Bangla edition of this foreign book (D-095); lists tag it. */
  no_bangla?: boolean;
  /** Only on a person's list: their role(s) on this work, e.g. "translator". */
  role?: string | null;
  /** single | collection | part | periodical; null on builds without catalog.work.kind. */
  kind?: WorkKind | null;
  /** A collection's volume label in its series ("ভলিউম ১/২"), when the series numbers volumes. */
  volume?: string | null;
  /** Only on a publisher's list, for a work with several editions: that publisher's edition (its cover and year are shown). */
  edition_id?: string | null;
  /** Only when looked up by id: the middle page count of its editions, for how thick its spine is drawn. */
  pages?: number | null;
};

export type Offer = {
  seller: string;
  url: string | null;
  price_bdt: string | null;
  seen_at: string | null;
  /** Display name [en, bn]; demo shops carry it, partner sellers will too. */
  seller_name?: [string, string];
  /** The price before the shop's discount (taka), when known. */
  list_bdt?: string | null;
  delivery_days?: number | null;
  in_stock?: boolean;
  /** A fictional demo shop (demo-offers.ts): labelled Demo, never a real link. */
  demo?: boolean;
};

export type Edition = {
  id: string;
  isbn13: string | null;
  claimed_isbns: string[];
  title: string;
  title_rom: string | null;
  subtitle: string | null;
  publisher: string | null;
  publisher_id: string | null;
  publisher_slug: string | null;
  /** The author published it (docs/catalog/publishers.md "Publishers": confirmed or likely, never a suspect source value). */
  self_published: boolean;
  pub_year: number | null;
  pages: number | null;
  lang: string | null;
  format: string | null;
  edition_stmt: string | null;
  /** Which volume of a one-book work it is ("2", "1-2"; D-122); null: the whole book. */
  volume: string | null;
  price_bdt: string | null;
  price_date: string | null;
  cover_url: string | null;
  offers: Offer[];
  /** Who this edition credits (catalog.contribution): person ids and roles, in credit order. */
  credits: { id: string; role: string }[];
  /** Data level for the edition rule (D-034; one volume of the book comes after a complete edition): 1 cover + ISBN, 2 cover, 3 ISBN, 4 neither, 5 ebook or audiobook. */
  level: number;
};

/**
 * One translation of a work (serving.work_translation): editions sharing a language and translator set.
 * No translator in a language other than the original means "translator unknown", not original.
 */
export type Translation = {
  lang: string;
  translators: string;
  translator_ids: string[];
  edition_count: number;
  edition_ids: string[];
  first_year: number | null;
  last_year: number | null;
  is_original: boolean;
};

/** Another work this one adapts, or that adapts it (catalog.work_relation). `detail`: graphic_novel, abridged … */
export type RelatedWork = { id: string; slug: string | null; title: string; detail: string | null; cover_url: string | null; authors: string | null; authors_en?: string | null };

export type Work = {
  id: string;
  slug: string | null;
  title: string;
  title_rom: string | null;
  /** What title_rom is: the title spelt in English letters, translated, or the Bangla title. */
  second_kind?: "spelling" | "translation" | "bangla" | null;
  orig_title: string | null;
  orig_lang: string | null;
  subtitle: string | null;
  first_year: number | null;
  description: string | null;
  description_source: string | null;
  description_url: string | null;
  /** English text of a Boi-O summary (description_source 'boio'; description is the Bangla one). */
  description_en?: string | null;
  authors: { id: string; slug: string | null; name: string; alt: string | null; role: string }[];
  subjects: string[];
  editions: Edition[];
  /** One book printed in volumes (D-122): how many there are, and the pages of the whole when known. */
  one_book: { volumes: number; pages?: number } | null;
  /** The edition shown when the reader has not chosen one (D-034): today's pick among the best-level editions. */
  default_edition_id: string | null;
  /** In display order. Empty on builds without serving.work_translation. */
  translations: Translation[];
  adaptations: RelatedWork[];
  adapted_from: RelatedWork[];
  /** Part B (catalog/sql/004_series.sql). single | collection | part | periodical; 'single' on older builds. */
  kind: WorkKind;
  /** A sacred text: what our list says of it (server/catalog/sacred.ts). */
  sacred?: { cover: string; about: { bn: string; en: string }; credit?: SacredCredit };
  /** Book type (docs/catalog/types.md "Book types", lib/book-types.ts): what readers can do with it. */
  type: BookType;
  /** A collection's contents in order; an item links to its work only when the catalog matched it. */
  contents: ContentItem[];
  /** Collections that hold this work (detail = its position there). */
  contained_in: RelatedWork[];
  /** For a part: the whole work (detail = this part's position, e.g. "১ম পর্ব"). */
  part_of: RelatedWork | null;
  /** Series this work belongs to, with its neighbours. */
  series: SeriesRef[];
  /**
   * An anthology (docs/catalog/types.md "Anthologies"): 4+ main authors, or Contents by 2+ authors
   * outside a series. The page credits the editors or "X, Y and N others"; About the author shows
   * the editors only.
   */
  anthology: boolean;
  /** Who a book by others is about: a memorial volume, a biography (decision about_person). */
  about: { id: string; slug: string | null; name: string; alt: string | null }[];
  /** Notable pieces in this book that have their own page (catalog.piece_in), not already in `contents`. */
  pieces: (PieceRef & { detail: string | null })[];
};

/** A poem, short story, novella or essay with its own page (docs/catalog/pieces.md "Pieces"). Not a catalog work. */
export type PieceKind = "poem" | "story" | "novella" | "essay";
export type PieceRef = { id: string; slug: string | null; title: string; title_en: string | null; kind: PieceKind; year: number | null };
export type Piece = PieceRef & {
  author: { id: string; slug: string | null; name: string; alt: string | null };
  /** Bangla Wikisource text, only when public domain (author died before 1955). */
  read_url: string | null;
  /** Catalog books that hold it (published in, contents, a poem's eponymous book). */
  books: (RelatedWork & { evidence: "edition" | "published_in" | "contents" | "title" })[];
  /** The public-domain text to read here (catalog.piece_text): a sanitized fragment, checked again when rendered. */
  text: { html: string; source_url: string; chars: number } | null;
  /** Freely licensed recordings (catalog.piece_audio), public-domain pieces only. */
  audio: PieceAudio[];
  /** The author's previous / next piece of the same kind (by year, then Bangla title). */
  nav: { prev: PieceRef | null; next: PieceRef | null; index: number; total: number };
};
export type PieceAudio = { file: string; url: string; licence: string; licence_url: string | null; artist: string | null; duration_s: number | null };

/** periodical: a magazine issue (docs/catalog/taking-in.md "What is a catalog entry"), always unlisted. */
export type WorkKind = "single" | "collection" | "part" | "periodical";
export type ContentItem = {
  position: number;
  title: string;
  author: string | null;
  work: RelatedWork | null;
  /** The item's own page when it is a notable piece (catalog.piece_in, evidence contents). */
  piece?: Pick<PieceRef, "id" | "slug" | "kind"> | null;
};
/** A work's place in a series; prev/next are the neighbouring books (or collections, for a collection). */
export type SeriesRef = {
  id: string;
  slug: string | null;
  title: string;
  position: string | null;
  is_collection: boolean;
  /** The publisher's set this volume is in ("ঐতিহ্য", or "বিশ্বভারতী · কালানুক্রমিক"): prev and next stay in it. */
  set: string | null;
  set_key: string | null;
  prev: (RelatedWork & { position: string | null }) | null;
  next: (RelatedWork & { position: string | null }) | null;
};
/** A collection's listed contents on the series page (titles; key set when the catalog linked the work). */
export type SeriesContent = { title: string; key: string | null };
export type SeriesItem = WorkHit & Pick<Placed, "position" | "sort_key" | "set_publisher" | "set_tag"> & { kind: WorkKind; contents?: SeriesContent[] };
export type Series = { id: string; slug: string | null; title: string; title_rom: string | null; kind: SeriesKind; about?: MagazineAbout | null; books: SeriesItem[]; collections: SeriesItem[] };

export type Sort = "relevance" | "popular" | "newest";
/**
 * A store bundle found by ISBN (catalog.bundle, catalog/sql/007_bundle.sql): not a catalog entry and
 * never a book page. `works` are the books inside that still exist and aren't hidden (often none).
 */
export type Bundle = { isbn13: string; title: string; works: WorkHit[] };
export type ListParams = {
  q?: string;
  lang?: string;
  sort?: Sort;
  subject?: string;
  /** Boi-O genre slugs (lib/genres.ts); several = any of them. */
  genre?: string[];
  /** A topic (lib/topics.ts), on top of everything else. */
  topic?: string;
  era?: "classic";
  period?: Period;
  author?: string;
  publisher?: string;
  /** Leave this work out (More by this author). */
  exclude?: string;
  /** Only these book types, listed or not (lib/catalog-params.ts LIST_TYPES). */
  type?: ListType;
  /** With type "study": a field of study (lib/study.ts). */
  field?: string;
  /**
   * With `author`: anthologies are left out of an author's list (unless they edited it) and
   * "only" lists just those ("Appears in"). docs/catalog/types.md "Anthologies".
   */
  anthology?: "only";
  offset?: number;
  limit?: number;
  /** Also count all matches (lists without a query only). */
  count?: boolean;
};

// The app shows only catalog.work.description, which the pipeline fills from the sources in
// DISPLAY_DESCRIPTION_SOURCES (catalog/boio_catalog/formulas.py; Wikipedia only today, shown as
// "Source: Wikipedia" linked to the article). Other candidates sit in catalog.description, unread here.
// Extra guard: Rokomari text (not cleared for public use) stays hidden in production even if
// a build were to display it, unless CATALOG_SHOW_ROKOMARI_TEXT=1. The only place this is decided.
// Anything that advertises a description (e.g. serving.has_description) must go through this too.
const SHOW_ROKOMARI_TEXT = process.env.NODE_ENV !== "production" || process.env.CATALOG_SHOW_ROKOMARI_TEXT === "1";
const descAllowed = (source: string | null) => SHOW_ROKOMARI_TEXT || source !== "rokomari";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (s: string | undefined): s is string => !!s && UUID.test(s);

// ───────────── which optional serving columns exist (cached briefly) ─────────────
/** Pseudo-column in servingCols(): catalog.slug exists (catalog/sql/003_slugs.sql). */
const SLUGS = "#catalog.slug";
/** Pseudo-column in servingCols(): catalog.work.kind and series tables exist (catalog/sql/004_series.sql). */
const KINDS = "#catalog.work.kind";
/** Pseudo-column in servingCols(): catalog.series names / phon / search keys exist (004_series.sql). */
const SERIES_KEYS = "#catalog.series.names";
/** Pseudo-column in servingCols(): person bios / profiles and work.description_en exist (catalog/sql/008_profiles.sql). */
const PROFILES = "#catalog.person.profile";
/** Pseudo-column in servingCols(): catalog.publisher profile columns exist (catalog/sql/009_publisher_profile.sql). */
const PUB_PROFILE = "#catalog.publisher.visibility";
/** Pseudo-column in servingCols(): notable pieces exist (catalog/sql/010_pieces.sql). */
const PIECES = "#catalog.piece";
/** Pseudo-column in servingCols(): search's word dictionary exists (serving.search_word, 002_serving.sql). */
const SEARCH_WORDS = "#serving.search_word";
/** Pseudo-column in servingCols(): words' phonetic keys exist (serving.search_phon, 002_serving.sql). */
const SEARCH_PHON = "#serving.search_phon";
/** Pseudo-column in servingCols(): catalog.cover.file exists (stored cover copies, D-061, catalog/sql/019_covers.sql). */
const COVER_FILES = "#catalog.cover.file";
/**
 * Covers taken down (live cover_block decisions: source URLs and stored copies' keys, D-078). Read with every
 * cover, because the serving view keeps the old cover until the next release.
 */
const BLOCKED_COVERS = `ARRAY(SELECT v FROM catalog.decision d, unnest(ARRAY[d.data->>'url', d.data->>'file']) v
  WHERE d.kind = 'cover_block' AND d.revoked_at IS NULL AND v IS NOT NULL)`;
/** Whether a stored copy was taken down, for the /covers route (the file itself goes at the next `covers push`). */
let takenDown: { stamp: string; keys: Set<string> } | null = null;
export async function coverTakenDown(key: string): Promise<boolean> {
  const stamp = (await editStamps()).covers;
  if (takenDown?.stamp !== stamp) {
    const { rows } = await pool.query<{ v: string }>(`SELECT unnest(${BLOCKED_COVERS}) AS v`);
    takenDown = { stamp, keys: new Set(rows.map((r) => r.v)) };
  }
  return takenDown.keys.has(key);
}
/**
 * SQL parts picking an edition's cover (catalog.cover cv): another source before Rokomari's (watermarked), our
 * stored copy first; a Rokomari or publisher cover only as a stored copy (D-061); never one taken down.
 */
const EDITION_COVER = (cols: Set<string>) =>
  cols.has(COVER_FILES)
    ? {
        url: "coalesce(cv.file, cv.url)",
        where: `AND (cv.file IS NOT NULL OR cv.source = 'openlibrary') AND NOT cv.url = ANY(${BLOCKED_COVERS}) AND NOT coalesce(cv.file, '') = ANY(${BLOCKED_COVERS})`,
        order: "cv.source = 'rokomari', cv.file IS NULL, cv.url",
      }
    : { url: "cv.url", where: `AND NOT cv.url = ANY(${BLOCKED_COVERS})`, order: "cv.url" };
/** Pseudo-column in servingCols(): shown titles and names exist (catalog/sql/025_shown_titles.sql). */
const SHOWN = "#catalog.title_shown";
let colCache: { at: number; cols: Set<string> } | null = null;
export async function servingCols(): Promise<Set<string>> {
  if (colCache && Date.now() - colCache.at < 30_000) return colCache.cols;
  const { rows } = await pool.query<{ attname: string }>(
    `SELECT attname FROM pg_attribute WHERE attrelid = to_regclass('serving.book_search') AND attnum > 0 AND NOT attisdropped
     UNION ALL SELECT $1 WHERE to_regclass('catalog.slug') IS NOT NULL
     UNION ALL SELECT $2 WHERE to_regclass('catalog.series_entry') IS NOT NULL
       AND EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass('catalog.work') AND attname = 'kind' AND NOT attisdropped)
     UNION ALL SELECT $3 WHERE EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass('catalog.series') AND attname = 'search' AND NOT attisdropped)
       AND to_regproc('catalog.series_fold') IS NOT NULL
     UNION ALL SELECT $4 WHERE EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass('catalog.person') AND attname = 'profile' AND NOT attisdropped)
       AND EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass('catalog.work') AND attname = 'description_en' AND NOT attisdropped)
     UNION ALL SELECT $5 WHERE EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass('catalog.publisher') AND attname = 'visibility' AND NOT attisdropped)
     UNION ALL SELECT $6 WHERE to_regclass('catalog.piece_in_live') IS NOT NULL
     UNION ALL SELECT $7 WHERE to_regclass('serving.search_word') IS NOT NULL
     UNION ALL SELECT $8 WHERE to_regclass('serving.search_phon') IS NOT NULL
     UNION ALL SELECT $9 WHERE EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass('catalog.cover') AND attname = 'file' AND NOT attisdropped)
     UNION ALL SELECT $10 WHERE to_regclass('catalog.title_shown') IS NOT NULL AND to_regclass('catalog.person_script') IS NOT NULL`,
    [SLUGS, KINDS, SERIES_KEYS, PROFILES, PUB_PROFILE, PIECES, SEARCH_WORDS, SEARCH_PHON, COVER_FILES, SHOWN],
  );
  colCache = { at: Date.now(), cols: new Set(rows.map((r) => r.attname)) };
  personScript = colCache.cols.has(SHOWN);
  englishAuthors = colCache.cols.has("authors_en");
  return colCache.cols;
}

// ───────────── URL keys (catalog.slug) ─────────────
export type EntityType = "work" | "person" | "publisher" | "series";
const ETYPES: EntityType[] = ["work", "person", "publisher", "series"];

/** SQL for an entity's primary slug, or NULL when the build has no slug table. */
function slugSql(type: EntityType | null, idExpr: string) {
  if (!type || !ETYPES.includes(type)) return "NULL::text";
  return `(SELECT sl.slug FROM catalog.slug sl WHERE sl.entity_type = '${type}' AND sl.entity_id = ${idExpr} AND sl.is_primary)`;
}
/**
 * A person's name as shown (D-118): Bangla letters for a writer of Bangla, English letters for everyone else
 * (catalog.person_script); NAME_ALT the other spelling. The English view picks its own from the two: nameIn (lib/names.ts).
 */
let personScript = false;
/** A book's writers as the English view shows them (serving.book_search b), NULL on builds without. */
let englishAuthors = false;
export const AUTHORS_EN = () => (englishAuthors ? "b.authors_en" : "NULL::text");
/** A work's title as shown (D-118): catalog.title_shown, unless the title was edited since. */
const SHOWN_TITLE = (col: "title" | "title_rom" | "kind"): string => {
  const ts = `(SELECT ts.${col} FROM catalog.title_shown ts WHERE ts.work_id = work.id AND ts.built = work.title)`;
  if (col === "kind") return personScript ? ts : "NULL::text";
  if (!personScript) return col;
  return col === "title" ? `coalesce(${ts}, title)` : `CASE WHEN ${SHOWN_TITLE("title")} = title AND ${ts} IS NULL THEN title_rom ELSE ${ts} END`;
};
const LATIN_NAME = (p: string) => (personScript ? `EXISTS (SELECT 1 FROM catalog.person_script ps WHERE ps.person_id = ${p}.id)` : "false");
export const NAME = (p = "p") => `CASE WHEN ${LATIN_NAME(p)} THEN coalesce(${p}.name_rom, ${p}.name_bn) ELSE coalesce(${p}.name_bn, ${p}.name_rom) END`;
export const NAME_ALT = (p = "p") => `CASE WHEN ${p}.name_bn IS NOT NULL AND ${p}.name_rom IS NOT NULL THEN CASE WHEN ${LATIN_NAME(p)} THEN ${p}.name_bn ELSE ${p}.name_rom END END`;
const hasSlugs = async () => (await servingCols()).has(SLUGS);

/**
 * A URL key (slug or UUID, old ones included) → the entity's current id and its primary slug.
 * Merged entities are followed through catalog.redirect. Null when the key is unknown or its entity
 * no longer exists (a removed bundle / non-book keeps its slug and key_map rows: 404, no redirect).
 * Hidden works are up to the caller (getWork).
 */
export async function resolveKey(type: EntityType, key: string): Promise<{ id: string; slug: string | null } | null> {
  return pageCached("resolveKey", `${type}:${key.toLowerCase()}`, () => loadResolveKey(type, key));
}

async function loadResolveKey(type: EntityType, key: string): Promise<{ id: string; slug: string | null } | null> {
  const slugs = await hasSlugs();
  let id: string | undefined;
  if (UUID.test(key)) id = await resolveId(key);
  else if (slugs) {
    const { rows } = await pool.query<{ id: string }>(
      `SELECT coalesce(r.new_id, s.entity_id) AS id FROM catalog.slug s
       LEFT JOIN catalog.redirect r ON r.old_id = s.entity_id
       WHERE s.entity_type = $1 AND s.slug = $2`,
      [type, key.toLowerCase()],
    );
    id = rows[0]?.id;
  }
  if (!id) return null;
  const { rows } = await pool.query<{ slug: string | null }>(
    `SELECT ${slugSql(slugs ? type : null, "e.id")} AS slug FROM catalog.${type} e WHERE e.id = $1`,
    [id],
  );
  return rows[0] ? { id, slug: rows[0].slug ?? null } : null;
}

/** A sacred text's card says what our list says, whatever its printings say (docs/catalog/types.md "Scripture"). */
const UNLESS_SACRED = (cols: Set<string>, expr: string, else_ = "NULL") => (cols.has("kind_hint") ? `CASE WHEN b.kind_hint = 'scripture' THEN ${else_} ELSE ${expr} END` : expr);
/** The editor, else the translator, credited on most of its editions. */
const MAKER = `(SELECT json_build_object('role', c.role, 'name', ${NAME("mp")}, 'alt', ${NAME_ALT("mp")})
   FROM catalog.edition me JOIN catalog.contribution c ON c.edition_id = me.id JOIN catalog.person mp ON mp.id = c.person_id
   WHERE me.work_id = b.work_id AND c.role IN ('editor', 'translator')
   GROUP BY c.role, mp.id ORDER BY c.role <> 'translator' DESC, count(*) DESC, min(c.position), mp.id LIMIT 1)`;
const HIT_COLS = (cols: Set<string>) =>
  `b.work_id, b.title, CASE WHEN lower(b.title_rom) <> lower(b.title) THEN b.title_rom END AS title_rom,
   ${UNLESS_SACRED(cols, "b.authors")} AS authors, ${UNLESS_SACRED(cols, AUTHORS_EN())} AS authors_en, ${cols.has("kind_hint") ? "CASE WHEN b.kind_hint = 'controversial' THEN 'private' ELSE b.kind_hint END" : "NULL::text"} AS kind_hint,
   ${UNLESS_SACRED(cols, `CASE WHEN b.authors IS NULL THEN ${MAKER} END`, SACRED_MAKER("b.work_id"))} AS maker, ${UNLESS_SACRED(cols, "b.year")} AS year, ${cols.has("lang") ? "b.lang" : "NULL::text AS lang"},
   ${UNLESS_SACRED(cols, "b.publisher_bn")} AS publisher_bn, ${UNLESS_SACRED(cols, "b.publisher_en")} AS publisher_en,
   ${UNLESS_SACRED(cols, "b.edition_count::int", "1")} AS edition_count, ${COVER()} AS cover_url,
   ${slugSql(cols.has(SLUGS) ? "work" : null, "b.work_id")} AS slug,
   ${cols.has("subjects") ? `coalesce('${NO_BANGLA_MARK}' = ANY(b.subjects), false)` : "false"} AS no_bangla,
   ${
     cols.has(KINDS)
       ? `${UNLESS_SACRED(cols, "(SELECT kw.kind FROM catalog.work kw WHERE kw.id = b.work_id)", "'single'")} AS kind,
          (SELECT ve.position FROM catalog.series_entry ve
           WHERE ve.work_id = b.work_id AND ve.is_collection AND ve.position ~* '(ভলিউম|খণ্ড|volume|vol\\.)' LIMIT 1) AS volume`
       : "NULL::text AS kind, NULL::text AS volume"
   }`;

/** Ends with the work id: without it, books that tie could repeat on, or be missing from, the next page. */
function orderBy(sort: Sort, cols: Set<string>) {
  if (sort === "newest") {
    return `${cols.has("registered") ? "b.registered DESC NULLS LAST, b.year DESC NULLS LAST" : "b.year DESC NULLS LAST, b.edition_count DESC"}, b.work_id`;
  }
  return [
    "(b.authors IS NOT NULL) DESC",
    cols.has("popularity") ? "b.popularity DESC NULLS LAST" : null,
    "b.edition_count DESC",
    "(b.cover_url IS NOT NULL) DESC",
    "b.year DESC NULLS LAST",
    "b.work_id",
  ]
    .filter(Boolean)
    .join(", ");
}

/**
 * Visibility (docs/catalog/types.md, catalog.work.visibility): 'listed' works show where their type does (lib/book-types.ts,
 * D-121); 'unlisted' ones (Arabic/Urdu titles, foreign Open Library-only books) only in an ISBN scan and in search when
 * the query is their exact title; 'hidden' ones nowhere (book page 404).
 * Builds without the column list everything.
 */
const LISTED = (cols: Set<string>) => (cols.has("visibility") ? "b.visibility = 'listed'" : "true");
/** Not of this type. One condition each, never NOT IN: the partial indexes of book_search are found by the exact text. */
const NOT_TYPE = (cols: Set<string>, ...types: Exclude<BookType, "book">[]) => (cols.has("kind_hint") ? types.map((x) => `b.kind_hint IS DISTINCT FROM '${x}'`) : []);
const NOT_HIDDEN = (cols: Set<string>) =>
  [cols.has("visibility") ? "b.visibility <> 'hidden'" : "true", ...(SCRIPTURE_PAGES ? [] : NOT_TYPE(cols, "scripture"))].join(" AND ");
/**
 * A controversial book (D-133, docs/catalog/filtering.md): on its author's page, and in search when the query is its exact
 * title (D-137). Not in Discover; its page opens, and an ISBN scan finds it.
 */
const AUTHOR_ONLY = (cols: Set<string>) => (cols.has("kind_hint") ? "(b.kind_hint IS NOT DISTINCT FROM 'controversial' AND b.visibility = 'unlisted')" : "false");
/** A title that names the theme ("Gay New York"): such a book is not in search at all, so that the word alone finds none. */
const NAMES_THEME = `concat_ws(' ', b.title, b.title_rom) ~* '(^|[^[:alpha:]])((${THEME_WORDS.starts.join("|")})|(${THEME_WORDS.words.join("|")})($|[^[:alpha:]]))|${THEME_WORDS.bangla.join("|")}'`;
/** An author's or publisher's own books: study books have their own tab, sacred texts their own page. */
const OWN_LIST = (cols: Set<string>) => [LISTED(cols), ...NOT_TYPE(cols, "academic", "scripture")].join(" AND ");
/**
 * Discovery surfaces (browse, rails, popular, genre pages): listed works whose type is discoverable
 * (reference works show on their author's and publisher's page, study books and sacred texts on pages of their
 * own), not switched off for Discover one by one (`quiet`: a promised cure, an explicit romance, a dispute), and backed by a second source (docs/catalog/taking-in.md "Backed"): a work known only from one
 * store listing stays on its author's and publisher's pages and in search, not in Discover.
 */
const DISCOVERABLE = (cols: Set<string>) =>
  [LISTED(cols), ...NOT_TYPE(cols, "reference", "academic", "scripture"), cols.has("quiet") ? "NOT b.quiet" : null, cols.has("backed") ? "b.backed" : null]
    .filter(Boolean)
    .join(" AND ");

/**
 * An anthology in lists (docs/catalog/types.md "Anthologies"): marked as separate works of several writers
 * (catalog.work.together), or 4+ main authors; book_search.anthology holds both, and a snapshot without
 * that column is asked by the number alone. The Contents rule (2+ authors in a collection outside
 * a series) is checked on the book page only (getWork).
 */
export const ANTHOLOGY_MIN_AUTHORS = 4;
const ANTHOLOGY = (cols: Set<string>) =>
  cols.has("anthology")
    ? "b.anthology"
    : cols.has("author_ids")
      ? `coalesce(cardinality(b.author_ids), 0) >= ${ANTHOLOGY_MIN_AUTHORS}`
      : "false";
/**
 * An author's sets (docs/catalog/series.md "Author pages: sets"): series holding 2+ of their listed volumes
 * or boxed sets where they are a main author. A volume is a collection or part (work.kind), or a book
 * the series numbers as a খণ্ড (স্বরবিতান's volumes, each its own book). Their page shows each set as
 * one card and leaves those volumes out of the list (not while searching); novels of a series (হিমু,
 * numbered ১, ২ …) stay in the list.
 */
export const SET_MIN_VOLUMES = 2;
const AUTHOR_SETS = (person: string) =>
  `SELECT s3.series_id FROM catalog.series_entry s3 JOIN catalog.work k3 ON k3.id = s3.work_id
   JOIN serving.book_search b3 ON b3.work_id = s3.work_id
   WHERE (k3.kind IN ('collection', 'part') OR s3.position LIKE '%খণ্ড%') AND b3.visibility = 'listed' AND b3.author_ids @> ARRAY[${person}]
   GROUP BY s3.series_id HAVING count(*) >= ${SET_MIN_VOLUMES}`;
/** This work (b) is a volume or boxed set of one of the person's sets. */
const SET_VOLUME = (person: string) =>
  `EXISTS (SELECT 1 FROM catalog.series_entry sv JOIN catalog.work kv ON kv.id = sv.work_id
           WHERE sv.work_id = b.work_id AND (kv.kind IN ('collection', 'part') OR sv.position LIKE '%খণ্ড%') AND sv.series_id IN (${AUTHOR_SETS(person)}))`;
const HAS_SETS = (cols: Set<string>) => cols.has(KINDS) && cols.has("visibility") && cols.has("author_ids");
/** Works this person (SQL expression) edited or translated: these stay in their own list. */
const EDITS = (person: string) =>
  `EXISTS (SELECT 1 FROM catalog.edition ee JOIN catalog.contribution ce ON ce.edition_id = ee.id
           WHERE ee.work_id = b.work_id AND ce.person_id = ${person} AND ce.role IN ('editor', 'translator'))`;

/**
 * Every raw subject in the serving view, read once an hour and again when a new snapshot goes live: genres are
 * rules over these names (lib/genres.ts), resolved here so the SQL stays `b.subjects && $1` on the GIN index. A
 * list kept from the previous snapshot would lack a new derived marker and put the old rule into the new
 * snapshot's lasting caches.
 */
let allSubjects: { at: number; ver: string; names: string[] } | null = null;
async function subjectList(): Promise<string[]> {
  const ver = await catalogVersion();
  if (allSubjects && allSubjects.ver === ver && Date.now() - allSubjects.at < 60 * 60_000) return allSubjects.names;
  try {
    const cols = await servingCols();
    const { rows } = await pool.query<{ s: string }>(
      cols.has("subjects")
        ? "SELECT DISTINCT unnest(subjects) AS s FROM serving.book_search"
        : "SELECT DISTINCT subject AS s FROM catalog.subject",
    );
    allSubjects = { at: Date.now(), ver, names: rows.map((r) => r.s) };
  } catch (e) {
    if (!allSubjects) throw e;
  }
  return allSubjects!.names;
}

/** Whether this catalog build carries the genre's derived marker (an older snapshot does not). */
const marked = (g: Genre, subjects: string[]) => !g.mark || subjects.includes(g.mark);

/** Raw catalog subjects of one or more Boi-O genres (unknown slugs ignored). */
export async function genreSubjects(slugs: string[]): Promise<string[]> {
  const gs = slugs.map(getGenre).filter((g) => g !== undefined);
  if (!gs.length) return [];
  const subjects = await subjectList();
  return subjects.filter((s) => gs.some((g) => genreHas(g, s, marked(g, subjects))));
}

/**
 * A ?subject= value → the catalog subjects it means: a genre slug or an old group key
 * (novel, story, poetry … → lib/genres.ts LEGACY_SUBJECT), else the raw category itself, case-insensitively.
 */
async function subjectNames(subject: string): Promise<string[]> {
  const g = genreOfSubjectParam(subject);
  if (g) {
    const names = await genreSubjects([g.slug]);
    return names.length ? names : [subject];
  }
  const low = subject.toLowerCase();
  const names = (await subjectList()).filter((s) => s.toLowerCase() === low);
  return names.length ? names : [subject];
}

/**
 * Book counts per genre (listed works). Discover tiles, genre pages. All in one pass over the books,
 * which share some 18,000 subject lists: a query per genre read most of the table some twenty times.
 */
async function countGenres(): Promise<Record<string, number>> {
  const cols = await servingCols();
  if (!cols.has("subjects")) return {};
  const subjects = await subjectList();
  const slugsOf = new Map<string, string[]>();
  for (const g of GENRES) {
    const mark = marked(g, subjects);
    for (const x of subjects) if (genreHas(g, x, mark)) slugsOf.set(x, [...(slugsOf.get(x) ?? []), g.slug]);
  }
  const { rows } = await pool.query<{ subjects: string[]; n: number }>(
    `SELECT b.subjects, count(*)::int AS n FROM serving.book_search b WHERE b.subjects <> '{}' AND ${DISCOVERABLE(cols)} GROUP BY 1`,
  );
  const counts: Record<string, number> = Object.fromEntries(GENRES.map((g) => [g.slug, 0]));
  // A book counts once in a genre, however many of its subjects are the genre's.
  for (const r of rows) for (const slug of new Set(r.subjects.flatMap((x) => slugsOf.get(x) ?? []))) counts[slug] += r.n;
  return counts;
}
let genreCountMem: Record<string, number> | null = null;
export async function genreCounts(): Promise<Record<string, number>> {
  try {
    return (genreCountMem = await lasting("genre-counts", countGenres));
  } catch (e) {
    if (genreCountMem) return genreCountMem;
    throw e;
  }
}

/** Books of each topic (lib/topics.ts), as its page lists them. */
export async function topicCounts(): Promise<Record<string, number>> {
  return lasting("topic-counts", async () => {
    const cols = await servingCols();
    if (!cols.has("subjects")) return {};
    const marks = TOPICS.map((x) => TOPIC_MARK + x.slug);
    const { rows } = await pool.query<{ s: string; n: number }>(
      `SELECT x.s, count(*)::int AS n FROM serving.book_search b, unnest(b.subjects) AS x(s) WHERE b.subjects && $1::text[] AND x.s = ANY($1::text[]) AND ${DISCOVERABLE(cols)} GROUP BY 1`,
      [marks],
    );
    return Object.fromEntries(rows.map((r) => [r.s.slice(TOPIC_MARK.length), r.n]));
  });
}

/** Who wrote most on a topic: [person id, books on it], the most read first among as many books. */
export async function topicAuthorRank(slug: string): Promise<[id: string, works: number][]> {
  return lasting(`topic-authors:${slug}`, async () => {
    const cols = await servingCols();
    if (!cols.has("subjects") || !cols.has("author_ids")) return [];
    const { rows } = await pool.query<{ id: string; n: number }>(
      `SELECT x.id::text, count(*)::int AS n FROM serving.book_search b, unnest(b.author_ids) AS x(id)
       WHERE b.subjects @> $1::text[] AND ${DISCOVERABLE(cols)} AND NOT ${ANTHOLOGY(cols)}
       GROUP BY 1 ORDER BY n DESC, sum(coalesce(${cols.has("popularity") ? "b.popularity" : "0"}, 0)) DESC, 1 LIMIT 12`,
      [[TOPIC_MARK + slug]],
    );
    return rows.map((r): [string, number] => [r.id, r.n]);
  });
}

/** An author is in a genre from this many books in it: one book on a wrong shelf places nobody. */
const GENRE_AUTHOR_BOOKS = 3;

/**
 * Who writes in each genre, most read first (all their books' popularity in it added up): [person id, books in the
 * genre]. One pass over the books for all genres; the database turns subject lists into genres, because handing
 * them over took 50 MB here.
 */
export async function genreAuthorRank(): Promise<Record<string, [id: string, works: number][]>> {
  return lasting("genre-authors", async () => {
    const cols = await servingCols();
    if (!cols.has("subjects") || !cols.has("author_ids")) return {};
    const subjects = await subjectList();
    const names: string[] = [];
    const slugs: string[] = [];
    for (const g of GENRES) {
      const mark = marked(g, subjects);
      const own = subjects.filter((x) => genreHas(g, x, mark));
      names.push(...own);
      slugs.push(...own.map(() => g.slug));
    }
    const { rows } = await pool.query<{ slug: string; people: [id: string, works: number][] }>(
      `WITH m AS (SELECT * FROM unnest($1::text[], $2::text[]) AS t(subject, slug)),
            b AS MATERIALIZED (SELECT b.subjects, b.author_ids, coalesce(${cols.has("popularity") ? "b.popularity" : "0"}, 0) AS pop
              FROM serving.book_search b WHERE b.subjects <> '{}' AND b.author_ids IS NOT NULL AND ${DISCOVERABLE(cols)} AND NOT ${ANTHOLOGY(cols)}),
            l AS (SELECT u.subjects, array_agg(DISTINCT m.slug) AS slugs
              FROM (SELECT DISTINCT subjects FROM b) u, unnest(u.subjects) AS s(subject) JOIN m USING (subject) GROUP BY 1),
            p AS (SELECT g.slug, x.id, count(*)::int AS n, sum(b.pop) AS pop
              FROM b JOIN l USING (subjects), unnest(l.slugs) AS g(slug), unnest(b.author_ids) AS x(id)
              GROUP BY 1, 2 HAVING count(*) >= ${GENRE_AUTHOR_BOOKS})
       SELECT slug, json_agg(json_build_array(id, n) ORDER BY pop DESC, n DESC, id) AS people FROM p GROUP BY 1`,
      [names, slugs],
    );
    return Object.fromEntries(rows.map((r) => [r.slug, r.people]));
  });
}

/** People's photos (stored copies, D-061) by id, for lists that know only the id (the demo authors). */
export async function personPhotos(ids: string[]): Promise<Record<string, string>> {
  const uuids = ids.filter((id) => /^[0-9a-f-]{36}$/.test(id)).slice(0, 60);
  if (!uuids.length) return {};
  const { rows } = await pool.query<{ id: string; photo: string }>(
    `SELECT id::text, profile->'photo'->>'copy' AS photo FROM catalog.person
     WHERE id = ANY($1::uuid[]) AND profile->'photo' ? 'copy'`,
    [uuids],
  );
  return Object.fromEntries(rows.map((r) => [r.id, r.photo]));
}

/** About the author on a book page: life years, catalog book count and more of their books. */
export type AuthorAbout = Person & { works: number; more: WorkHit[] };
export async function authorsAbout(ids: string[], excludeWork: string): Promise<AuthorAbout[]> {
  // Kept per author, not per book: one more than shown, as this book is left out.
  const list = await Promise.all(
    ids.slice(0, 3).map(async (id) => {
      const [p, more] = await Promise.all([getPerson(id), listWorksCached({ author: id, limit: MORE_BOOKS + 1 })]);
      if (!p) return null;
      const works = p.roles.find((r) => r.role === "author")?.works ?? p.roles.reduce((n, r) => n + r.works, 0);
      return { ...p, works, more: more.hits.filter((h) => h.work_id !== excludeWork).slice(0, MORE_BOOKS) };
    }),
  );
  return list.filter((a) => a !== null);
}
const MORE_BOOKS = 12;

function toIsbnDigits(q: string) {
  return q.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))).replace(/[^0-9Xx]/g, "");
}

/** An ISBN that matches no edition: is it a store bundle? Null when not (or the build has no catalog.bundle). */
async function bundleByIsbn(isbn: string, cols: Set<string>): Promise<Bundle | null> {
  // One row per source carrying the ISBN: the title of the best-identified one, every part once, in order.
  const { rows } = await pool
    .query<{ title: string; ids: string[] }>(
      `SELECT title, contains_work_ids::text[] AS ids FROM catalog.bundle WHERE isbn13 = $1
       ORDER BY cardinality(contains_work_ids) DESC, source = 'rokomari' DESC, source_id`,
      [isbn],
    )
    .catch(() => ({ rows: [] as { title: string; ids: string[] }[] })); // build without catalog.bundle
  // A set of volumes (catalog.set_bundle): the book it is a set of, or the volumes of its series that it covers.
  const set = rows.length
    ? []
    : (
        await pool
          .query<{ title: string; ids: string[] }>(
            `SELECT sb.title, coalesce(array_agg(se.work_id::text ORDER BY se.sort_key) FILTER (WHERE se.work_id IS NOT NULL), '{}')
                    || ARRAY(SELECT r.new_id::text FROM catalog.redirect r WHERE r.entity_type = 'work' AND r.old_id = sb.work_id) AS ids
             FROM catalog.set_bundle sb
             LEFT JOIN catalog.series_entry se ON se.series_id = sb.series_id
               AND se.sort_key >= sb.first_vol AND se.sort_key <= coalesce(sb.last_vol, 999)
             WHERE sb.isbns @> ARRAY[$1::text] GROUP BY sb.work_id, sb.title LIMIT 1`,
            [isbn],
          )
          .catch(() => ({ rows: [] as { title: string; ids: string[] }[] }))
      ).rows;
  rows.push(...set);
  if (!rows.length) return null;
  const ids = [...new Set(rows.flatMap((r) => r.ids))];
  // Contained works that still exist and aren't hidden (a removed id drops out).
  const works = ids.length
    ? (
        await pool.query<WorkHit>(
          `SELECT ${HIT_COLS(cols)} FROM serving.book_search b WHERE b.work_id = ANY($1::uuid[]) AND ${NOT_HIDDEN(cols)}
           ORDER BY array_position($1::uuid[], b.work_id)`,
          [ids],
        )
      ).rows
    : [];
  return { isbn13: isbn, title: rows[0].title, works };
}

/**
 * "The query names this series" (docs/catalog/series.md "Series search"), for series alias `s` and a
 * query row `q` with f = catalog.series_fold(query) and p = its Latin phonetic key (phon.ts):
 * the folded query equals one of the series' names (spaces ignored), or starts with one followed
 * by more words ("tin goyenda volume 5"), or its phonetic key equals one of the name keys.
 * A query that only shares a word with the name ("আলী" / বেসিক আলী) is not strong.
 */
const STRONG_SERIES = `(EXISTS (SELECT 1 FROM unnest(s.names) x
                          WHERE replace(x, ' ', '') = replace(q.f, ' ', '') OR (length(x) >= 3 AND q.f LIKE x || ' %'))
                       OR (q.p IS NOT NULL AND q.p = ANY(s.phon)))`;

/** A query of one or two letters (spaces and signs apart). */
export const isShort = (q: string) => [...q.normalize("NFC").replace(/[^\p{L}\p{M}\p{N}]/gu, "")].length < 3;

/** Substring hits from which search skips fuzzy (trigram) candidates: the query is a common word. */
const MANY = 300;

/** catalog.series_fold of an already catalog.norm()-ed column (no second norm call per row). */
const FOLD_NORMED = (expr: string) => `translate(replace(${expr}, U&'\\09BC', ''), 'ীূঈঊঙৎণষসঁঃ', 'িুইউংতনশশ')`;

/** listWorks for a page's first, unfiltered list (author, publisher): cached like the page data; a search (q) only in memory (listWorks). */
export async function listWorksCached(p: ListParams): ReturnType<typeof listWorks> {
  if (p.q) return listWorks(p);
  return pageCached("listWorks", JSON.stringify(p), () => listWorks(p));
}

type WorkList = { hits: WorkHit[]; hasMore: boolean; bundle?: Bundle | null; total?: number };
/** One numbered page of a list. `total` is missing for a search (not counted). */
export type WorkPage = WorkList & { page: number };

/**
 * A numbered page of works. Lists without a query are counted once, with their first page, which is
 * kept (listWorksCached) unless the filters make too many combinations to keep. A page past the end
 * gives the last one (page 1 for a search, whose end is not known).
 */
export async function listWorksPage(p: ListParams, page: number): Promise<WorkPage> {
  const first: ListParams = { ...p, limit: PAGE, count: true };
  const at = (n: number) => listWorks({ ...p, limit: PAGE, offset: (n - 1) * PAGE });
  if (p.q) {
    const res = await at(page);
    return page > 1 && !res.hits.length ? { ...(await at(1)), page: 1 } : { ...res, page };
  }
  const keep = !p.subject && (p.genre?.length ?? 0) <= 1 && (!p.lang || p.lang === "bn" || p.lang === "en");
  const head = await (keep ? listWorksCached(first) : listWorks(first));
  return pageAfter(head, page, at);
}

/** Page `page` of a list whose counted first page is known. */
async function pageAfter(head: WorkList, page: number, at: (n: number) => Promise<WorkList>): Promise<WorkPage> {
  const n = Math.min(page, pageCount(head.total) ?? 1);
  return n <= 1 ? { ...head, page: 1 } : { ...(await at(n)), total: head.total, page: n };
}

/**
 * Recent searches, in memory: popular words (গল্প, হুমায়ূন) are asked again and again, and a result
 * changes only with a new snapshot, an edit or the day (the key holds all three, as pageCached).
 */
const searchMem = new Map<string, Promise<unknown>>();
const SEARCH_MEM = 300; // about 50 KB each: the server has 1 GB

/** An answer to a typed query, remembered until the catalog, an edit or the day changes it. */
export async function remembered<T>(what: string, compute: () => Promise<T>): Promise<T> {
  const [ver, stamp] = await Promise.all([catalogVersion(), editStamps()]);
  const key = [ver, stamp.edits, stamp.covers, dhakaDay(), what].join("|");
  const hit = searchMem.get(key) as Promise<T> | undefined;
  if (hit) {
    searchMem.delete(key); // most recent last
    searchMem.set(key, hit);
    return hit;
  }
  const res = compute();
  searchMem.set(key, res);
  res.catch(() => searchMem.delete(key));
  if (searchMem.size > SEARCH_MEM) searchMem.delete(searchMem.keys().next().value!);
  return res;
}

export async function listWorks(p: ListParams): Promise<WorkList> {
  return (p.q ?? "").trim() ? remembered(`works:${JSON.stringify(p)}`, () => queryWorks(p)) : queryWorks(p);
}

type PubRow = WorkHit & { pub_edition?: string | null; pub_year?: number | null; pub_cover?: string | null; pub_bn?: string | null; pub_en?: string | null };

/** A publisher-list row: the publisher's edition (cover, year, name) over the work's (queryWorks pubJoin). */
function asPublisherEdition(r: PubRow): WorkHit {
  const { pub_edition, pub_year, pub_cover, pub_bn, pub_en, ...h } = r;
  if (!pub_edition) return h;
  return {
    ...h,
    edition_id: pub_edition,
    year: pub_year ?? h.year,
    cover_url: pub_cover ?? h.cover_url,
    publisher_bn: pub_bn ?? null,
    publisher_en: pub_en ?? null,
  };
}

/**
 * The one list query behind search, browse, Discover rails, author and publisher pages. Returns one page plus
 * `hasMore`. The catalog tools' own search (catalog/boio_catalog/search.py) ranks alike, without series and sacred names.
 */
async function queryWorks(p: ListParams): Promise<WorkList> {
  const cols = await servingCols();
  const q = (p.q ?? "").trim();
  const limit = Math.min(Math.max(p.limit ?? 20, 1), 60);
  const offset = Math.max(p.offset ?? 0, 0);
  const sort: Sort = p.sort ?? (q ? "relevance" : "popular");
  const args: unknown[] = [];
  const arg = (v: unknown) => {
    args.push(v);
    return `$${args.length}`;
  };

  // ISBN (incl. contested ones) finds the work directly.
  const digits = toIsbnDigits(q);
  if (q && /^(97[89])?\d{9}[\dXx]$/.test(digits)) {
    const isbn = (await pool.query<{ i: string | null }>("SELECT catalog.isbn13($1) AS i", [digits])).rows[0]?.i;
    if (isbn) {
      const { rows } = await pool.query<WorkHit>(`SELECT ${HIT_COLS(cols)} FROM serving.book_search b WHERE b.isbns @> ARRAY[$1] AND ${NOT_HIDDEN(cols)}`, [
        isbn,
      ]);
      if (rows.length || offset) return { hits: offset ? [] : rows, hasMore: false };
      return { hits: [], hasMore: false, bundle: await bundleByIsbn(isbn, cols) };
    }
  }

  // Without a query (browse, rails, popular, author and publisher lists): listed works only.
  // With one, see the search branch below.
  const where: string[] =
    p.type
      ? [NOT_HIDDEN(cols), cols.has("kind_hint") ? `b.kind_hint = ANY(${arg(LIST_TYPES[p.type])}::text[])` : "false"]
      : q
        ? []
        : [isUuid(p.author) ? `((${OWN_LIST(cols)}) OR ${AUTHOR_ONLY(cols)})` : p.author || p.publisher ? OWN_LIST(cols) : DISCOVERABLE(cols)];
  if (p.lang && /^[a-z]{2,3}$/.test(p.lang) && cols.has("lang")) where.push(`b.lang = ${arg(p.lang)}`);
  if (p.subject) {
    const subjects = await subjectNames(p.subject);
    where.push(
      cols.has("subjects")
        ? `b.subjects && ${arg(subjects)}::text[]`
        : `b.work_id IN (SELECT work_id FROM catalog.subject WHERE subject = ANY(${arg(subjects)}::text[]))`,
    );
  }
  if (p.genre?.length) {
    const subjects = await genreSubjects(p.genre);
    where.push(subjects.length ? `b.subjects && ${arg(subjects)}::text[]` : "false");
  }
  if (p.topic) where.push(cols.has("subjects") ? `b.subjects @> ${arg([TOPIC_MARK + p.topic])}::text[]` : "false");
  const field = getStudyField(p.field);
  if (field) where.push(`b.subjects && ${arg((await subjectList()).filter((s) => fieldHas(field, s)))}::text[]`);
  if (isUuid(p.exclude)) where.push(`b.work_id <> ${arg(p.exclude)}`);
  // Periods (lib/genres.ts PERIODS): Classic ≤ 1960, New = this year and last, Modern between.
  const year = new Date().getUTCFullYear();
  const period = p.period ?? (p.era === "classic" ? "classic" : undefined);
  if (period === "classic") where.push(`b.year BETWEEN 1800 AND ${CLASSIC_UNTIL}`);
  else if (period === "modern") where.push(`b.year BETWEEN ${CLASSIC_UNTIL + 1} AND ${year - 2}`);
  else if (period === "new") where.push(`b.year BETWEEN ${year - 1} AND ${year}`);
  // "New books" are those with a registration date; one author's or publisher's list keeps all, undated last.
  if (sort === "newest" && !isUuid(p.author) && !isUuid(p.publisher)) {
    where.push(cols.has("registered") ? "b.registered IS NOT NULL" : "b.year <= extract(year FROM now())::int");
  }
  let role = "";
  if (isUuid(p.author)) {
    const a = arg(p.author);
    where.push(
      `b.work_id IN (SELECT e.work_id FROM catalog.contribution c JOIN catalog.edition e ON e.id = c.edition_id WHERE c.person_id = ${a})`,
    );
    role = `, (SELECT string_agg(DISTINCT c.role, ',') FROM catalog.edition e JOIN catalog.contribution c ON c.edition_id = e.id
               WHERE e.work_id = b.work_id AND c.person_id = ${a}) AS role`;
    // Anthologies they wrote for (not edited) go to "Appears in", not their own books.
    const inAnthology = `(${ANTHOLOGY(cols)} AND NOT ${EDITS(a)})`;
    // One tab holds all their study books: volumes and multi-author ones too.
    if (!p.type) where.push(p.anthology === "only" ? inAnthology : `NOT ${inAnthology}`);
    if (!q && !p.type && p.anthology !== "only" && HAS_SETS(cols)) where.push(`NOT ${SET_VOLUME(a)}`);
  }
  // A publisher's list shows the publisher's own edition: its cover (stored copy or Open Library, as on the
  // book page, D-061) and year, and links to it. The best of theirs: with a cover, with an ISBN, newest.
  let pubJoin = "";
  let pubCols = "";
  if (isUuid(p.publisher)) {
    const pa = arg(p.publisher);
    where.push(`b.work_id IN (SELECT work_id FROM catalog.edition WHERE publisher_id = ${pa})`);
    const cv = EDITION_COVER(cols);
    pubJoin = ` LEFT JOIN LATERAL (
        SELECT pe.id, pe.pub_year, pp.name_bn, pp.name_en,
               (SELECT ${cv.url} FROM catalog.cover cv WHERE cv.edition_id = pe.id ${cv.where} ORDER BY ${cv.order} LIMIT 1) AS cover
        FROM catalog.edition pe JOIN catalog.publisher pp ON pp.id = pe.publisher_id
        WHERE pe.work_id = b.work_id AND pe.publisher_id = ${pa}
        ORDER BY (SELECT 1 FROM catalog.cover cv WHERE cv.edition_id = pe.id ${cv.where} LIMIT 1) IS NULL,
                 pe.isbn13 IS NULL, pe.pub_year DESC NULLS LAST, pe.id
        LIMIT 1) pub ON b.edition_count > 1`;
    pubCols = ", pub.id AS pub_edition, pub.pub_year AS pub_year, pub.cover AS pub_cover, pub.name_bn AS pub_bn, pub.name_en AS pub_en";
  }

  const whereArgs = args.length;
  const page = `LIMIT ${arg(limit + 1)} OFFSET ${arg(offset)}`;
  let rows: WorkHit[];
  let total: number | undefined;
  if (!q) {
    const cond = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const counted = () => pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM serving.book_search b ${cond}`, args.slice(0, whereArgs));
    // Nearly every author's list fits on its first page, which then is the count.
    const wait = isUuid(p.author) && offset === 0;
    // A topic has a few thousand books at most: all of them are taken, then sorted (OFFSET 0 keeps the planner from turning that
    // round). Walking every book by popularity until 21 were on the topic took 9 s where its books are little read.
    const from = p.topic ? `(SELECT * FROM serving.book_search b ${cond} OFFSET 0) b` : `serving.book_search b ${cond}`;
    const [list, count] = await Promise.all([
      // The page's ids first, then their rows, covers and names: a deep page must not read or sort those for every book it skips.
      pool.query<WorkHit>(
        `WITH ids AS MATERIALIZED (SELECT b.work_id FROM ${from} ORDER BY ${orderBy(sort, cols)} ${page}),
              b AS (SELECT b.* FROM ids JOIN serving.book_search b USING (work_id))
         SELECT ${HIT_COLS(cols)}${role}${pubCols} FROM b${pubJoin} ORDER BY ${orderBy(sort, cols)}`,
        args,
      ),
      p.count && !wait ? counted() : null,
    ]);
    rows = list.rows;
    if (p.count) total = (count ?? (rows.length > limit ? await counted() : null))?.rows[0]?.n ?? rows.length;
  } else {
    const qa = arg(q);
    // Series the query names (STRONG_SERIES): their members rank right after exact title matches,
    // even when their own title doesn't contain the name (মিসির আলি → দেবী).
    const seriesKeys = cols.has(SERIES_KEYS) && cols.has(KINDS) && sort === "relevance";
    const pa = seriesKeys ? arg(latinPhonKey(q)) : null;
    const member = seriesKeys
      ? `b.work_id IN (SELECT se.work_id FROM catalog.series_entry se WHERE se.series_id IN (SELECT id FROM ss))`
      : "false";
    // Multi-word queries: works whose title (or romanized title) has every word, as a word start,
    // before works that match only some of them ("misir ali": মিসির আলি দশ before নাসির আলী's books).
    const allWords = `(cardinality(q.w) > 1 AND (SELECT bool_and(h.t LIKE '% ' || x || '%') FROM unnest(q.w) x,
                        (SELECT ' ' || ${FOLD_NORMED("concat_ws(' ', b.title_norm, b.rom_norm)")} AS t) h))`;
    const order =
      sort === "relevance"
        ? `b.exact DESC, ${cols.has("kind_hint") ? "(b.exact AND b.kind_hint IS NOT DISTINCT FROM 'scripture') DESC, " : ""}b.member DESC, b.all_words DESC, b.every_word DESC, b.score DESC, b.edition_count DESC, b.work_id`
        : orderBy(sort, cols);
    // A sacred text is found by each name people have for it (বুখারী শরীফ), before the books that carry it in their title.
    const sacredNamed = cols.has("kind_hint")
      ? " OR (b.kind_hint = 'scripture' AND b.work_id IN (SELECT id FROM named))"
      : "";
    // (looked up once by name: asked per book, the planner read every alias there is, twice)
    const namedCte = sacredNamed ? `named AS MATERIALIZED (SELECT sa.entity_id AS id FROM catalog.alias sa, q WHERE sa.entity_type = 'work' AND sa.norm = q.n),` : "";
    // One or two letters are too short for the trigram index (মা took 8 s): whole words and title starts answer them.
    const substring = isShort(q)
      ? `SELECT c.work_id FROM serving.book_search c, q WHERE ${cols.has("fuzzy_words") ? "q.n IS NOT NULL AND c.fuzzy_words @> q.w" : "false"}
               UNION ALL SELECT c.work_id FROM serving.book_search c, q WHERE c.title_norm LIKE q.n || '%'`
      : "SELECT c.work_id FROM serving.book_search c, q WHERE c.search_text LIKE '%' || q.n || '%'";
    // Typo candidates: each query word's close spellings from serving.search_word (short words, a few ms),
    // then works having the rarest word's spellings, or every word's when even the rarest is common (> 2000
    // works). A trigram scan of the long search_text did the same in ~350 ms (catalog/sql/002_serving.sql).
    const wordFuzzy = cols.has("fuzzy_words") && cols.has(SEARCH_WORDS);
    // A Latin query word also takes the words that sound like it (phonetic key, phon.ts = text.py):
    // jafar → জাফর, zafar; ikbal → ইকবাল, iqbal. Trigrams alone miss these (jafar ~ zafar is 0.33).
    const phonKeys: Record<string, string> = {};
    if (wordFuzzy && cols.has(SEARCH_PHON)) {
      for (const w of q.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().match(/[a-z]+/g) ?? []) {
        const k = latinPhonKey(w, 3);
        if (k) phonKeys[w] = k;
      }
    }
    const phonWords = Object.keys(phonKeys).length
      ? ` || array(SELECT sp.w FROM serving.search_phon sp JOIN serving.search_word sw ON sw.w = sp.w
                   WHERE sp.key = (${arg(JSON.stringify(phonKeys))}::jsonb ->> x) ORDER BY sw.n DESC LIMIT 40)`
      : "";
    const fuzzyCtes = wordFuzzy
      ? `, al AS (SELECT x, array(SELECT sw.w FROM serving.search_word sw WHERE sw.w % x
                                ORDER BY similarity(sw.w, x) DESC, sw.n DESC LIMIT 6) || x${phonWords} AS a, length(x) AS len
                  FROM q, unnest(q.w) x WHERE NOT q.many AND length(x) >= 2),
         drv AS (SELECT al.a, (SELECT coalesce(sum(sw.n), 0) FROM serving.search_word sw WHERE sw.w = ANY(al.a)) AS tot
                 FROM al ORDER BY 2, al.len DESC LIMIT 1)`
      : "";
    const fuzzy = wordFuzzy
      ? `SELECT c.work_id FROM serving.book_search c, q, drv
         WHERE NOT q.many ${seriesKeys ? "AND NOT EXISTS (SELECT 1 FROM ss)" : ""} AND c.fuzzy_words && drv.a
           AND (drv.tot <= 2000 OR NOT EXISTS (SELECT 1 FROM al WHERE NOT (c.fuzzy_words && al.a)))`
      : `SELECT c.work_id FROM serving.book_search c, q
         WHERE NOT q.many ${seriesKeys ? "AND NOT EXISTS (SELECT 1 FROM ss)" : ""} AND q.n <% c.search_text`;
    // Study books, reports and magazine issues answer in a group of their own ("documents"); unlisted works and those
    // only when the query is their exact title, and then they stand with the books, not in the group.
    const found =
      p.type === "documents"
        ? "NOT b.exact"
        : p.type
          ? "true"
          : `((${[LISTED(cols), ...NOT_TYPE(cols, ...LIST_TYPES.documents)].join(" AND ")}) OR ${isUuid(p.author) ? `b.exact OR ${AUTHOR_ONLY(cols)}` : `(b.exact AND NOT (${AUTHOR_ONLY(cols)} AND ${NAMES_THEME}))`}) AND ${NOT_HIDDEN(cols)}`;
    const client = await pool.connect();
    try {
      // one round trip; JIT would compile this query's large cost estimate for ~400 ms of a 20 ms run
      await client.query("SET pg_trgm.word_similarity_threshold = 0.5; SET pg_trgm.similarity_threshold = 0.5; SET jit = off");
      rows = (
        await client.query<WorkHit>(
          `WITH q AS (SELECT catalog.norm(${qa}) AS n, catalog.title_key(${qa}) AS k,
                             ${seriesKeys ? `catalog.series_fold(${qa}) AS f, ${pa}::text AS p,` : ""}
                             coalesce(regexp_split_to_array(${FOLD_NORMED(`catalog.norm(${qa})`)}, ' '), '{}') AS w,
                             (SELECT count(*) FROM (SELECT 1 FROM serving.book_search c
                                                    WHERE c.search_text LIKE '%' || catalog.norm(${qa}) || '%' LIMIT ${MANY}) x) >= ${MANY} AS many)
           ${seriesKeys ? `, ss AS (SELECT s.id FROM catalog.series s, q WHERE ${STRONG_SERIES} LIMIT 3)` : ""}${fuzzyCtes},
           ${namedCte}
           b AS (
             SELECT b.*, coalesce(b.title_norm = q.n OR b.rom_norm = q.n OR b.title_key = q.k${cols.has("built_title") ? " OR (b.title <> b.built_title AND catalog.title_key(b.title) = q.k)" : ""}${sacredNamed}, false) AS exact,
                    ${member} AS member,
                    coalesce(${allWords}, false) AS all_words,
                    -- every query word (2+) in the work's title or author words, in one of its spellings: "jafor ekbal"
                    -- = জাফর ইকবাল before books with only ইকবাল (a Latin query scores 0 against Bangla text)
                    ${wordFuzzy ? "(cardinality(q.w) > 1 AND NOT q.many AND NOT EXISTS (SELECT 1 FROM al WHERE NOT (b.fuzzy_words && al.a)))" : "false"} AS every_word,
                    greatest(similarity(b.title_norm, q.n), similarity(coalesce(b.rom_norm, ''), q.n),
                             -- the query as a whole word of an author name: similarity exactly 1 (no trigram work);
                             -- for a common word, a book that does not have it in its author names gets 0 here
                             -- (it matched elsewhere): same order, ~2x faster for আলী, গল্প, rabindranath
                             CASE WHEN ' ' || b.author_norm || ' ' LIKE '% ' || q.n || ' %' THEN 0.9
                                  WHEN NOT q.many OR b.author_norm LIKE '%' || q.n || '%'
                                  THEN 0.9 * word_similarity(q.n, coalesce(b.author_norm, '')) ELSE 0 END,
                             -- (skipped for a common word: thousands of long texts, ~300 ms)
                             CASE WHEN q.many THEN 0 ELSE 0.6 * word_similarity(q.n, b.search_text) END) AS score
             FROM serving.book_search b, q
             -- Candidates: substring matches, plus fuzzy (trigram word) matches unless the substring
             -- alone already finds plenty (a common word such as আলী: fuzzy would add ~20k rows) or
             -- the query names a series (its members are the answer; "misir ali" ≠ নাসির আলী)
             WHERE b.work_id IN (
               ${substring}
               UNION ALL
               ${fuzzy}
               ${seriesKeys ? "UNION ALL SELECT se.work_id FROM catalog.series_entry se WHERE se.series_id IN (SELECT id FROM ss)" : ""})
               ${where.length ? `AND ${where.join(" AND ")}` : ""})
           SELECT ${HIT_COLS(cols)}${role}${pubCols} FROM b${pubJoin}
           WHERE ${found}
           ORDER BY ${order} ${page}`,
          args,
        )
      ).rows;
    } finally {
      client.release();
    }
  }
  const hits = rows.slice(0, limit);
  return { hits: pubCols ? hits.map(asPublisherEdition) : hits, hasMore: rows.length > limit, total };
}

/** Works by id, keyed by the id asked: a merged work (catalog.redirect) answers for its old id. */
async function workHitsByAsked(ids: string[], hidden = false): Promise<Map<string, WorkHit>> {
  const ok = [...new Set(ids.filter(isUuid))];
  if (!ok.length) return new Map();
  const cols = await servingCols();
  const { rows } = await pool.query<WorkHit & { asked: string }>(
    `SELECT x.asked::text AS asked, ${HIT_COLS(cols)},
            ${UNLESS_SACRED(cols, "(SELECT CASE WHEN w1.extra ? 'one_book' THEN (w1.extra->'one_book'->>'pages')::int ELSE (SELECT percentile_disc(0.5) WITHIN GROUP (ORDER BY e.pages) FROM catalog.edition e WHERE e.work_id = b.work_id AND e.pages > 0) END FROM catalog.work w1 WHERE w1.id = b.work_id)")} AS pages
     FROM unnest($1::uuid[]) AS x(asked)
     JOIN serving.book_search b ON b.work_id = coalesce((SELECT new_id FROM catalog.redirect WHERE old_id = x.asked), x.asked)
     WHERE ${hidden ? "true" : NOT_HIDDEN(cols)}`,
    [ok],
  );
  return new Map(rows.map(({ asked, ...h }) => [asked, h as WorkHit]));
}

/** Hits shown on a publisher's page (staff picks): each at that publisher's edition, as queryWorks does for its list. */
export async function atPublisherEdition(hits: WorkHit[], publisherId: string): Promise<WorkHit[]> {
  const multi = hits.filter((h) => h.edition_count > 1).map((h) => h.work_id);
  if (!isUuid(publisherId) || !multi.length) return hits;
  const cols = await servingCols();
  const cv = EDITION_COVER(cols);
  const { rows } = await pool.query<PubRow>(
    `SELECT DISTINCT ON (pe.work_id) pe.work_id, pe.id AS pub_edition, pe.pub_year, pp.name_bn AS pub_bn, pp.name_en AS pub_en,
            (SELECT ${cv.url} FROM catalog.cover cv WHERE cv.edition_id = pe.id ${cv.where} ORDER BY ${cv.order} LIMIT 1) AS pub_cover
     FROM catalog.edition pe JOIN catalog.publisher pp ON pp.id = pe.publisher_id
     WHERE pe.publisher_id = $1 AND pe.work_id = ANY($2::uuid[])
     ORDER BY pe.work_id, (SELECT 1 FROM catalog.cover cv WHERE cv.edition_id = pe.id ${cv.where} LIMIT 1) IS NULL,
              pe.isbn13 IS NULL, pe.pub_year DESC NULLS LAST, pe.id`,
    [publisherId, multi],
  );
  const by = new Map(rows.map((r) => [r.work_id, r]));
  return hits.map((h) => (by.has(h.work_id) ? asPublisherEdition({ ...h, ...by.get(h.work_id)!, work_id: h.work_id }) : h));
}

/** Each edition's own cover, chosen as on the book page (D-061); null when it has none. */
export async function editionCovers(ids: string[]): Promise<Record<string, string | null>> {
  const cv = EDITION_COVER(await servingCols());
  const { rows } = await pool.query<{ id: string; cover: string | null }>(
    `SELECT e.id, (SELECT ${cv.url} FROM catalog.cover cv WHERE cv.edition_id = e.id ${cv.where} ORDER BY ${cv.order} LIMIT 1) AS cover
     FROM catalog.edition e WHERE e.id = ANY($1::uuid[])`,
    [ids],
  );
  return Object.fromEntries(rows.map((r) => [r.id, r.cover]));
}

/** Works by id, in the order given (merged ids followed; hidden works dropped). Staff picks, Studio. */
export async function getWorkHits(ids: string[]): Promise<WorkHit[]> {
  const by = await workHitsByAsked(ids);
  return ids.flatMap((id) => (by.get(id) ? [by.get(id)!] : []));
}

/**
 * The same, each under the id it was asked by, so a device's lists and the demo books (keyed by that id)
 * still find a merged work's title and cover.
 */
export async function getWorkHitsAsAsked(ids: string[]): Promise<WorkHit[]> {
  const by = await workHitsByAsked(ids);
  return [...by].map(([asked, h]) => ({ ...h, work_id: asked }));
}

/** Cards of hidden works, for a reader who had them before (library.ts keptHidden): theirs alone. */
export async function getHiddenHits(ids: string[]): Promise<WorkHit[]> {
  return [...(await workHitsByAsked(ids, true)).values()].map((h) => ({ ...h, kind_hint: "private" }));
}

/** Typeahead: a handful of best matches. */
export async function suggestWorks(q: string) {
  return (await listWorks({ q, limit: 6 })).hits;
}

// ───────────── Discover rails (cached; stale copy served if the DB is rebuilding) ─────────────
export type Rail = { id: string; title: [string, string]; href: string; hits: WorkHit[] };
const railMem = new Map<string, WorkHit[]>();
async function cachedList(key: string, p: ListParams) {
  try {
    const hits = await lasting(`rail:${key}`, async () => (await listWorks(p)).hits);
    railMem.set(key, hits);
    return hits;
  } catch {
    return railMem.get(key) ?? [];
  }
}

/** Home's "Popular picks" for a new reader: the same cached list as Discover's Popular rail. */
export async function popularBooks() {
  return cachedList("popular", { sort: "popular", limit: 16 });
}

/** The catalog's cover of each of these works now (null: it has none), cached like the rails. */
export async function coversOf(ids: string[]): Promise<Record<string, string | null>> {
  return lasting(`covers:${ids.join()}`, async () => Object.fromEntries((await getWorkHitsAsAsked(ids)).map((h) => [h.work_id, h.cover_url])));
}

/** Home's "New books": the same cached list as Discover's New rail (one key, one query). */
export async function newBooks() {
  return cachedList("new", { sort: "newest", limit: 16 });
}

export async function discoverRails(genres: string[] = []): Promise<Rail[]> {
  const defs: (Omit<Rail, "hits"> & { p: ListParams })[] = [
    { id: "popular", title: ["Popular books", "জনপ্রিয় বই"], href: "/browse?sort=popular", p: { sort: "popular", limit: 16 } },
    { id: "new", title: ["New books", "নতুন বই"], href: "/browse?sort=newest", p: { sort: "newest", limit: 16 } },
    { id: "classic", title: ["Classics", "ক্লাসিক"], href: "/browse?period=classic", p: { period: "classic", limit: 16 } },
    ...genres.flatMap((slug) => {
      const g = getGenre(slug);
      return g ? [{ id: `g-${slug}`, title: [g.en, g.bn] as [string, string], href: `/genre/${slug}`, p: { genre: [slug], limit: 16 } }] : [];
    }),
  ];
  const rails = await Promise.all(defs.map(async ({ p, ...d }) => ({ ...d, hits: await cachedList(d.id, p) })));
  return rails.filter((r) => r.hits.length >= 4);
}

/** A genre page's book list with no filters: the first page is the same for everyone, so kept like the rails. */
export async function genrePage(slug: string, sort: Sort | undefined, page: number): Promise<WorkPage> {
  const p: ListParams = { genre: [slug], sort, limit: PAGE };
  const head = await lasting(`genre-list:${slug}:${sort ?? ""}:${PAGE}:counted`, () => listWorks({ ...p, count: true }));
  return pageAfter(head, page, (n) => listWorks({ ...p, offset: (n - 1) * PAGE }));
}

/** How many study books each field has (lib/study.ts), and all together. */
export async function studyCounts(): Promise<{ total: number; fields: Record<string, number> }> {
  return lasting("study-counts", async () => {
    const cols = await servingCols();
    if (!cols.has("kind_hint")) return { total: 0, fields: {} };
    const { rows } = await pool.query<{ subjects: string[]; n: number }>(
      `SELECT coalesce(b.subjects, '{}') AS subjects, count(*)::int AS n FROM serving.book_search b WHERE b.kind_hint = 'academic' AND ${NOT_HIDDEN(cols)} GROUP BY 1`,
    );
    const fields: Record<string, number> = {};
    for (const f of STUDY_FIELDS) fields[f.slug] = rows.reduce((sum, r) => sum + (r.subjects.some((s) => fieldHas(f, s)) ? r.n : 0), 0);
    return { total: rows.reduce((sum, r) => sum + r.n, 0), fields };
  });
}

/** The sacred texts of our list, by faith and group. */
export async function sacredTexts(): Promise<SacredShelf<WorkHit>[]> {
  return lasting("sacred-covers", async () => {
    const cols = await servingCols();
    if (!cols.has("kind_hint") || !SCRIPTURE_PAGES) return [];
    const { rows } = await pool.query<WorkHit>(`SELECT ${HIT_COLS(cols)} FROM serving.book_search b WHERE b.kind_hint = 'scripture' AND ${NOT_HIDDEN(cols)}`);
    return byFaith(rows);
  });
}

/** A genre page's rails: Popular, New and Classics within the genre (cached like Discover). */
export async function genreRails(slug: string): Promise<Rail[]> {
  const g = getGenre(slug);
  if (!g) return [];
  const defs: (Omit<Rail, "hits"> & { p: ListParams })[] = [
    { id: "popular", title: ["Popular", "জনপ্রিয়"], href: `/browse?genre=${slug}&sort=popular`, p: { genre: [slug], sort: "popular", limit: 16 } },
    { id: "new", title: ["New", "নতুন"], href: `/browse?genre=${slug}&sort=newest`, p: { genre: [slug], sort: "newest", limit: 16 } },
    { id: "classic", title: ["Classics", "ক্লাসিক"], href: `/browse?genre=${slug}&period=classic`, p: { genre: [slug], period: "classic", limit: 16 } },
  ];
  const rails = await Promise.all(defs.map(async ({ p, ...d }) => ({ ...d, hits: await cachedList(`genre-${slug}-${d.id}`, p) })));
  return rails.filter((r) => r.hits.length >= 3);
}

export async function catalogStats(): Promise<{ works: number; editions: number; people: number }> {
  return lasting("stats", async () => {
    const { rows } = await pool.query<{ works: number; editions: number; people: number }>(
      `SELECT (SELECT count(*) FROM catalog.work)::int AS works, (SELECT count(*) FROM catalog.edition)::int AS editions,
              (SELECT count(*) FROM catalog.person)::int AS people`,
    );
    return rows[0];
  });
}

/** Follow merges so old links keep working. */
async function resolveId(id: string) {
  const r = await pool.query<{ new_id: string }>("SELECT new_id FROM catalog.redirect WHERE old_id = $1", [id]);
  return r.rows[0]?.new_id ?? id;
}

/** Facts box (docs/catalog/abouts.md "Author profiles and AI summaries"): open structured data only. */
export type Label = { bn: string | null; en: string | null };
export type PersonProfile = {
  born?: { year: number; date: string | null; place?: Label };
  died?: { year: number; date: string | null; place?: Label };
  awards?: (Label & { year: number | null })[];
  genres?: Label[];
  notable?: (Label & { work_id: string | null })[];
  /** copy: our stored copy (D-061); source "publisher": from the publisher's own site. */
  /** credit: a licence that asks to name the photographer (CC BY / BY-SA), credited on the photo. */
  photo?: { url: string; copy?: string; page: string | null; license: string | null; artist: string | null; source?: string; credit?: boolean };
  living?: boolean;
};
export type Person = {
  id: string;
  slug: string | null;
  name_bn: string | null;
  name_rom: string | null;
  /** Not a writer of Bangla: shown in English letters in both languages (D-118). */
  latin?: boolean;
  born: number | null;
  died: number | null;
  roles: { role: string; works: number }[];
  /** Short bio; bio_source boio = a Boi-O summary (AI-written from facts), author / librarian = people's text. */
  bio_bn?: string | null;
  bio_en?: string | null;
  bio_source?: string | null;
  profile?: PersonProfile | null;
  /** Boi-O genres of their listed books (slugs, most books first). */
  genres?: string[];
};

export async function getPerson(id: string): Promise<Person | null> {
  if (!isUuid(id)) return null;
  return pageCached("getPerson", id, () => loadPerson(id));
}

async function loadPerson(id: string): Promise<Person | null> {
  if (!isUuid(id)) return null;
  const pid = await resolveId(id);
  const cols = await servingCols();
  const slug = slugSql(cols.has(SLUGS) ? "person" : null, "id");
  const prof = cols.has(PROFILES) ? ", bio_bn, bio_en, bio_source, nullif(profile, '{}'::jsonb) AS profile" : "";
  const [p, roles, subjects] = await Promise.all([
    pool.query(`SELECT id, ${slug} AS slug, name_bn, name_rom, ${LATIN_NAME("person")} AS latin, born, died${prof} FROM catalog.person WHERE id = $1`, [pid]),
    // Book counts per role, of the works their page lists (listed only, as listWorks shows them);
    // anthologies they wrote for (not edited) count apart ("Appears in").
    pool.query<{ role: string; works: number }>(
      // Their works first, then book_search by key: joined directly, the planner hashes all of book_search
      // (1.6 s on the server for a prolific author; 0.12 s this way).
      `WITH pw AS MATERIALIZED (
         SELECT c.role, e.work_id FROM catalog.contribution c JOIN catalog.edition e ON e.id = c.edition_id WHERE c.person_id = $1),
       r AS (
         SELECT c.role, c.work_id, coalesce(${ANTHOLOGY(cols)}, false) AND c.role = 'author' AND NOT ${EDITS("$1::uuid")} AS anth
         FROM pw c JOIN serving.book_search b ON b.work_id = c.work_id
         WHERE b.work_id = ANY (ARRAY(SELECT DISTINCT work_id FROM pw)) AND (${LISTED(cols)} OR ${AUTHOR_ONLY(cols)})
           ${HAS_SETS(cols) ? `AND NOT (c.role = 'author' AND ${SET_VOLUME("$1::uuid")})` : ""})
       SELECT CASE WHEN anth THEN 'anthology' ELSE role END AS role, count(DISTINCT work_id)::int AS works
       FROM r GROUP BY 1 ORDER BY works DESC`,
      [pid],
    ),
    cols.has("subjects")
      ? pool
          .query<{ subjects: string[] }>(
            `SELECT b.subjects FROM serving.book_search b WHERE b.author_ids @> ARRAY[$1::uuid] AND ${LISTED(cols)} AND NOT ${ANTHOLOGY(cols)}
             AND b.subjects IS NOT NULL LIMIT 400`,
            [pid],
          )
          .then((r) => r.rows)
          .catch(() => [])
      : Promise.resolve([]),
  ]);
  if (!p.rows[0]) return null;
  // A set counts as one book (its volumes left the count above).
  const sets = HAS_SETS(cols)
    ? await pool
        .query<{ n: number }>(`SELECT count(*)::int AS n FROM (${AUTHOR_SETS("$1::uuid")}) x`, [pid])
        .then((r) => r.rows[0]?.n ?? 0)
        .catch(() => 0)
    : 0;
  const counted = roles.rows.map((r) => (r.role === "author" ? { ...r, works: r.works + sets } : r));
  if (sets && !counted.some((r) => r.role === "author")) counted.unshift({ role: "author", works: sets });
  return { ...p.rows[0], roles: counted, genres: personGenres(subjects.map((r) => r.subjects)) };
}

/** Top-level genres that cover at least 2 books and a fifth of the author's books with subjects (max 3). */
function personGenres(lists: string[][]): string[] {
  const n = new Map<string, number>();
  for (const subjects of lists) for (const g of genresOfSubjects(subjects)) if (!g.parent) n.set(g.slug, (n.get(g.slug) ?? 0) + 1);
  const min = Math.max(2, Math.ceil(lists.length / 5));
  return [...n.entries()].filter(([, c]) => c >= min).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([s]) => s);
}

export type Publisher = {
  id: string;
  slug: string | null;
  name_bn: string | null;
  name_en: string | null;
  works: number;
  editions: number;
  /** Profile (catalog/sql/009_publisher_profile.sql); null on builds without it. */
  city?: string | null;
  country?: "BD" | "IN" | "other" | null;
  kind?: string | null;
  website?: string | null;
  visibility?: "listed" | "unlisted" | "hidden";
};

/**
 * A publisher page's data, or null (404) when unknown or hidden: an Open Library-only foreign
 * imprint with no listed work, or a publisher left with no edition (docs/catalog/publishers.md "Publishers").
 * A claimed (verified) publisher is never hidden.
 */
export async function getPublisher(id: string): Promise<Publisher | null> {
  if (!isUuid(id)) return null;
  return pageCached("getPublisher", id, () => loadPublisher(id));
}

async function loadPublisher(id: string): Promise<Publisher | null> {
  if (!isUuid(id)) return null;
  const pid = await resolveId(id);
  const cols = await servingCols();
  const slug = slugSql(cols.has(SLUGS) ? "publisher" : null, "p.id");
  const profile = cols.has(PUB_PROFILE) ? ", p.city, p.country, p.kind, p.website, p.visibility" : "";
  const { rows } = await pool.query<Publisher>(
    `SELECT p.id, ${slug} AS slug, p.name_bn, p.name_en${profile},
            ${cols.has(PUB_PROFILE) ? "coalesce(p.listed_works, 0)" : "(SELECT count(DISTINCT work_id) FROM catalog.edition WHERE publisher_id = p.id)"}::int AS works,
            (SELECT count(*) FROM catalog.edition WHERE publisher_id = p.id)::int AS editions
     FROM catalog.publisher p WHERE p.id = $1`,
    [pid],
  );
  if (rows[0]?.visibility === "hidden") return null;
  return rows[0] ?? null;
}

/**
 * People on a work page. Authors come in the pipeline's order (serving.work_author: most-credited
 * first); someone credited as author on only a minority of editions while the main author is on
 * most (e.g. an editor listed as author on one edition) is returned as 'editor'.
 * Falls back to plain credit order on builds without that view.
 */
async function workPeople(wid: string) {
  const slug = slugSql((await hasSlugs()) ? "person" : null, "id");
  try {
    return await pool.query<Work["authors"][number]>(
      `WITH r AS (
         SELECT p.id, ${NAME()} AS name, ${NAME_ALT()} AS alt,
                CASE WHEN c.role = 'author' AND wa.main IS FALSE THEN 'editor' ELSE c.role END AS role,
                min(c.position) AS pos, min(wa.rank) AS rk
         FROM catalog.edition e
         JOIN catalog.contribution c ON c.edition_id = e.id
         JOIN catalog.person p ON p.id = c.person_id
         LEFT JOIN serving.work_author wa ON c.role = 'author' AND wa.work_id = e.work_id AND wa.person_id = p.id
         WHERE e.work_id = $1
         GROUP BY p.id, 4)
       SELECT id, ${slug} AS slug, name, alt, role FROM r ORDER BY (role = 'author') DESC, rk NULLS LAST, pos`,
      [wid],
    );
  } catch {
    return pool.query<Work["authors"][number]>(
      `SELECT p.id, ${slugSql(null, "p.id")} AS slug, ${NAME()} AS name,
              ${NAME_ALT()} AS alt, c.role, min(c.position) AS pos
       FROM catalog.edition e JOIN catalog.contribution c ON c.edition_id = e.id JOIN catalog.person p ON p.id = c.person_id
       WHERE e.work_id = $1 GROUP BY p.id, c.role ORDER BY (c.role = 'author') DESC, pos`,
      [wid],
    );
  }
}

/** Both ends of the about_person decisions, following merges. */
const ABOUT = `SELECT DISTINCT coalesce(rw.new_id, d.subject_id) AS work_id, coalesce(rp.new_id, d.object_id) AS person_id
  FROM catalog.decision d
  LEFT JOIN catalog.redirect rw ON rw.old_id = d.subject_id LEFT JOIN catalog.redirect rp ON rp.old_id = d.object_id
  WHERE d.kind = 'about_person' AND d.revoked_at IS NULL`;

async function peopleAbout(wid: string): Promise<Work["about"]> {
  const slug = slugSql((await hasSlugs()) ? "person" : null, "p.id");
  return pool
    .query<Work["about"][number]>(
      `SELECT p.id, ${slug} AS slug, ${NAME()} AS name, ${NAME_ALT()} AS alt
       FROM (${ABOUT}) a JOIN catalog.person p ON p.id = a.person_id WHERE a.work_id = $1 ORDER BY name`,
      [wid],
    )
    .then((r) => r.rows)
    .catch(() => []);
}

/** Books by others about this person ("About them" on the author page). */
export async function booksAbout(personId: string): Promise<WorkHit[]> {
  return pageCached("booksAbout", personId, async () => {
    if (!isUuid(personId)) return [];
    const { rows } = await pool.query<{ work_id: string }>(`SELECT work_id::text FROM (${ABOUT}) a WHERE a.person_id = $1`, [personId]);
    return getWorkHits(rows.map((r) => r.work_id));
  });
}

const relatedWork = (r: RelatedWork): RelatedWork => ({
  id: r.id,
  slug: r.slug,
  title: r.title,
  detail: r.detail,
  cover_url: r.cover_url,
  authors: r.authors,
  authors_en: r.authors_en,
});

export async function getWork(id: string): Promise<Work | null> {
  if (!isUuid(id)) return null;
  return pageCached("getWork", id, () => loadWork(id));
}

async function loadWork(id: string): Promise<Work | null> {
  if (!isUuid(id)) return null;
  const wid = await resolveId(id);
  const slugs = await hasSlugs();
  const cols = await servingCols();
  const slugOf = (type: EntityType, expr: string) => slugSql(slugs ? type : null, expr);

  const w = await pool
    .query(
      `SELECT id, ${slugOf("work", "id")} AS slug, ${SHOWN_TITLE("title")} AS title, ${SHOWN_TITLE("title_rom")} AS title_rom, ${SHOWN_TITLE("kind")} AS second_kind, orig_title, orig_lang, subtitle, first_year,
              description, description_source, description_url, visibility, kind_hint, extra->'one_book' AS one_book${cols.has(PROFILES) ? ", description_en" : ""}${cols.has("anthology") ? ", together" : ""}
       FROM catalog.work WHERE id = $1`,
      [wid],
    )
    .catch(() =>
      // Builds before orig_title/orig_lang
      pool.query(
        `SELECT id, ${slugOf("work", "id")} AS slug, title, title_rom, NULL AS orig_title, NULL AS orig_lang, subtitle, first_year,
                description, description_source, description_url, 'listed' AS visibility, NULL AS kind_hint, NULL AS one_book
         FROM catalog.work WHERE id = $1`,
        [wid],
      ),
    );
  // Hidden works (docs/catalog/types.md "Visibility") have no page; middleware already 404s them.
  if (!w.rows[0] || w.rows[0].visibility === "hidden" || (w.rows[0].kind_hint === "scripture" && !SCRIPTURE_PAGES)) return null;
  delete w.rows[0].visibility;
  const kindHint: string | null = w.rows[0].kind_hint ?? null;
  delete w.rows[0].kind_hint;
  const together = Boolean(w.rows[0].together);
  delete w.rows[0].together;

  // a hidden publisher (no page) is shown as text, not linked
  const cover = EDITION_COVER(cols);
  const pubId = cols.has(PUB_PROFILE) ? "CASE WHEN pb.visibility = 'hidden' THEN NULL ELSE e.publisher_id END" : "e.publisher_id";
  const [authors, editions, subjects, translations, related] = await Promise.all([
    workPeople(wid),
    pool.query<Omit<Edition, "offers">>(
      `SELECT e.id, e.isbn13, e.title, e.title_rom, e.subtitle, coalesce(pb.name_bn, pb.name_en) AS publisher, ${pubId} AS publisher_id,
              ${slugOf("publisher", pubId)} AS publisher_slug,
              coalesce(e.extra->>'publisher_status' IN ('confirmed_self', 'likely_self'), false) AS self_published,
              e.pub_year, e.pages, e.lang, e.format, e.edition_stmt, e.extra->>'volume' AS volume, e.price_bdt::text, e.price_date::text,
              cov.url AS cover_url,
              coalesce((SELECT json_agg(json_build_object('id', c.person_id, 'role', c.role) ORDER BY c.role, c.position)
                        FROM catalog.contribution c WHERE c.edition_id = e.id), '[]') AS credits,
              CASE WHEN e.format IN ('ebook', 'audiobook') THEN 5 -- never the edition shown first when a printed one exists (D-115)
                   -- one volume of the book: after a complete edition with a cover, the earliest volume first, as in 002_serving.sql (D-122)
                   WHEN e.extra->>'volume' IS NOT NULL
                   THEN CASE WHEN cov.url IS NOT NULL THEN 2.1 ELSE 4.1 END
                        + (least(split_part(split_part(e.extra->>'volume', '/', 1), '-', 1)::int, 90) - 1) * 0.005 + CASE WHEN e.isbn13 IS NOT NULL THEN 0 ELSE 0.002 END
                   WHEN cov.url IS NOT NULL
                   THEN CASE WHEN e.isbn13 IS NOT NULL THEN 1 ELSE 2 END
                   ELSE CASE WHEN e.isbn13 IS NOT NULL THEN 3 ELSE 4 END END::float8 AS level,
              coalesce((SELECT array_agg(i.value) FROM catalog.identifier i
                        WHERE i.entity_type = 'edition' AND i.entity_id = e.id AND i.scheme = 'isbn_claimed'), '{}') AS claimed_isbns
       FROM catalog.edition e LEFT JOIN catalog.publisher pb ON pb.id = e.publisher_id
       -- one lookup per edition: asked again with EXISTS, a book of 100 editions read every cover in the catalog
       LEFT JOIN LATERAL (SELECT ${cover.url} AS url FROM catalog.cover cv WHERE cv.edition_id = e.id ${cover.where} ORDER BY ${cover.order} LIMIT 1) cov ON true
       WHERE e.work_id = $1
       ORDER BY (e.isbn13 IS NOT NULL) DESC, e.pages IS NULL, e.pub_year DESC NULLS LAST`,
      [wid],
    ),
    // As the lists see them: raw subjects without the ones wrong for this book, plus the derived markers
    // (lib/genres.ts mark, GENRE_MARK). Before the serving view had subjects: the raw ones.
    pool.query<{ subject: string }>(
      (await servingCols()).has("subjects")
        ? "SELECT unnest(b.subjects) AS subject FROM serving.book_search b WHERE b.work_id = $1"
        : "SELECT DISTINCT subject FROM catalog.subject WHERE work_id = $1",
      [wid],
    ),
    // Optional: older builds lack these.
    pool
      .query<Translation>(
        `SELECT lang, translators, translator_ids::text[] AS translator_ids, edition_count, edition_ids::text[] AS edition_ids,
                first_year, last_year, is_original
         FROM serving.work_translation WHERE work_id = $1 ORDER BY position`,
        [wid],
      )
      .then((r) => r.rows)
      .catch(() => [] as Translation[]),
    pool
      .query<RelatedWork & { dir: "adaptation" | "source" }>(
        `SELECT CASE WHEN r.related_work_id = $1 THEN 'adaptation' ELSE 'source' END AS dir,
                o.id, ${slugOf("work", "o.id")} AS slug, coalesce(b.title, o.title) AS title, r.detail, ${COVER()} AS cover_url, b.authors, ${AUTHORS_EN()} AS authors_en
         FROM catalog.work_relation r
         JOIN catalog.work o ON o.id = CASE WHEN r.related_work_id = $1 THEN r.work_id ELSE r.related_work_id END
         LEFT JOIN serving.book_search b ON b.work_id = o.id
         WHERE (r.work_id = $1 OR r.related_work_id = $1) AND r.kind = 'adaptation_of' AND o.visibility <> 'hidden'
         ORDER BY b.edition_count DESC NULLS LAST, o.title
         LIMIT 40`,
        [wid],
      )
      .then((r) => r.rows)
      .catch(() => []),
  ]);

  // Seller offers (D-034): only partner sellers are shown, and there are none yet, so Rokomari's
  // stored offers stay for matching only. Add a seller key here when a store partners.
  const offers = new Map<string, Offer[]>();
  if (PARTNER_SELLERS.length) try {
    const { rows } = await pool.query<Offer & { edition_id: string }>(
      `SELECT edition_id, seller, url, price_bdt::text, seen_at::text FROM catalog.offer
       WHERE edition_id = ANY($1::uuid[]) AND seller = ANY($2) ORDER BY seller`,
      [editions.rows.map((e) => e.id), PARTNER_SELLERS],
    );
    for (const { edition_id, ...o } of rows) offers.set(edition_id, [...(offers.get(edition_id) ?? []), o]);
  } catch {}
  // Demo partner publishers (demo-offers.ts, DEMO_OFFERS=off removes them) sell their own editions,
  // after any real partner offer. Base: the list price, else a stored seller price used only as a
  // reference (never shown as that seller's).
  if (demoOffersOn()) {
    const ref = new Map<string, number>();
    const unpriced = editions.rows.filter((e) => !e.price_bdt && isDemoPartner(e.publisher_id)).map((e) => e.id);
    if (unpriced.length)
      await pool
        .query<{ edition_id: string; p: string }>(
          `SELECT edition_id, min(price_bdt)::text AS p FROM catalog.offer
           WHERE edition_id = ANY($1::uuid[]) AND price_bdt IS NOT NULL GROUP BY 1`,
          [unpriced],
        )
        .then((r) => r.rows.forEach((x) => ref.set(x.edition_id, Number(x.p))))
        .catch(() => {});
    for (const e of editions.rows) {
      const demo = demoOffer(e, e.price_bdt ? Number(e.price_bdt) : (ref.get(e.id) ?? null));
      if (demo) offers.set(e.id, [...(offers.get(e.id) ?? []), demo]);
    }
  }

  const work = w.rows[0];
  const [structure, inBook, about, defaultEdition] = await Promise.all([
    workStructure(wid, slugs), workPieces(wid), peopleAbout(wid), todaysEdition(wid, editions.rows, w.rows[0].orig_lang ?? null)]);
  // Notable pieces: on their Contents line when the link came from the Contents, else listed apart.
  const onLine = new Map(inBook.filter((p) => p.evidence === "contents" && p.detail).map((p) => [p.detail!, p]));
  const contents = structure.contents.map((c) => {
    const p = onLine.get(String(c.position));
    return p ? { ...c, piece: { id: p.id, slug: p.slug, kind: p.kind } } : c;
  });
  const shown = new Set(contents.flatMap((c) => (c.piece ? [c.piece.id] : [])));
  // Anthologies (docs/catalog/types.md): marked so, 4+ main authors, or Contents by 2+ authors outside a series.
  const mainAuthors = authors.rows.filter((a) => a.role === "author").length;
  const contentAuthors = new Set(structure.contents.flatMap((c) => (c.author ? [c.author.trim().toLowerCase()] : []))).size;
  const anthology = together || mainAuthors >= ANTHOLOGY_MIN_AUTHORS || (structure.series.length === 0 && contentAuthors >= 2);
  const type = bookType(kindHint, structure.kind);
  if (type === "scripture") {
    const sacred = sacredText(wid);
    if (!sacred) return null; // typed, not on our list yet: no page (docs/catalog/types.md "Scripture")
    return {
      ...work, first_year: null, orig_title: null, orig_lang: null, subtitle: null, description: null, description_source: null, description_url: null, description_en: null,
      authors: [], editions: [], default_edition_id: null, subjects: [], translations: [], adaptations: [], adapted_from: [],
      contents: [], contained_in: [], part_of: null, series: [], kind: "single", type, anthology: false, about: [], pieces: [],
      one_book: null,
      sacred: { cover: sacredCover(sacred), about: sacred.about, credit: sacred.credit },
    };
  }
  if (!descAllowed(work.description_source)) Object.assign(work, { description: null, description_source: null, description_url: null, description_en: null });

  return {
    ...work,
    authors: authors.rows,
    editions: editions.rows.map((e) => ({ ...e, offers: offers.get(e.id) ?? [] })),
    default_edition_id: defaultEdition,
    subjects: subjects.rows.map((s) => s.subject),
    translations,
    adaptations: related.filter((r) => r.dir === "adaptation").map(relatedWork),
    adapted_from: related.filter((r) => r.dir === "source").map(relatedWork),
    ...structure,
    contents,
    type,
    anthology,
    about,
    pieces: inBook.filter((p) => !shown.has(p.id)).map(({ evidence, ...p }) => (void evidence, p)),
  };
}

/** Sellers whose links and prices are shown (D-034): none until a store partners. */
const PARTNER_SELLERS: string[] = [];

/**
 * The edition a reader sees when they haven't chosen one (D-034, docs/catalog/editions.md "Which edition comes first"):
 * today's pick among the editions at the best data level, ordered by id. Same function as the
 * Discover cover (serving.daily_pick), so both show the same edition on a given day. Never by
 * publisher, partner status or popularity.
 */
async function todaysEdition(
  workId: string,
  all: { id: string; level: number; lang: string | null }[],
  origLang: string | null,
): Promise<string | null> {
  if (!all.length) return null;
  // Language first (editions are also translations): Bangla text if any (the original or any Bangla
  // translation, all translators alike), else the original language, else every edition.
  const bn = all.filter((e) => e.lang === "bn");
  const orig = origLang ? all.filter((e) => e.lang === origLang) : [];
  const eds = bn.length ? bn : orig.length ? orig : all;
  const best = Math.min(...eds.map((e) => e.level));
  const tied = eds.filter((e) => e.level === best).map((e) => e.id).sort();
  if (tied.length === 1) return tied[0];
  try {
    const { rows } = await pool.query<{ i: number }>(`SELECT serving.daily_pick($1, $2) AS i`, [workId, tied.length]);
    return tied[(rows[0]?.i ?? 1) - 1] ?? tied[0];
  } catch {
    return tied[0]; // a database without the serving functions
  }
}

/** Today's cover of a work among its best editions' covers (serving.daily_cover, 002_serving.sql). */
const COVER = (a = "b") =>
  `CASE WHEN (SELECT sw.kind_hint FROM catalog.work sw WHERE sw.id = ${a}.work_id) = 'scripture' THEN ${sacredCoverSql(`${a}.work_id`)} ELSE serving.daily_cover(${a}.work_id,
     ARRAY(SELECT x.u FROM unnest(${a}.cover_urls) WITH ORDINALITY x(u, i) WHERE NOT x.u = ANY(${BLOCKED_COVERS}) ORDER BY x.i),
     CASE WHEN ${a}.cover_url = ANY(${BLOCKED_COVERS}) THEN NULL ELSE ${a}.cover_url END) END`;

// ───────────── notable pieces (catalog/sql/010_pieces.sql, docs/catalog/pieces.md "Pieces") ─────────────
const PIECE_COLS = (p: string) => `${p}.id, ${p}.slug, ${p}.title_bn AS title, ${p}.title_en, ${p}.kind, ${p}.year`;
const hasPieces = async () => (await servingCols()).has(PIECES);

/** Optional piece tables / the Bangla ICU collation (cached briefly): texts and audio (010_pieces.sql, 2026-12-11). */
let pieceExtras: { at: number; text: boolean; audio: boolean; bn: boolean; phon: boolean } | null = null;
async function pieceMedia() {
  if (pieceExtras && Date.now() - pieceExtras.at < 30_000) return pieceExtras;
  const { rows } = await pool.query<{ text: boolean; audio: boolean; bn: boolean; phon: boolean }>(
    `SELECT to_regclass('catalog.piece_text') IS NOT NULL AS text, to_regclass('catalog.piece_audio') IS NOT NULL AS audio,
            EXISTS (SELECT 1 FROM pg_collation WHERE collname = 'bn-x-icu') AS bn,
            EXISTS (SELECT 1 FROM information_schema.columns
                    WHERE table_schema = 'catalog' AND table_name = 'piece_live' AND column_name = 'phon') AS phon`,
  );
  pieceExtras = { at: Date.now(), ...rows[0] };
  return pieceExtras;
}

/**
 * An author's pieces in reading order: year first published, then pieces with no year by Bangla
 * title (ICU "bn", as Intl.Collator("bn")). The same order drives the author page list, the full
 * list (/piece?by=…) and a piece page's previous / next.
 */
const pieceOrder = (bn: boolean, p = "p") => `${p}.year NULLS LAST, ${p}.title_bn${bn ? ` COLLATE "bn-x-icu"` : ""}, ${p}.id`;

/**
 * Piece title search: the query (normalized, `$n`) inside the Bangla or English title, or, for a
 * Latin query, its phonetic key (phon.ts) equal to or starting one of the piece's
 * keys (catalog.piece.phon, pieces.py phon_keys), so "bidrohi" finds বিদ্রোহী. `n` and `k` are the
 * SQL parameters holding the query and its keys (pieceKeys, a text[]).
 */
const pieceMatch = (phon: boolean, n: string, k: string, p = "p") =>
  `(catalog.norm(${p}.title_bn) LIKE '%' || catalog.norm(${n}) || '%'
    OR catalog.norm(${p}.title_en) LIKE '%' || catalog.norm(${n}) || '%'${
      phon
        ? `
    OR EXISTS (SELECT 1 FROM unnest(${p}.phon) x, unnest(${k}::text[]) y WHERE x LIKE y || '%')`
        : ""
    })`;
/**
 * Phonetic keys of a Latin query for piece search (null for Bangla text): the English reading
 * (phon.ts) and a Banglish one where gh is the aspirate গ/ঘ, not silent ("megh" = মেঘ, "dui bigha").
 * Two letters are enough: a key matches the start of a title's key.
 */
function pieceKeys(term: string): string[] | null {
  const keys = [latinPhonKey(term, 2), latinPhonKey(term.replace(/gh/gi, "g"), 2)].filter((k): k is string => Boolean(k));
  // a key that only starts another is looser ("dui bigha": tb would match every তব…): keep the longer
  const kept = keys.filter((k) => !keys.some((o) => o !== k && o.startsWith(k)));
  return kept.length ? [...new Set(kept)] : null;
}
/** How well a piece title fits the query: exact title first, then title starting with it. */
const pieceRank = (n: string, p = "p") =>
  `(coalesce(catalog.norm(${p}.title_bn) = catalog.norm(${n}), false) OR coalesce(catalog.norm(${p}.title_en) = catalog.norm(${n}), false)) DESC,
   coalesce(catalog.norm(${p}.title_bn) LIKE catalog.norm(${n}) || '%', false) DESC`;

/** Pieces with a page held by this book (not those that became books themselves). [] before 010_pieces.sql. */
async function workPieces(wid: string): Promise<(PieceRef & { detail: string | null; evidence: string })[]> {
  if (!(await hasPieces())) return [];
  return pool
    .query<PieceRef & { detail: string | null; evidence: string }>(
      `SELECT ${PIECE_COLS("p")}, i.detail, i.evidence
       FROM catalog.piece_in_live i JOIN catalog.piece_live p ON p.id = i.piece_id AND p.work_id IS NULL
       WHERE i.work_id = $1 ORDER BY NULLIF(i.detail, '')::int NULLS LAST, p.sitelinks DESC NULLS LAST, p.title_bn LIMIT 60`,
      [wid],
    )
    .then((r) => r.rows)
    .catch(() => []);
}

/** How many of an author's pieces the author page carries (the most famous); the rest: authorPieceList. */
export const AUTHOR_PIECES = 100;

/**
 * An author's notable pieces ("Famous poems and stories"): the AUTHOR_PIECES most famous (Wikimedia
 * sitelinks), in reading order (pieceOrder). [] before 010_pieces.sql.
 */
export async function authorPieces(personId: string): Promise<PieceRef[]> {
  return pageCached("authorPieces", personId, () => loadAuthorPieces(personId));
}

async function loadAuthorPieces(personId: string): Promise<PieceRef[]> {
  if (!isUuid(personId) || !(await hasPieces())) return [];
  const { bn } = await pieceMedia();
  return pool
    .query<PieceRef>(
      `SELECT ${PIECE_COLS("p")} FROM (
         SELECT * FROM catalog.piece_live p WHERE p.person_id = $1 AND p.work_id IS NULL
         ORDER BY p.sitelinks DESC NULLS LAST, p.id LIMIT ${AUTHOR_PIECES}) p
       ORDER BY ${pieceOrder(bn)}`,
      [personId],
    )
    .then((r) => r.rows)
    .catch(() => []);
}

/**
 * All of an author's pieces, one kind or all, in reading order, a page at a time (/piece?by=…);
 * with `q`, only those whose title matches (pieceMatch), best matches first. `kinds` counts the
 * matches per kind.
 */
export async function authorPieceList(
  personId: string,
  kind: PieceKind | null,
  page: number,
  size = 100,
  q = "",
): Promise<{ author: Piece["author"]; pieces: PieceRef[]; kinds: Partial<Record<PieceKind, number>> } | null> {
  if (!isUuid(personId) || !(await hasPieces())) return null;
  const [{ bn, phon }, slugs] = await Promise.all([pieceMedia(), hasSlugs()]);
  const term = q.trim().slice(0, 120);
  // $4 query, $5 its phonetic key; both null without a query (then every piece matches)
  const match = `($4::text IS NULL OR ${pieceMatch(phon, "$4", "$5")})`;
  const args = [term || null, term ? pieceKeys(term) : null];
  const [author, list, kinds] = await Promise.all([
    pool.query<Piece["author"]>(
      `SELECT p.id, ${slugSql(slugs ? "person" : null, "p.id")} AS slug, ${NAME()} AS name,
              ${NAME_ALT()} AS alt
       FROM catalog.person p WHERE p.id = $1`,
      [personId],
    ),
    pool.query<PieceRef>(
      `SELECT ${PIECE_COLS("p")} FROM catalog.piece_live p
       WHERE p.person_id = $1 AND p.work_id IS NULL AND ($2::text IS NULL OR p.kind = $2) AND ${match}
       ORDER BY ${term ? `${pieceRank("$4")}, ` : ""}${pieceOrder(bn)} LIMIT ${size} OFFSET $3`,
      [personId, kind, Math.max(0, page - 1) * size, ...args],
    ),
    pool.query<{ kind: PieceKind; n: number }>(
      `SELECT kind, count(*)::int AS n FROM catalog.piece_live p
       WHERE p.person_id = $1 AND p.work_id IS NULL AND ($2::text IS NULL OR ${pieceMatch(phon, "$2", "$3")})
       GROUP BY kind`,
      [personId, ...args],
    ),
  ]);
  if (!author.rows[0]) return null;
  return { author: author.rows[0], pieces: list.rows, kinds: Object.fromEntries(kinds.rows.map((r) => [r.kind, r.n])) };
}

/** A piece in search results, with its author's name. */
export type PieceHit = PieceRef & { author: { id: string; slug: string | null; name: string; alt: string | null } };

/**
 * Every piece's titles as search compares them, most famous first. Kept in memory (some 3,000 rows): normalizing them
 * for each search took 140 ms, at every letter typed.
 */
type PieceTitle = { id: string; bn: string | null; en: string | null; phon: string[] | null };
let pieceTitleMem: { at: number; ver: string; list: Promise<PieceTitle[]> } | null = null;
async function pieceTitles(): Promise<PieceTitle[]> {
  const [ver, { phon }] = await Promise.all([catalogVersion(), pieceMedia()]);
  if (pieceTitleMem?.ver === ver && Date.now() - pieceTitleMem.at < 60 * 60_000) return pieceTitleMem.list;
  const list = pool
    .query<PieceTitle>(
      `SELECT p.id, catalog.norm(p.title_bn) AS bn, catalog.norm(p.title_en) AS en, ${phon ? "p.phon" : "NULL::text[] AS phon"}
       FROM catalog.piece_live p JOIN catalog.person a ON a.id = p.person_id
       WHERE p.work_id IS NULL ORDER BY p.sitelinks DESC NULLS LAST, p.id`,
    )
    .then((r) => r.rows);
  const mem = { at: Date.now(), ver, list };
  pieceTitleMem = mem;
  list.catch(() => pieceTitleMem === mem && (pieceTitleMem = null));
  return list;
}

/**
 * Pieces whose title matches a search (pieceMatch): exact titles first, then the most famous
 * (sitelinks). For the search page and the suggestions dropdown. [] before 010_pieces.sql.
 */
export async function searchPieces(q: string, limit = 4): Promise<PieceHit[]> {
  const term = q.trim().slice(0, 120);
  if (term.length < 2 || !(await hasPieces())) return [];
  const [all, slugs, asked] = await Promise.all([pieceTitles(), hasSlugs(), pool.query<{ n: string | null }>("SELECT catalog.norm($1) AS n", [term])]);
  const n = asked.rows[0]?.n;
  const keys = pieceKeys(term) ?? [];
  const has = (t: string | null) => Boolean(n && t?.includes(n));
  // As pieceMatch and pieceRank.
  const ids = all
    .filter((p) => has(p.bn) || has(p.en) || p.phon?.some((x) => keys.some((k) => x.startsWith(k))))
    .map((p) => ({ id: p.id, rank: n && (p.bn === n || p.en === n) ? 0 : n && p.bn?.startsWith(n) ? 1 : 2 }))
    .sort((a, b) => a.rank - b.rank) // pieceTitles' order holds within a rank
    .slice(0, Math.min(Math.max(limit, 1), 20))
    .map((p) => p.id);
  if (!ids.length) return [];
  const { rows } = await pool.query<PieceRef & { author_id: string; author_slug: string | null; author_name: string; author_alt: string | null }>(
    `SELECT ${PIECE_COLS("p")}, a.id AS author_id, ${slugSql(slugs ? "person" : null, "a.id")} AS author_slug,
            ${NAME("a")} AS author_name, ${NAME_ALT("a")} AS author_alt
     FROM catalog.piece_live p JOIN catalog.person a ON a.id = p.person_id
     WHERE p.id = ANY($1::uuid[]) ORDER BY array_position($1::uuid[], p.id)`,
    [ids],
  );
  return rows.map(({ author_id, author_slug, author_name, author_alt, ...p }) => ({
    ...p,
    author: { id: author_id, slug: author_slug, name: author_name, alt: author_alt },
  }));
}

/**
 * A piece page by slug or id. `slug` is the canonical key; `book` is set when the piece has since
 * become a catalog work of its own (the page redirects there). Null when unknown or revoked.
 * The public-domain text comes in the same row (one query, never fetched from Wikisource here).
 */
export async function getPiece(key: string): Promise<{ piece: Piece; book: { id: string; slug: string | null } | null } | null> {
  if (!(await hasPieces())) return null;
  const media = await pieceMedia();
  type Row = PieceRef & {
    person_id: string;
    work_id: string | null;
    wikisource_url: string | null;
    public_domain: boolean;
    text_html: string | null;
    text_url: string | null;
    text_chars: number | null;
  };
  const { rows } = await pool.query<Row>(
    `SELECT ${PIECE_COLS("p")}, p.person_id, p.work_id, p.wikisource_url, p.public_domain,
            ${media.text ? "t.html AS text_html, t.source_url AS text_url, t.chars AS text_chars" : "NULL AS text_html, NULL AS text_url, NULL AS text_chars"}
     FROM catalog.piece_live p
     ${media.text ? "LEFT JOIN catalog.piece_text t ON t.piece_id = p.id AND t.revoked_at IS NULL AND p.public_domain" : ""}
     WHERE p.slug = lower($1) OR p.id = $2::uuid
     LIMIT 1`,
    [key, isUuid(key) ? key : null],
  );
  const r = rows[0];
  if (!r) return null;
  const slugs = await hasSlugs();
  const none: Piece["nav"] = { prev: null, next: null, index: 0, total: 0 };
  if (r.work_id) {
    const b = await pool.query<{ id: string; slug: string | null }>(
      `SELECT o.id, ${slugSql(slugs ? "work" : null, "o.id")} AS slug FROM catalog.work o WHERE o.id = $1 AND o.visibility <> 'hidden'`,
      [r.work_id],
    );
    if (b.rows[0])
      return {
        piece: { ...r, author: { id: r.person_id, slug: null, name: "", alt: null }, read_url: null, books: [], text: null, audio: [], nav: none },
        book: b.rows[0],
      };
  }
  type NavRow = PieceRef & { pos: "prev" | "next" | "self"; idx: number; total: number };
  const [author, books, audio, nav] = await Promise.all([
    pool.query<Piece["author"]>(
      `SELECT p.id, ${slugSql(slugs ? "person" : null, "p.id")} AS slug, ${NAME()} AS name,
              ${NAME_ALT()} AS alt
       FROM catalog.person p WHERE p.id = $1`,
      [r.person_id],
    ),
    pool.query<Piece["books"][number]>(
      `SELECT o.id, ${slugSql(slugs ? "work" : null, "o.id")} AS slug, coalesce(b.title, o.title) AS title, i.detail, ${COVER()} AS cover_url, b.authors, ${AUTHORS_EN()} AS authors_en, i.evidence
       FROM catalog.piece_in_live i
       JOIN catalog.work o ON o.id = i.work_id AND o.visibility <> 'hidden'
       LEFT JOIN serving.book_search b ON b.work_id = o.id
       WHERE i.piece_id = $1
       ORDER BY b.popularity DESC NULLS LAST, b.edition_count DESC NULLS LAST, o.title LIMIT 40`,
      [r.id],
    ),
    media.audio && r.public_domain
      ? pool
          .query<PieceAudio>(
            `SELECT file, url, licence, licence_url, artist, duration_s FROM catalog.piece_audio
             WHERE piece_id = $1 AND revoked_at IS NULL ORDER BY via = 'wikisource' DESC, file LIMIT 3`,
            [r.id],
          )
          .then((x) => x.rows)
          .catch(() => [])
      : Promise.resolve([] as PieceAudio[]),
    // previous / next of the same kind by this author, in reading order
    pool
      .query<NavRow>(
        `WITH o AS (
           SELECT ${PIECE_COLS("p")}, row_number() OVER w AS idx, count(*) OVER () AS total,
                  lag(p.id) OVER w AS prev_id, lead(p.id) OVER w AS next_id
           FROM catalog.piece_live p WHERE p.person_id = $1 AND p.kind = $2 AND p.work_id IS NULL
           WINDOW w AS (ORDER BY ${pieceOrder(media.bn)}))
         SELECT x.id, x.slug, x.title, x.title_en, x.kind, x.year, x.idx::int AS idx, x.total::int AS total,
                CASE WHEN x.id = s.prev_id THEN 'prev' WHEN x.id = s.next_id THEN 'next' ELSE 'self' END AS pos
         FROM o s JOIN o x ON x.id IN (s.id, s.prev_id, s.next_id) WHERE s.id = $3`,
        [r.person_id, r.kind, r.id],
      )
      .then((x) => x.rows)
      .catch(() => [] as NavRow[]),
  ]);
  if (!author.rows[0]) return null;
  const ref = ({ id, slug, title, title_en, kind, year }: PieceRef): PieceRef => ({ id, slug, title, title_en, kind, year });
  const self = nav.find((x) => x.pos === "self");
  const prev = nav.find((x) => x.pos === "prev");
  const next = nav.find((x) => x.pos === "next");
  const { id, slug, title, title_en, kind, year } = r;
  return {
    piece: {
      id, slug, title, title_en, kind, year,
      author: author.rows[0],
      // Read free: only a public-domain text (docs/catalog/pieces.md "Pieces"); never shown otherwise.
      read_url: r.public_domain && r.wikisource_url?.startsWith("https://bn.wikisource.org/") ? r.wikisource_url : null,
      books: books.rows,
      text:
        r.text_html && r.text_url?.startsWith("https://bn.wikisource.org/")
          ? { html: r.text_html, source_url: r.text_url, chars: r.text_chars ?? 0 }
          : null,
      audio: audio.filter((a) => a.url.startsWith("https://upload.wikimedia.org/")),
      nav: { prev: prev ? ref(prev) : null, next: next ? ref(next) : null, index: self?.idx ?? 0, total: self?.total ?? 0 },
    },
    book: null,
  };
}

// ───────────── collections, volumes, series (catalog/sql/004_series.sql) ─────────────
type Structure = Pick<Work, "kind" | "contents" | "contained_in" | "part_of" | "series">;
const NO_STRUCTURE: Structure = { kind: "single", contents: [], contained_in: [], part_of: null, series: [] };

/** Kind, contents, "also in", whole work and series of a work. Empty on builds without part B. */
async function workStructure(wid: string, slugs: boolean): Promise<Structure> {
  const slugOf = (expr: string) => slugSql(slugs ? "work" : null, expr);
  const rel = (alias: string) =>
    `${alias}.id, ${slugOf(`${alias}.id`)} AS slug, coalesce(b.title, ${alias}.title) AS title, ${COVER()} AS cover_url, b.authors, ${AUTHORS_EN()} AS authors_en`;
  try {
    const [k, contents, within, series] = await Promise.all([
      // extra.contents: lines an owner or librarian set (override 'contents'): shown at once, in
      // place of the source's list (work_content, source 'owner').
      pool.query<{ kind: WorkKind; owner: unknown }>("SELECT kind, extra->'contents' AS owner FROM catalog.work WHERE id = $1", [wid]),
      pool.query<{ position: number; title: string; author: string | null; work_title: string | null } & Partial<RelatedWork>>(
        // Content columns come last: the joined work's (null) title must not hide the listed title. Its own name for the work's.
        `SELECT ${rel("o")}, coalesce(b.title, o.title) AS work_title, c.position, c.title, c.author
         FROM catalog.work_content c
         LEFT JOIN catalog.work o ON o.id = c.contained_work_id AND o.visibility <> 'hidden'
         LEFT JOIN serving.book_search b ON b.work_id = o.id
         WHERE c.work_id = $1 ORDER BY c.position LIMIT 200`,
        [wid],
      ),
      pool.query<RelatedWork & { kind: string }>(
        `SELECT r.kind, r.detail, ${rel("o")}
         FROM catalog.work_relation r
         JOIN catalog.work o ON o.id = r.related_work_id AND o.visibility <> 'hidden'
         LEFT JOIN serving.book_search b ON b.work_id = o.id
         WHERE r.work_id = $1 AND r.kind = 'part_of'
         UNION ALL
         SELECT r.kind, r.detail, ${rel("o")}
         FROM catalog.work_relation r
         JOIN catalog.work o ON o.id = r.work_id AND o.visibility <> 'hidden'
         LEFT JOIN serving.book_search b ON b.work_id = o.id
         WHERE r.related_work_id = $1 AND r.kind = 'contains'
         LIMIT 60`,
        [wid],
      ),
      // Each series with this work's neighbours among entries of the same type (books / collections) and
      // the same publisher's set: after volume 5 of ঐতিহ্য's রবীন্দ্র-রচনাবলি comes ঐতিহ্য's volume 6.
      pool.query<{
        id: string; slug: string | null; title: string; position: string | null; is_collection: boolean; set: string | null; set_key: string | null;
        prev: (RelatedWork & { position: string | null }) | null; next: (RelatedWork & { position: string | null }) | null;
      }>(
        `WITH e AS (
           SELECT se.series_id, se.work_id, se.position, se.is_collection, x.set_pub, x.set_tag,
                  row_number() OVER (PARTITION BY se.series_id, se.is_collection, x.set_pub, x.set_tag ORDER BY se.sort_key NULLS LAST, o.title, se.work_id) AS n
           FROM catalog.series_entry se JOIN catalog.work o ON o.id = se.work_id AND o.visibility <> 'hidden'
           CROSS JOIN LATERAL (SELECT (to_jsonb(se)->>'set_publisher_id')::uuid AS set_pub, coalesce(to_jsonb(se)->>'set_tag', '') AS set_tag) x
           WHERE se.series_id IN (SELECT series_id FROM catalog.series_entry WHERE work_id = $1)),
         nb AS (
           SELECT e.series_id, e.is_collection, e.set_pub, e.set_tag, e.n, e.position,
                  json_build_object('id', o.id, 'slug', ${slugOf("o.id")}, 'title', coalesce(b.title, o.title), 'detail', NULL,
                                    'cover_url', ${COVER()}, 'authors', b.authors, 'authors_en', ${AUTHORS_EN()}, 'position', e.position) AS j
           FROM e JOIN catalog.work o ON o.id = e.work_id LEFT JOIN serving.book_search b ON b.work_id = o.id)
         SELECT s.id, ${slugSql(slugs ? "series" : null, "s.id")} AS slug, s.title, me.position, me.is_collection,
                nullif(concat_ws(' · ', coalesce(sp.name_bn, sp.name_en), CASE WHEN sp.id IS NOT NULL THEN nullif(me.set_tag, '') END), '') AS set,
                CASE WHEN sp.id IS NOT NULL THEN sp.id || '|' || me.set_tag END AS set_key,
                (SELECT j FROM nb WHERE nb.series_id = me.series_id AND nb.is_collection = me.is_collection AND nb.set_pub IS NOT DISTINCT FROM me.set_pub AND nb.set_tag = me.set_tag AND nb.n = me.n - 1) AS prev,
                (SELECT j FROM nb WHERE nb.series_id = me.series_id AND nb.is_collection = me.is_collection AND nb.set_pub IS NOT DISTINCT FROM me.set_pub AND nb.set_tag = me.set_tag AND nb.n = me.n + 1) AS next
         FROM e me JOIN catalog.series s ON s.id = me.series_id LEFT JOIN catalog.publisher sp ON sp.id = me.set_pub
         WHERE me.work_id = $1 ORDER BY s.title`,
        [wid],
      ),
    ]);
    const part = within.rows.find((r) => r.kind === "part_of");
    const owner = k.rows[0]?.owner;
    const ownLines = Array.isArray(owner) ? owner.map(String).filter((s) => s.trim()) : [];
    return {
      kind: k.rows[0]?.kind ?? "single",
      contents: ownLines.length
        ? ownLines.map((title, i) => ({ position: i + 1, title, author: null, work: null }))
        : contents.rows.map(({ position, title, author, work_title, ...o }) => ({
            position,
            title,
            author,
            work: o.id ? relatedWork({ ...(o as RelatedWork), title: work_title ?? title, detail: null }) : null,
          })),
      contained_in: within.rows.filter((r) => r.kind === "contains").map(relatedWork),
      part_of: part ? relatedWork(part) : null,
      series: series.rows,
    };
  } catch {
    return NO_STRUCTURE;
  }
}

/** A series page: its books by position, and separately its collections (omnibus volumes, box sets). */
export async function getSeries(id: string): Promise<Series | null> {
  if (!isUuid(id)) return null;
  return pageCached("getSeries", id, () => loadSeries(id));
}

async function loadSeries(id: string): Promise<Series | null> {
  const sid = await resolveId(id);
  const cols = await servingCols();
  // to_jsonb: a snapshot built before these columns existed still reads (null).
  const s = await pool.query<{ id: string; slug: string | null; title: string; title_rom: string | null; kind: SeriesKind; about: MagazineAbout | null }>(
    `SELECT id, ${slugSql(cols.has(SLUGS) ? "series" : null, "id")} AS slug, title, title_rom, coalesce(to_jsonb(s)->>'kind', 'story') AS kind, to_jsonb(s)->'about' AS about
     FROM catalog.series s WHERE id = $1`,
    [sid],
  );
  if (!s.rows[0]) return null;
  const { rows } = await pool.query<SeriesItem & { is_collection: boolean }>(
    `SELECT ${HIT_COLS(cols)}, se.position, se.sort_key::float8 AS sort_key, se.is_collection, to_jsonb(se)->>'set_tag' AS set_tag,
            CASE WHEN sp.id IS NOT NULL THEN json_build_object('id', sp.id, 'name', coalesce(sp.name_bn, sp.name_en)) END AS set_publisher
     FROM catalog.series_entry se
     JOIN serving.book_search b ON b.work_id = se.work_id
     LEFT JOIN catalog.publisher sp ON sp.id = (to_jsonb(se)->>'set_publisher_id')::uuid
     WHERE se.series_id = $1 AND ${NOT_HIDDEN(cols)}
     ORDER BY se.sort_key NULLS LAST, b.title, b.work_id
     LIMIT 1000`,
    [sid],
  );
  const strip = (r: SeriesItem & { is_collection: boolean }): SeriesItem => {
    const { is_collection, ...item } = r;
    void is_collection;
    return item;
  };
  // What each collection holds (titles in order), for the "Volumes" list.
  const collIds = rows.filter((r) => r.is_collection).map((r) => r.work_id);
  const held = new Map<string, SeriesContent[]>();
  if (collIds.length) {
    const slugs = cols.has(SLUGS);
    const c = await pool
      .query<{ work_id: string; title: string; key: string | null }>(
        `SELECT c.work_id, c.title, CASE WHEN o.id IS NOT NULL THEN coalesce(${slugSql(slugs ? "work" : null, "o.id")}, o.id::text) END AS key
         FROM catalog.work_content c
         LEFT JOIN catalog.work o ON o.id = c.contained_work_id AND o.visibility <> 'hidden'
         WHERE c.work_id = ANY($1::uuid[]) ORDER BY c.work_id, c.position`,
        [collIds],
      )
      .catch(() => ({ rows: [] as { work_id: string; title: string; key: string | null }[] }));
    for (const { work_id, ...it } of c.rows) held.set(work_id, [...(held.get(work_id) ?? []), it]);
  }
  return {
    ...s.rows[0],
    books: rows.filter((r) => !r.is_collection).map(strip),
    collections: rows.filter((r) => r.is_collection).map((r) => ({ ...strip(r), contents: held.get(r.work_id) ?? [] })),
  };
}

export type SeriesHit = {
  id: string;
  slug: string | null;
  title: string;
  title_rom: string | null;
  books: number;
  collections: number;
  /** Up to three covers of its first entries, for the stacked-books visual. */
  covers: { id: string; title: string; url: string | null }[];
  /** Its main author(s), up to two (majorAuthors), as the Bangla view shows them; authors_en: the English view (nameIn, lib/names.ts). */
  authors: string | null;
  authors_en?: string | null;
  /**
   * The query names this series (STRONG_SERIES): shown above the books, its members first among
   * them. Otherwise a weaker name match, shown below the books.
   */
  strong: boolean;
};

/** Weak (non-strong) series below this name similarity are not returned. */
const WEAK_SERIES_MIN = 0.3;

/**
 * Series whose name matches `q`, best first: strong matches (the query names the series), then
 * name similarity, then size. Candidates: substring / trigram word match on series.search (all
 * its folded names; index series_search_trgm, catalog/sql/004_series.sql) plus strong matches on
 * the stored names and phonetic keys. Empty on builds without series.
 */
export async function searchSeries(q: string, limit = 3): Promise<SeriesHit[]> {
  const term = q.trim();
  if (term.length < 2) return [];
  const cols = await servingCols();
  if (!cols.has(KINDS)) return [];
  const keys = cols.has(SERIES_KEYS);
  const { rows } = await pool.query<SeriesHit & { entries: [string | null, boolean, string | null][] }>(
    `WITH q AS (SELECT catalog.norm($1) AS n${keys ? ", catalog.series_fold($1) AS f, $3::text AS p" : ""}),
     c AS (
       ${
         keys
           ? `SELECT s.id FROM catalog.series s, q WHERE s.search LIKE '%' || q.f || '%' OR q.f <% s.search
              UNION SELECT s.id FROM catalog.series s, q WHERE ${STRONG_SERIES}`
           : `SELECT s.id FROM catalog.series s, q
              WHERE catalog.norm(s.title) LIKE '%' || q.n || '%' OR catalog.norm(s.title_rom) LIKE '%' || q.n || '%'
                 OR catalog.norm(s.title) % q.n OR catalog.norm(s.title_rom) % q.n`
       }),
     s AS (
       SELECT s.id, s.title, s.title_rom, ${keys ? STRONG_SERIES : "false"} AS strong,
              greatest(similarity(catalog.norm(s.title), q.n), coalesce(similarity(catalog.norm(s.title_rom), q.n), 0)) AS score
       FROM catalog.series s, q
       WHERE q.n IS NOT NULL AND s.id IN (SELECT id FROM c))
     SELECT s.id, ${slugSql(cols.has(SLUGS) ? "series" : null, "s.id")} AS slug, s.title, s.title_rom, s.strong,
            e.books, e.collections, coalesce(e.covers, '[]') AS covers, e.entries
     FROM s CROSS JOIN LATERAL (
       SELECT count(*) FILTER (WHERE NOT se.is_collection)::int AS books,
              count(*) FILTER (WHERE se.is_collection)::int AS collections,
              (SELECT json_agg(x) FROM (
                 SELECT b2.work_id AS id, b2.title, ${COVER("b2")} AS url
                 FROM catalog.series_entry s2 JOIN serving.book_search b2 ON b2.work_id = s2.work_id
                 WHERE s2.series_id = s.id AND ${NOT_HIDDEN(cols).replaceAll("b.", "b2.")}
                 ORDER BY (b2.cover_url IS NOT NULL) DESC, s2.is_collection, s2.sort_key NULLS LAST LIMIT 3) x) AS covers,
              json_agg(json_build_array(b.authors, se.is_collection, ${AUTHORS_EN()}) ORDER BY se.sort_key NULLS LAST, b.title) AS entries
       FROM catalog.series_entry se JOIN serving.book_search b ON b.work_id = se.work_id
       WHERE se.series_id = s.id AND ${NOT_HIDDEN(cols)}) e
     WHERE e.books + e.collections > 0 AND (s.strong OR s.score >= ${WEAK_SERIES_MIN})
     ORDER BY s.strong DESC, (s.score >= 0.5) DESC, e.books + e.collections DESC, s.score DESC, s.title
     LIMIT $2`,
    keys ? [term, Math.min(Math.max(limit, 1), 10), latinPhonKey(term)] : [term, Math.min(Math.max(limit, 1), 10)],
  );
  return rows.map(({ entries, ...r }) => ({
    ...r,
    authors: majorAuthors((entries ?? []).map(([authors, is_collection]) => ({ authors, is_collection }))),
    authors_en: majorAuthors((entries ?? []).map(([authors, is_collection, en]) => ({ authors: en ?? authors, is_collection }))),
  }));
}

/** An author's sets (AUTHOR_SETS) as series cards, largest first. Empty on builds without series. */
export async function authorSets(personId: string): Promise<SeriesHit[]> {
  return pageCached("authorSets", personId, () => loadAuthorSets(personId));
}

async function loadAuthorSets(personId: string): Promise<SeriesHit[]> {
  if (!isUuid(personId) || !HAS_SETS(await servingCols())) return [];
  return seriesHits(AUTHOR_SETS("$1::uuid"), personId);
}

/** Cards of these series, in no given order. */
export const seriesCards = (ids: string[]): Promise<SeriesHit[]> => (ids.length ? seriesHits("SELECT unnest($1::uuid[])", ids) : Promise.resolve([]));

/** Series cards for the ids a subquery returns, largest first. */
async function seriesHits(idsSql: string, param: unknown): Promise<SeriesHit[]> {
  const cols = await servingCols();
  const { rows } = await pool.query<SeriesHit>(
    `SELECT s.id, ${slugSql(cols.has(SLUGS) ? "series" : null, "s.id")} AS slug, s.title, s.title_rom, false AS strong,
            e.books, e.collections, coalesce(e.covers, '[]') AS covers, NULL::text AS authors
     FROM catalog.series s CROSS JOIN LATERAL (
       SELECT count(*) FILTER (WHERE NOT se.is_collection)::int AS books,
              count(*) FILTER (WHERE se.is_collection)::int AS collections,
              (SELECT json_agg(x) FROM (
                 SELECT b2.work_id AS id, b2.title, ${COVER("b2")} AS url
                 FROM catalog.series_entry s2 JOIN serving.book_search b2 ON b2.work_id = s2.work_id
                 WHERE s2.series_id = s.id AND b2.visibility = 'listed'
                 ORDER BY (b2.cover_url IS NOT NULL) DESC, s2.sort_key NULLS LAST LIMIT 3) x) AS covers
       FROM catalog.series_entry se JOIN serving.book_search b ON b.work_id = se.work_id
       WHERE se.series_id = s.id AND ${LISTED(cols)}) e
     WHERE e.books + e.collections > 0 AND s.id IN (${idsSql})
     ORDER BY e.books + e.collections DESC, s.title`,
    [param],
  );
  return rows;
}

/** The same pool, for the review/claims module (src/server/catalog/review.ts), which also writes. */
export const catalogPool = pool;

/** A "Did you know?" fact about a work (docs/catalog/pieces.md "Trivia"); strongest first. */
export type TriviaKind =
  | "adaptation" | "award" | "listed" | "banned" | "serialised" | "translations" | "inspired_by" | "inspired" | "first_appearance";
export type Trivia = { id: string; kind: TriviaKind; text_bn: string; text_en: string };
/** Only facts scoring this or more are shown: routine metadata stays stored but hidden (sql/011_trivia.sql). */
export const TRIVIA_MIN_INTEREST = 50;

/** Live trivia for a work (merges followed by catalog.trivia_live). Empty when none or before 011_trivia.sql. */
export async function workTrivia(workId: string): Promise<Trivia[]> {
  if (!isUuid(workId)) return [];
  return pageCached("workTrivia", workId, () => loadWorkTrivia(workId));
}

async function loadWorkTrivia(workId: string): Promise<Trivia[]> {
  return pool
    .query<Trivia>(
      `SELECT DISTINCT ON (t.kind, t.text_en) t.id::text, t.kind, t.text_bn, t.text_en, t.interest, t.rank
       FROM catalog.trivia_live t WHERE t.work_id = $1 AND t.interest >= $2
       ORDER BY t.kind, t.text_en, t.interest DESC`,
      [workId, TRIVIA_MIN_INTEREST],
    )
    .then((r) =>
      (r.rows as (Trivia & { interest: number; rank: number })[])
        .sort((a, b) => b.interest - a.interest || a.rank - b.rank)
        .map(({ id, kind, text_bn, text_en }) => ({ id, kind, text_bn, text_en })),
    )
    .catch(() => []);
}
