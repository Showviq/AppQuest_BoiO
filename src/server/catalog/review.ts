// The people who keep the catalog right (docs/catalog/overview.md "Who may correct what", catalog/sql/005_review.sql):
// the librarians' review queue, readers' reports, author/publisher claims and owner edits.
// Every approval is stored durably (catalog.decision or catalog.override) and `desk intake`
// carries it into the catalog's core (docs/catalog/overview.md "Decisions").
import "server-only";
import type { PoolClient } from "pg";
import {
  CLAIM_RELATIONS,
  type Bi,
  type Choice,
  type DecideBody,
  type EntityKind,
  FIX_FIELDS,
  type NoteKind,
  OWNER_ADD_WORK,
  READER_ADD_WORK,
  type BookRequest,
  OWNER_FIELDS,
  OWNER_REASONS,
  OWNER_REMOVE_WORK,
  type OwnerField,
  type PageClaim,
  type QueueItem,
  type QueueStatus,
  type Ref,
  REMOVE_COVER,
  REPORT_REASONS,
  SERIES_REASONS,
  STAFF_NOTE,
  isContact,
  type WorkEditable,
} from "@/lib/catalog-review";
import { SERIES_KINDS, type SeriesKind } from "@/lib/catalog-series";
import { coverSrc } from "@/lib/cover-src";
import { catalogEdited, catalogPool as pool, searchSeries } from "@/server/catalog/db";
import { SeriesFixError, applySeriesFix, seriesKeys, seriesPos, undoSeriesFixes } from "@/server/catalog/series-fix";
import { displayNames } from "@/server/store/users";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === "string" && UUID.test(s);
const QID = /^Q\d{1,12}$/;

export class ReviewError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

// ───────────────────────── statuses ─────────────────────────

const STATUS: Record<QueueStatus, { review: string[]; claim: string[]; check: string[] }> = {
  open: { review: ["open"], claim: ["open"], check: ["pending"] },
  skipped: { review: ["skipped"], claim: ["skipped"], check: ["skipped"] },
  decided: { review: ["accepted", "rejected"], claim: ["approved", "rejected", "revoked"], check: ["ok"] },
};

const INDEX_SQL = `
  SELECT 'suggestion:' || id AS ref, CASE WHEN reason = '${REMOVE_COVER}' THEN 'cover_removal' WHEN is_staff THEN 'staff_note' ELSE 'user_report' END AS kind, created_at,
         CASE WHEN reason = '${REMOVE_COVER}' THEN -2 WHEN is_staff THEN -1 ELSE 0 END AS pri, id FROM catalog.suggestion WHERE status = ANY($1)
  UNION ALL SELECT 'claim:' || id, 'claim', created_at, 1, id FROM catalog.claim WHERE status = ANY($2)
  UNION ALL SELECT 'override:' || id, 'owner_edit', created_at, 2, id FROM catalog.override WHERE check_status = ANY($3)
  UNION ALL SELECT 'review:' || id, kind, created_at, 3, id FROM catalog.review_queue WHERE status = ANY($1)`;

export async function queueCounts(status: QueueStatus): Promise<{ kind: string; n: number }[]> {
  const s = STATUS[status];
  const { rows } = await pool.query<{ kind: string; n: number }>(
    `SELECT kind, count(*)::int AS n, min(pri) AS pri FROM (${INDEX_SQL}) x GROUP BY kind ORDER BY min(pri), kind`,
    [s.review, s.claim, s.check],
  );
  return rows.map(({ kind, n }) => ({ kind, n }));
}

export async function queuePage(p: { status: QueueStatus; kind?: string; offset: number; limit: number }) {
  const s = STATUS[p.status];
  const { rows } = await pool.query<{ ref: string; kind: string }>(
    `SELECT ref, kind FROM (${INDEX_SQL}) x WHERE ($4::text IS NULL OR kind = $4)
     ORDER BY pri, ${p.status === "open" ? "created_at, id" : "created_at DESC, id DESC"} LIMIT $5 OFFSET $6`,
    [s.review, s.claim, s.check, p.kind ?? null, p.limit + 1, p.offset],
  );
  const page = rows.slice(0, p.limit);
  const items = await loadItems(page.map((r) => r.ref));
  return { items, hasMore: rows.length > p.limit };
}

// ───────────────────────── readable entities ─────────────────────────

const enc = encodeURIComponent;
const hrefOf = (type: EntityKind, key: string) => `/${type === "work" ? "book" : type === "person" ? "author" : "publisher"}/${enc(key)}`;

/** ids → current ids (merged ones followed through catalog.redirect). */
async function follow(ids: string[]): Promise<Map<string, string>> {
  const ok = [...new Set(ids.filter(isUuid))];
  if (!ok.length) return new Map();
  const { rows } = await pool.query<{ a: string; b: string }>(
    `SELECT x::text AS a, coalesce(r.new_id, x)::text AS b FROM unnest($1::uuid[]) x LEFT JOIN catalog.redirect r ON r.old_id = x`,
    [ok],
  );
  return new Map(rows.map((r) => [r.a, r.b]));
}

async function workRefs(ids: string[]): Promise<Map<string, Ref>> {
  const f = await follow(ids);
  const { rows } = await pool.query(
    `SELECT w.id::text, w.title, w.title_rom, w.visibility, b.authors, b.year, b.edition_count,
            (SELECT slug FROM catalog.slug s WHERE s.entity_type = 'work' AND s.entity_id = w.id AND s.is_primary) AS slug
     FROM catalog.work w LEFT JOIN serving.book_search b ON b.work_id = w.id WHERE w.id = ANY($1::uuid[])`,
    [[...new Set(f.values())]],
  );
  const by = new Map<string, Ref>();
  for (const r of rows)
    by.set(r.id, {
      type: "work",
      id: r.id,
      label: r.title,
      alt: r.title_rom,
      sub: [r.authors, r.year, r.edition_count ? `${r.edition_count} ed.` : null, r.visibility !== "listed" ? r.visibility : null]
        .filter(Boolean)
        .join(" · "),
      href: hrefOf("work", r.slug ?? r.id),
    });
  return new Map([...f].flatMap(([a, b]) => (by.get(b) ? [[a, by.get(b)!]] : [])));
}

async function personRefs(ids: string[]): Promise<Map<string, Ref>> {
  const f = await follow(ids);
  const { rows } = await pool.query(
    `SELECT p.id::text, p.name_bn, p.name_rom, p.born, p.died,
            (SELECT slug FROM catalog.slug s WHERE s.entity_type = 'person' AND s.entity_id = p.id AND s.is_primary) AS slug,
            (SELECT string_agg(t, ' · ') FROM (
               SELECT w.title AS t FROM catalog.contribution c JOIN catalog.edition e ON e.id = c.edition_id
               JOIN catalog.work w ON w.id = e.work_id WHERE c.person_id = p.id
               GROUP BY w.id, w.title ORDER BY count(*) DESC, w.title LIMIT 3) s) AS top,
            (SELECT count(DISTINCT e.work_id) FROM catalog.contribution c JOIN catalog.edition e ON e.id = c.edition_id
             WHERE c.person_id = p.id)::int AS works
     FROM catalog.person p WHERE p.id = ANY($1::uuid[])`,
    [[...new Set(f.values())]],
  );
  const by = new Map<string, Ref>();
  for (const r of rows)
    by.set(r.id, {
      type: "person",
      id: r.id,
      label: r.name_bn ?? r.name_rom ?? "?",
      alt: r.name_bn ? r.name_rom : null,
      sub: [`${r.works} books`, r.born || r.died ? `${r.born ?? "?"}–${r.died ?? ""}` : null, r.top].filter(Boolean).join(" · "),
      href: hrefOf("person", r.slug ?? r.id),
    });
  return new Map([...f].flatMap(([a, b]) => (by.get(b) ? [[a, by.get(b)!]] : [])));
}

async function publisherRefs(ids: string[]): Promise<Map<string, Ref>> {
  const f = await follow(ids);
  const { rows } = await pool.query(
    `SELECT p.id::text, p.name_bn, p.name_en,
            (SELECT slug FROM catalog.slug s WHERE s.entity_type = 'publisher' AND s.entity_id = p.id AND s.is_primary) AS slug,
            (SELECT count(*) FROM catalog.edition e WHERE e.publisher_id = p.id)::int AS eds,
            (SELECT string_agg(t, ' · ') FROM (SELECT DISTINCT w.title AS t FROM catalog.edition e JOIN catalog.work w ON w.id = e.work_id
              WHERE e.publisher_id = p.id LIMIT 3) s) AS top
     FROM catalog.publisher p WHERE p.id = ANY($1::uuid[])`,
    [[...new Set(f.values())]],
  );
  const by = new Map<string, Ref>();
  for (const r of rows)
    by.set(r.id, {
      type: "publisher",
      id: r.id,
      label: r.name_bn ?? r.name_en ?? "?",
      alt: r.name_bn ? r.name_en : null,
      sub: [`${r.eds} editions`, r.top].filter(Boolean).join(" · "),
      href: hrefOf("publisher", r.slug ?? r.id),
    });
  return new Map([...f].flatMap(([a, b]) => (by.get(b) ? [[a, by.get(b)!]] : [])));
}

async function seriesRefs(ids: string[]): Promise<Map<string, Ref>> {
  const ok = [...new Set(ids.filter(isUuid))];
  if (!ok.length) return new Map();
  const { rows } = await pool.query(
    `SELECT s.id::text, s.title, s.title_rom,
            (SELECT slug FROM catalog.slug x WHERE x.entity_type = 'series' AND x.entity_id = s.id AND x.is_primary) AS slug,
            (SELECT count(*) FROM catalog.series_entry e WHERE e.series_id = s.id)::int AS n
     FROM catalog.series s WHERE s.id = ANY($1::uuid[])`,
    [ok],
  );
  return new Map(
    rows.map((r) => [
      r.id,
      { type: "series", id: r.id, label: r.title, alt: r.title_rom, sub: `${r.n} entries`, href: `/series/${enc(r.slug ?? r.id)}` } satisfies Ref,
    ]),
  );
}

const refsOf = (type: NoteKind) => (type === "work" ? workRefs : type === "person" ? personRefs : type === "series" ? seriesRefs : publisherRefs);

/** Readable links for (type, id) pairs of any kind (curation log, staff notes). Key: "type:id". */
export async function entityRefs(pairs: { type: string | null; id: string | null }[]): Promise<Map<string, Ref>> {
  const out = new Map<string, Ref>();
  const by = new Map<string, string[]>();
  for (const p of pairs) if (p.type && isUuid(p.id)) by.set(p.type, [...(by.get(p.type) ?? []), p.id]);
  await Promise.all(
    [...by].map(async ([type, ids]) => {
      if (type === "edition") {
        for (const e of await editionRefs(ids)) out.set(`edition:${e.id}`, e);
      } else if (["work", "person", "publisher", "series"].includes(type)) {
        for (const [id, r] of await refsOf(type as NoteKind)(ids)) out.set(`${type}:${id}`, r);
      }
    }),
  );
  return out;
}

/** Editions by id or by ISBN (owned or claimed), with work, publisher and credits. */
async function editionRefs(ids: string[], isbns: string[] = []): Promise<(Ref & { work_id: string; isbn: string | null })[]> {
  const { rows } = await pool.query(
    `SELECT e.id::text, e.title, e.isbn13, e.pub_year, e.lang, e.work_id::text, w.title AS wtitle,
            coalesce(pb.name_bn, pb.name_en) AS pub,
            (SELECT slug FROM catalog.slug s WHERE s.entity_type = 'work' AND s.entity_id = e.work_id AND s.is_primary) AS slug,
            (SELECT string_agg(coalesce(p.name_bn, p.name_rom), ', ' ORDER BY c.position) FROM catalog.contribution c
               JOIN catalog.person p ON p.id = c.person_id WHERE c.edition_id = e.id AND c.role = 'author') AS authors,
            (SELECT string_agg(coalesce(p.name_bn, p.name_rom), ', ' ORDER BY c.position) FROM catalog.contribution c
               JOIN catalog.person p ON p.id = c.person_id WHERE c.edition_id = e.id AND c.role = 'translator') AS translators,
            (SELECT string_agg(i.value, ', ') FROM catalog.identifier i
               WHERE i.entity_type = 'edition' AND i.entity_id = e.id AND i.scheme = 'isbn_claimed') AS claimed
     FROM catalog.edition e JOIN catalog.work w ON w.id = e.work_id LEFT JOIN catalog.publisher pb ON pb.id = e.publisher_id
     WHERE e.id = ANY($1::uuid[]) OR e.isbn13 = ANY($2::text[])
        OR e.id IN (SELECT entity_id FROM catalog.identifier WHERE entity_type = 'edition' AND scheme = 'isbn_claimed' AND value = ANY($2::text[]))
     LIMIT 12`,
    [ids.filter(isUuid), isbns],
  );
  return rows.map((r) => ({
    type: "edition" as const,
    id: r.id,
    work_id: r.work_id,
    isbn: r.isbn13,
    label: r.title,
    sub: [
      r.authors,
      r.translators ? `tr. ${r.translators}` : null,
      r.pub,
      r.pub_year,
      r.lang,
      r.isbn13 ? `ISBN ${r.isbn13}` : r.claimed ? `ISBN? ${r.claimed}` : null,
      r.wtitle !== r.title ? `in “${r.wtitle}”` : null,
    ]
      .filter(Boolean)
      .join(" · "),
    href: `${hrefOf("work", r.slug ?? r.work_id)}?edition=${r.id}`,
  }));
}

/** key_map natural keys (person_link n:<name> …) → current ids. */
async function keyIds(type: "person" | "publisher", keys: string[]): Promise<Map<string, string>> {
  if (!keys.length) return new Map();
  const { rows } = await pool.query<{ k: string; id: string }>(
    `SELECT k.natural_key AS k, coalesce(r.new_id, k.id)::text AS id FROM catalog.key_map k
     LEFT JOIN catalog.redirect r ON r.old_id = k.id WHERE k.entity_type = $1 AND k.natural_key = ANY($2)`,
    [type, keys],
  );
  return new Map(rows.map((r) => [r.k, r.id]));
}

/** Pair kinds (dedupe key "<kind>:<node>|<node>", payload a / b / evidence) → entity type. */
const PAIR_KINDS: Record<string, "person" | "publisher"> = {
  person_link: "person",
  person_dup: "person",
  publisher_link: "publisher",
  publisher_dup: "publisher",
};

/** Two natural keys from "kind:a|b". */
const pairKeys = (dedupe: string) => {
  const rest = dedupe.slice(dedupe.indexOf(":") + 1);
  const i = rest.indexOf("|");
  return i < 0 ? [rest] : [rest.slice(0, i), rest.slice(i + 1)];
};

// ───────────────────────── queue items ─────────────────────────

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const base = (ref: string, kind: string, r: Row, note: string | null): QueueItem => ({
  ref,
  kind,
  status: r.status,
  created_at: new Date(r.created_at).toISOString(),
  decided_by: r.decided_by ?? null,
  decided_at: r.decided_at ? new Date(r.decided_at).toISOString() : null,
  note,
  facts: [],
  refs: [],
  approve: ["Approve", "অনুমোদন"],
  reject: ["Reject", "বাতিল"],
});

/** "Name (1234abcd)" for a user id; demo and missing ids as they are. */
async function userNames(ids: (string | null)[]): Promise<(id: string | null) => string> {
  const names = await displayNames(ids);
  return (id) => {
    if (!id) return "—";
    if (id.startsWith("demo:")) return id;
    const name = names.get(id);
    return name ? `${name} (${id.slice(0, 8)})` : id.slice(0, 8);
  };
}

async function loadItems(refs: string[]): Promise<QueueItem[]> {
  const ids = (src: string) => refs.filter((r) => r.startsWith(src + ":")).map((r) => Number(r.split(":")[1]));
  const [rq, sg, cl, ov] = await Promise.all([
    pool.query(`SELECT * FROM catalog.review_queue WHERE id = ANY($1)`, [ids("review")]),
    pool.query(`SELECT * FROM catalog.suggestion WHERE id = ANY($1)`, [ids("suggestion")]),
    pool.query(`SELECT * FROM catalog.claim WHERE id = ANY($1)`, [ids("claim")]),
    pool.query(`SELECT *, check_status AS status, checked_by AS decided_by, checked_at AS decided_at FROM catalog.override WHERE id = ANY($1)`, [ids("override")]),
  ]);
  const out = new Map<string, QueueItem>();
  await Promise.all([
    ...rq.rows.map(async (r) => out.set(`review:${r.id}`, await reviewItem(r))),
    ...sg.rows.map(async (r) => out.set(`suggestion:${r.id}`, await suggestionItem(r))),
    ...cl.rows.map(async (r) => out.set(`claim:${r.id}`, await claimItem(r))),
    ...ov.rows.map(async (r) => out.set(`override:${r.id}`, await overrideItem(r))),
  ]);
  return refs.map((r) => out.get(r)).filter((x): x is QueueItem => !!x);
}

const show = (v: unknown) => (v == null ? "—" : typeof v === "string" ? v : JSON.stringify(v));

async function reviewItem(r: Row): Promise<QueueItem> {
  const it = base(`review:${r.id}`, r.kind, r, r.note);
  const p = r.payload ?? {};
  it.rule = p.rule ?? null;
  switch (r.kind) {
    case "person_link":
    case "publisher_link":
    case "person_dup":
    case "publisher_dup": {
      const type = PAIR_KINDS[r.kind];
      const keys = pairKeys(r.dedupe_key);
      const km = await keyIds(type, keys);
      const refs = await refsOf(type)([...km.values()]);
      const items = keys.map((k, i): Ref => {
        const id = km.get(k);
        return (id && refs.get(id)) || { type, id: k, label: [p.a, p.b][i] ?? k, sub: "not in the current build" };
      });
      it.refs.push({ k: ["Same?", "একই?"], items });
      if (p.evidence != null) it.facts.push({ k: ["Evidence", "প্রমাণ"], v: String(p.evidence) });
      if (Array.isArray(p.titles) && p.titles.length) it.facts.push({ k: ["Titles", "বই"], v: p.titles.join(" · ") });
      if (Array.isArray(p.shared_titles) && p.shared_titles.length) it.facts.push({ k: ["Shared titles", "একই বই"], v: p.shared_titles.join(" · ") });
      const counts = [p.a_titles ?? p.a_books, p.b_titles ?? p.b_books];
      if (counts.every((x) => typeof x === "number")) it.facts.push({ k: ["Books each", "প্রত্যেকের বই"], v: counts.join(" / ") });
      if (items[0]?.id && items[0].id === items[1]?.id) it.facts.push({ k: ["Now", "এখন"], v: "already one entity" });
      it.approve = type === "person" ? ["Same person", "একই ব্যক্তি"] : ["Same publisher", "একই প্রকাশক"];
      it.reject = type === "person" ? ["Different people", "ভিন্ন ব্যক্তি"] : ["Different publishers", "ভিন্ন প্রকাশক"];
      break;
    }
    case "person_split": {
      // Evidence that one person row is several people. Recorded only: the curator splits in the build.
      const node = pairKeys(r.dedupe_key)[0];
      const km = await keyIds("person", [node]);
      const refs = await personRefs([...km.values()]);
      const ref = km.get(node) ? refs.get(km.get(node)!) : undefined;
      it.refs.push({ k: ["Person", "ব্যক্তি"], items: [ref ?? { type: "person", id: node, label: p.name ?? node, sub: "not in the current build" }] });
      if (p.reason) it.facts.push({ k: ["Why", "কারণ"], v: String(p.reason) });
      if (p.works != null) it.facts.push({ k: ["Books", "বই"], v: String(p.works) });
      if (Array.isArray(p.groups))
        p.groups.forEach((g: unknown, i: number) =>
          it.facts.push({ k: [`Group ${i + 1}`, `দল ${i + 1}`], v: Array.isArray(g) ? g.join(" · ") : show(g) }),
        );
      if (Array.isArray(p.spellings) && p.spellings.length) it.facts.push({ k: ["Spellings", "বানান"], v: p.spellings.join(" · ") });
      it.approve = ["Needs split", "আলাদা করতে হবে"];
      it.reject = ["Fine", "ঠিক আছে"];
      break;
    }
    case "merge_work": {
      // A translated-title edition whose author is the target work's own author spelled otherwise.
      const eds = await editionRefs([p.edition, p.target_edition].filter(isUuid));
      const from = eds.find((e) => e.id === p.edition);
      const into = eds.find((e) => e.id === p.target_edition);
      const works = await workRefs([from?.work_id, into?.work_id].filter(isUuid));
      const pair = (e: (typeof eds)[number] | undefined) => (e ? [e, ...(works.get(e.work_id) ? [works.get(e.work_id)!] : [])] : []);
      it.refs.push({ k: ["Edition · its book", "সংস্করণ · এর বই"], items: from ? pair(from) : [{ type: "edition", id: String(p.edition), label: p.title ?? "?", sub: "not in the current build" }] });
      it.refs.push({ k: ["Same book as", "একই বই"], items: into ? pair(into) : [{ type: "edition", id: String(p.target_edition), label: p.work_title ?? "?", sub: "not in the current build" }] });
      if (from && into && from.work_id === into.work_id) it.facts.push({ k: ["Now", "এখন"], v: "already one work" });
      it.approve = ["Same book", "একই বই"];
      it.reject = ["Different books", "ভিন্ন বই"];
      break;
    }
    case "isbn_conflict": {
      const eds = p.isbn ? await editionRefs([], [p.isbn]) : [];
      it.facts.push({ k: ["ISBN", "আইএসবিএন"], v: p.isbn ?? "?" });
      for (const [k, label] of [["kept", ["Kept", "রাখা হয়েছে"]], ["split", ["Split off", "আলাদা করা"]]] as const)
        for (const [src, title] of Object.entries(p[k] ?? {})) it.facts.push({ k: label as unknown as Bi, v: `${title} (${src})` });
      it.refs.push({ k: ["Editions with this ISBN", "এই আইএসবিএনের সংস্করণ"], items: eds });
      it.approve = ["Keep apart", "আলাদা থাকুক"];
      it.reject = ["Same book", "একই বই"];
      break;
    }
    case "translator_author": {
      const [ed] = await editionRefs([p.edition]);
      if (ed) {
        it.refs.push({ k: ["Edition", "সংস্করণ"], items: [ed] });
        const w = await workRefs([ed.work_id]);
        if (w.get(ed.work_id)) it.refs.push({ k: ["Its work", "এর বই"], items: [w.get(ed.work_id)!] });
      }
      const { rows } = await pool.query<{ work_id: string }>(
        `SELECT work_id::text FROM serving.book_search WHERE title_key = ANY(ARRAY[catalog.title_key($1), catalog.title_key($2)])
           AND work_id <> coalesce($3::uuid, '00000000-0000-0000-0000-000000000000') ORDER BY edition_count DESC LIMIT 6`,
        [p.work_title ?? p.title ?? "", p.title ?? "", ed?.work_id ?? null],
      );
      const cands = await workRefs(rows.map((x) => x.work_id));
      it.choices = [...cands.values()].map(choiceOf);
      it.pick = "work";
      it.needChoice = true;
      // Who of the credited people is the translator: staff tick them (decision data.person_ids).
      if (ed) {
        const credited = await creditedAuthors(pool, ed.work_id);
        const people = await personRefs(credited);
        it.people = credited.map((id) => people.get(id)).filter((x): x is Ref => !!x).map(choiceOf);
      }
      it.facts.push({ k: ["Title", "শিরোনাম"], v: p.title ?? "" });
      if (p.works) it.facts.push({ k: ["Matching works", "মিলে যাওয়া বই"], v: String(p.works) });
      it.approve = ["Translator · join work", "অনুবাদক · বইয়ে যোগ"];
      it.reject = ["Really the author", "আসলেই লেখক"];
      break;
    }
    case "work_relation": {
      const refs = await workRefs([p.work, ...(p.candidates ?? [])]);
      if (refs.get(p.work)) it.refs.push({ k: ["Adaptation", "রূপান্তর"], items: [refs.get(p.work)!] });
      it.choices = (p.candidates ?? []).map((c: string) => refs.get(c)).filter(Boolean).map(choiceOf);
      it.pick = "work";
      it.needChoice = true;
      it.facts.push({ k: ["Kind", "ধরন"], v: p.kind ?? "" });
      it.approve = ["Adaptation of…", "এর রূপান্তর…"];
      it.reject = ["None of these", "কোনোটিই নয়"];
      break;
    }
    case "wikidata_match": {
      const refs = await workRefs([p.work]);
      if (refs.get(p.work)) it.refs.push({ k: ["Book", "বই"], items: [refs.get(p.work)!] });
      it.choices = (p.qids ?? []).map((q: string) => ({ id: q, label: q, href: `https://www.wikidata.org/wiki/${q}` }));
      it.needChoice = true;
      it.approve = ["This item", "এই আইটেম"];
      it.reject = ["None", "কোনোটিই নয়"];
      break;
    }
    case "spelling": {
      // A spelling the AI passes left unsure (docs/catalog/names.md "Spellings left for review"): pick one candidate.
      const type = p.type === "work" ? "work" : "person";
      const id = (await follow([p.id])).get(p.id) ?? p.id;
      const refs = await (type === "work" ? workRefs : personRefs)([id]);
      it.refs.push({ k: type === "work" ? ["Book", "বই"] : ["Person", "ব্যক্তি"], items: [refs.get(id) ?? { type, id, label: p.label ?? id, sub: "not in the current build" }] });
      it.facts.push({ k: ["Missing", "নেই"], v: SPELLING_FIELD[p.field as string]?.[0] ?? String(p.field) });
      it.choices = ((p.choices ?? []) as string[]).map((s) => ({ id: s, label: s }));
      it.needChoice = true;
      it.approve = ["Use this", "এটি নিন"];
      it.reject = ["None is right", "কোনোটিই ঠিক নয়"];
      break;
    }
    case "person_wikidata": {
      const node = pairKeys(r.dedupe_key)[0];
      const km = await keyIds("person", [node]);
      const refs = await personRefs([...km.values()]);
      const ref = km.get(node) ? refs.get(km.get(node)!) : undefined;
      it.refs.push({ k: ["Person", "ব্যক্তি"], items: [ref ?? { type: "person", id: node, label: p.name ?? node, sub: "not in the current build" }] });
      const qids: string[] = p.qids ?? [p.qid, p.other_qid].filter(Boolean);
      it.choices = qids.map((q) => ({ id: q, label: q, href: `https://www.wikidata.org/wiki/${q}` }));
      it.needChoice = true;
      it.approve = ["This item", "এই আইটেম"];
      it.reject = ["None", "কোনোটিই নয়"];
      break;
    }
    default:
      for (const [k, v] of Object.entries(p)) if (k !== "rule") it.facts.push({ k: [k, k], v: show(v) });
  }
  return it;
}

const choiceOf = (r: Ref): Choice => ({ id: r.id, label: r.label, sub: r.sub, href: r.href });

/** People credited as author on any edition of a work. */
async function creditedAuthors(c: PoolClient | typeof pool, workId: string | null): Promise<string[]> {
  if (!workId) return [];
  const { rows } = await c.query<{ id: string }>(
    `SELECT DISTINCT c.person_id::text AS id FROM catalog.edition e JOIN catalog.contribution c ON c.edition_id = e.id
     WHERE e.work_id = $1 AND c.role = 'author'`,
    [workId],
  );
  return rows.map((x) => x.id);
}

/** A rights holder's request: who asks, whether they own a page of this book, and the cover they named. */
async function coverRemovalItem(r: Row): Promise<QueueItem> {
  const it = base(`suggestion:${r.id}`, "cover_removal", r, r.decision_note);
  const d = (r.data ?? {}) as { cover?: string; name?: string; contact?: string };
  const refs = await workRefs([r.entity_id]);
  const work = refs.get(r.entity_id);
  if (work) it.refs.push({ k: ["Book", "বই"], items: [work] });
  it.facts.push({ k: ["From", "পাঠিয়েছেন"], v: d.name ?? "" }, { k: ["Contact", "যোগাযোগ"], v: d.contact ?? "" });
  if (r.note) it.facts.push({ k: ["Note", "নোট"], v: r.note });
  const covers = await shownCovers(pool, work?.id ?? r.entity_id);
  const pubs = [...new Set(covers.filter((c) => c.cover === d.cover && c.publisher).map((c) => c.publisher!))];
  if (pubs.length) it.facts.push({ k: ["Cover's publisher", "প্রচ্ছদের প্রকাশক"], v: pubs.join(", ") });
  // An author's page is named as such: the cover is usually the publisher's.
  const own = r.reporter_id ? await ownerOf(pool, r.reporter_id, work?.id ?? r.entity_id) : null;
  const page = own ? (await refsOf(own.entity_type as EntityKind)([own.entity_id])).get(own.entity_id) : undefined;
  it.facts.push({
    k: ["Verified", "যাচাই"],
    v: own
      ? `Yes: owns the ${own.entity_type === "publisher" ? "publisher" : "author"} page ${page?.label ?? ""}`.trim()
      : "No: confirm through the contact on the publisher's own site or in the book, not only the one above",
  });
  const urls = [...new Set(covers.map((c) => c.cover))].sort((a, b) => Number(b === d.cover) - Number(a === d.cover));
  it.choices = urls.map((u) => ({
    id: u,
    label: u === d.cover ? "The cover they named" : "Another cover",
    sub: [...new Set(covers.filter((c) => c.cover === u).map((c) => [c.publisher, c.source].filter(Boolean).join(" · ")))].join(", "),
    href: coverSrc(u),
  }));
  it.needChoice = urls.length !== 1;
  it.approve = ["Remove this cover", "এই প্রচ্ছদ সরান"];
  it.reject = ["Keep it", "রেখে দিন"];
  return it;
}

async function suggestionItem(r: Row): Promise<QueueItem> {
  if (r.reason === REMOVE_COVER) return coverRemovalItem(r);
  const it = base(`suggestion:${r.id}`, r.is_staff ? "staff_note" : "user_report", r, r.decision_note);
  const type = r.entity_type as NoteKind;
  const refs = await refsOf(type)([r.entity_id, r.target_id].filter(Boolean));
  const staffNote = r.reason === STAFF_NOTE;
  const reason = (type === "series" ? SERIES_REASONS : REPORT_REASONS).find((x) => x.id === r.reason);
  if (!staffNote) it.facts.push({ k: ["Reason", "কারণ"], v: reason ? reason.label[0] : r.reason });
  if (r.note) it.facts.push({ k: ["Note", "নোট"], v: r.note });
  const userName = await userNames([r.reporter_id]);
  it.facts.push({ k: ["From", "পাঠিয়েছেন"], v: r.reporter_id ? userName(r.reporter_id) : "signed out" });
  if (r.pattern) it.facts.push({ k: ["Pattern", "প্যাটার্ন"], v: r.pattern });
  if (refs.get(r.entity_id)) it.refs.push({ k: ["Page", "পাতা"], items: [refs.get(r.entity_id)!] });
  if (r.target_id && refs.get(r.target_id))
    it.refs.push({ k: staffNote ? ["About", "সম্পর্কিত"] : ["Duplicate of", "যার নকল"], items: [refs.get(r.target_id)!] });
  if (type === "series") {
    const data = (r.data ?? {}) as { pos?: number; value?: string };
    if (data.pos != null) it.facts.push({ k: ["Number", "ক্রম"], v: String(data.pos) });
    if (data.value) it.facts.push({ k: ["Change to", "নতুন মান"], v: data.value });
    const fixable = !staffNote && r.reason !== "other";
    it.approve = fixable ? ["Apply", "প্রয়োগ করুন"] : ["Resolved", "মীমাংসিত"];
    it.reject = ["Won't fix", "বদল হবে না"];
    if (r.reason === "duplicate") {
      it.pick = "series";
      it.choices = refs.get(r.target_id) ? [choiceOf(refs.get(r.target_id)!)] : [];
      it.approve = ["Merge", "একত্র করুন"];
    } else if (["missing_book", "not_in_series", "wrong_number"].includes(r.reason)) {
      const book = r.target_id ? (await workRefs([r.target_id])).get(r.target_id) : undefined;
      if (r.reason === "missing_book") {
        it.pick = "work";
        it.choices = book ? [choiceOf(book)] : [];
        it.needChoice = true;
      } else if (book) it.refs.push({ k: ["Book", "বই"], items: [book] });
    }
    return it;
  }
  it.fix = { type, fields: FIX_FIELDS[type] };
  if (staffNote) {
    it.approve = ["Resolved", "মীমাংসিত"];
    it.reject = ["Won't fix", "বদল হবে না"];
  }
  if (r.reason === "duplicate") {
    it.pick = type;
    it.choices = r.target_id && refs.get(r.target_id) ? [choiceOf(refs.get(r.target_id)!)] : [];
    it.approve = ["Merge", "একত্র করুন"];
  } else if (r.reason === "wrong_author" && type === "work") {
    const { rows } = await pool.query<{ id: string }>(
      `SELECT DISTINCT c.person_id::text AS id FROM catalog.edition e JOIN catalog.contribution c ON c.edition_id = e.id
       WHERE e.work_id = $1 AND c.role = 'author' LIMIT 8`,
      [refs.get(r.entity_id)?.id ?? r.entity_id],
    );
    const people = await personRefs(rows.map((x) => x.id));
    it.choices = [...people.values()].map(choiceOf);
    it.approve = ["Remove credit / fix", "ক্রেডিট সরান / ঠিক করুন"];
  } else if (r.reason === "wrong_cover" && type === "work") {
    // The work's stored covers (catalog.cover): staff pick the wrong one; the one the reader named (or the only
    // one) is picked already and comes first.
    const named = (r.data as { url?: string } | null)?.url;
    const urls = await workCovers(pool, refs.get(r.entity_id)?.id ?? r.entity_id);
    it.choices = urls
      .map((u, i) => ({ id: u, label: u === named ? "The cover they named" : `Cover ${i + 1}`, sub: u, href: u }))
      .sort((a, b) => Number(b.id === named) - Number(a.id === named));
    if (named && urls.includes(named)) it.preset = named;
    it.needChoice = urls.length > 1;
    it.approve = ["Remove this cover", "এই প্রচ্ছদ সরান"];
  } else if (r.reason === "not_a_book" || r.reason === OWNER_REMOVE_WORK) {
    it.approve = ["Hide", "লুকান"];
  } else if (r.reason === OWNER_ADD_WORK || r.reason === READER_ADD_WORK) {
    // Nothing to fix on a page: the book has none yet.
    it.fix = undefined;
    const d = (r.data ?? null) as BookRequest | null;
    if (d?.title) {
      it.facts = [
        { k: ["Title", "শিরোনাম"], v: d.title },
        { k: ["Author", "লেখক"], v: d.author },
        { k: ["Publisher", "প্রকাশক"], v: d.publisher },
        ...(d.isbn ? [{ k: ["ISBN", "আইএসবিএন"] as [string, string], v: d.isbn }] : d.noIsbn ? [{ k: ["ISBN", "আইএসবিএন"] as [string, string], v: "None, says the sender" }] : []),
        ...(d.info ? [{ k: ["More", "আরও"] as [string, string], v: d.info }] : []),
        // Its own fields say it all: the note repeats them for the curator.
        ...it.facts.filter((f) => f.k[0] !== "Note"),
      ];
      if (d.cover) it.image = `/api/catalog/book-request/cover/${d.cover}`;
    }
    it.approve = ["Added", "যোগ হয়েছে"];
    it.reject = ["Not added", "যোগ হবে না"];
  }
  return it;
}

const isDead = async (id: string) =>
  !!(await pool.query(`SELECT 1 FROM catalog.person p WHERE p.id = $1 AND (p.died IS NOT NULL OR coalesce(p.profile ? 'died', false))`, [id])).rowCount;

async function claimItem(r: Row): Promise<QueueItem> {
  const it = base(`claim:${r.id}`, "claim", r, r.note);
  const refs = await refsOf(r.entity_type)([r.entity_id]);
  if (refs.get(r.entity_id)) it.refs.push({ k: ["Page", "পাতা"], items: [refs.get(r.entity_id)!] });
  const { rows } = await pool.query<{ user_id: string }>(
    `SELECT user_id FROM catalog.owner WHERE entity_type = $1 AND entity_id = $2`,
    [r.entity_type, r.entity_id],
  );
  const userName = await userNames([r.user_id, ...rows.map((o) => o.user_id)]);
  it.facts.push({ k: ["User", "ব্যবহারকারী"], v: userName(r.user_id) });
  it.facts.push({ k: ["Evidence", "প্রমাণ"], v: r.evidence });
  if (r.link) it.facts.push({ k: ["Link", "লিংক"], v: r.link });
  if (rows.length) it.facts.push({ k: ["Current owners", "বর্তমান মালিক"], v: rows.map((o) => userName(o.user_id)).join(", ") });
  it.approve = ["Verify owner", "মালিক যাচাই"];
  if (r.entity_type === "person" && (await isDead(r.entity_id))) {
    it.warn = ["This author has died. Verify only their family or estate.", "এই লেখক প্রয়াত। শুধু পরিবার বা উত্তরাধিকারীকে যাচাই করুন।"];
    it.approve = ["Verify family or estate", "পরিবার বা উত্তরাধিকারী যাচাই"];
  }
  return it;
}

async function overrideItem(r: Row): Promise<QueueItem> {
  const it = base(`override:${r.id}`, "owner_edit", r, r.note);
  const refs = await refsOf(r.entity_type)([r.entity_id]);
  if (refs.get(r.entity_id)) it.refs.push({ k: ["Book", "বই"], items: [refs.get(r.entity_id)!] });
  const userName = await userNames([r.editor]);
  it.facts.push({ k: ["By", "করেছেন"], v: `${userName(r.editor)} · ${r.source ?? ""}` });
  it.facts.push({ k: ["Field", "ঘর"], v: r.field });
  const val = (v: unknown) => (r.field === "description" && v && typeof v === "object" ? show((v as { text?: string }).text) : show(v));
  it.facts.push({ k: ["Was", "আগে"], v: val(r.old_value) });
  it.facts.push({ k: ["Now", "এখন"], v: val(r.value) });
  it.approve = ["Looks right", "ঠিক আছে"];
  it.reject = ["Revert", "ফিরিয়ে নিন"];
  return it;
}

// ───────────────────────── field overrides (applied now, kept by `desk intake`) ─────────────────────────

const TABLE: Record<string, string> = { work: "catalog.work", edition: "catalog.edition", person: "catalog.person", publisher: "catalog.publisher" };
const COLUMNS: Record<string, Set<string>> = {
  work: new Set(["title", "title_rom", "subtitle", "first_year", "series", "series_pos", "visibility", "description", "contents"]),
  // bio_bn / bio_en: a person's own bio (owner) or a librarian's; it replaces the Boi-O summary
  // (docs/catalog/abouts.md "Author profiles and AI summaries"). No form sets them yet.
  person: new Set(["name_bn", "name_rom", "born", "died", "wikidata_qid", "bio_bn", "bio_en"]),
  publisher: new Set(["name_bn", "name_en"]),
};
const INTS = new Set(["first_year", "born", "died"]);
/** Fields a 'spelling' review item fills (build: spelling_review.py). */
const SPELLING_FIELD: Record<string, Bi> = {
  name_bn: ["Bangla name", "বাংলা নাম"],
  name_rom: ["English spelling", "ইংরেজি বানান"],
  title_rom: ["English title", "ইংরেজি নাম"],
};

/** A form value → the stored JSON value, validated per field. */
function coerce(field: string, raw: unknown): unknown {
  if (field === "contents") {
    const list = (Array.isArray(raw) ? raw : String(raw ?? "").split("\n")).map((s) => String(s).trim()).filter(Boolean);
    if (list.length > 300) throw new ReviewError("too many lines");
    return list.map((s) => s.slice(0, 300));
  }
  const s = String(raw ?? "").trim();
  if (!s) return null;
  if (INTS.has(field)) {
    const n = Number(s.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))));
    if (!Number.isInteger(n) || n < 0 || n > new Date().getFullYear() + 2) throw new ReviewError(`bad ${field}`);
    return n;
  }
  if (field === "series_pos") {
    const n = Number(s);
    if (!Number.isFinite(n) || n < 0 || n > 10000) throw new ReviewError("bad series number");
    return n;
  }
  if (field === "visibility" && !["listed", "unlisted", "hidden"].includes(s)) throw new ReviewError("bad visibility");
  if (field === "wikidata_qid" && !QID.test(s)) throw new ReviewError("bad Wikidata id");
  return s.slice(0, field === "description" ? 4000 : field === "bio_bn" || field === "bio_en" ? 2000 : 300);
}

async function currentValue(c: PoolClient, et: string, id: string, field: string): Promise<unknown> {
  const sel =
    field === "contents"
      ? "coalesce(extra->'contents', '[]'::jsonb)"
      : field === "description"
        ? "jsonb_build_object('text', description, 'source', description_source, 'url', description_url)"
        : et === "person" && (field === "bio_bn" || field === "bio_en")
          ? `jsonb_build_object('text', ${field}, 'source', bio_source)`
          : `to_jsonb(${field})`;
  const { rows } = await c.query(`SELECT ${sel} AS v FROM ${TABLE[et]} WHERE id = $1`, [id]);
  if (!rows[0]) throw new ReviewError("not found", 404);
  return rows[0].v;
}

async function writeValue(c: PoolClient, et: string, id: string, field: string, v: unknown, source?: string | null) {
  catalogEdited(); // cached page data (db.ts pageCached) re-reads the edit stamp: at once after commit, else within a minute
  if (et === "person" && (field === "bio_bn" || field === "bio_en")) {
    // Same as the pages (catalog/boio_catalog): an owner's text is "author", anyone else's "librarian"; a Boi-O
    // summary left in the other language is dropped. Undo to empty brings the summary back with `desk intake`.
    const other = field === "bio_bn" ? "bio_en" : "bio_bn";
    if (v && typeof v === "object") {
      // an undo restoring the value an edit replaced ({text, source}, see currentValue)
      const o = v as { text?: string | null; source?: string | null };
      await c.query(`UPDATE catalog.person SET ${field} = $1, bio_source = $2 WHERE id = $3`, [o.text ?? null, o.text ? (o.source ?? null) : null, id]);
      return;
    }
    const by = v ? ((source ?? "").startsWith("owner:") ? "author" : "librarian") : null;
    await c.query(
      `UPDATE catalog.person SET ${field} = $1, bio_source = coalesce($2, bio_source),
              ${other} = CASE WHEN $2::text IS NOT NULL AND bio_source = 'boio' THEN NULL ELSE ${other} END WHERE id = $3`,
      [v ?? null, by, id],
    );
  } else if (field === "contents") {
    await c.query(`UPDATE catalog.work SET extra = jsonb_set(coalesce(extra, '{}'), '{contents}', coalesce($1::jsonb, '[]')) WHERE id = $2`, [
      JSON.stringify(v ?? []),
      id,
    ]);
  } else if (field === "description") {
    const d = (v ?? {}) as { text?: string | null; source?: string | null; url?: string | null };
    await c.query(`UPDATE catalog.work SET description = $1, description_source = $2, description_url = $3 WHERE id = $4`, [
      d.text ?? null,
      d.text ? (d.source ?? null) : null,
      d.url ?? null,
      id,
    ]);
  } else {
    await c.query(`UPDATE ${TABLE[et]} SET ${field} = $1 WHERE id = $2`, [v, id]);
  }
}

/**
 * Store a human edit as catalog.override (kept by `desk intake`) and apply it now.
 * description is stored as {text, source}; contents as a list of lines (docs/catalog/overview.md "Decisions").
 */
async function setField(
  c: PoolClient,
  o: { et: EntityKind; id: string; field: string; value: unknown; editor: string; source: string; note?: string | null; check?: boolean },
) {
  if (!COLUMNS[o.et]?.has(o.field)) throw new ReviewError(`field ${o.field} cannot be edited`);
  const old = await currentValue(c, o.et, o.id, o.field);
  if (JSON.stringify(old) === JSON.stringify(o.value)) return null;
  const { rows } = await c.query<{ id: string }>(
    `INSERT INTO catalog.override (entity_type, entity_id, field, value, editor, note, source, old_value, check_status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id::text`,
    [o.et, o.id, o.field, JSON.stringify(o.value), o.editor, o.note ?? null, o.source, JSON.stringify(old), o.check ? "pending" : null],
  );
  await writeValue(c, o.et, o.id, o.field, o.value, o.source);
  return rows[0].id;
}

/** Undo one override: delete it; restore the value it replaced unless a newer edit of that field exists. */
async function revertOverride(c: PoolClient, id: string) {
  const { rows } = await c.query(`DELETE FROM catalog.override WHERE id = $1 RETURNING *`, [id]);
  const o = rows[0];
  if (!o) return;
  const newer = await c.query(
    `SELECT 1 FROM catalog.override WHERE entity_type = $1 AND entity_id = $2 AND field = $3 AND created_at > $4 LIMIT 1`,
    [o.entity_type, o.entity_id, o.field, o.created_at],
  );
  if (!newer.rowCount && COLUMNS[o.entity_type]?.has(o.field)) await writeValue(c, o.entity_type, o.entity_id, o.field, o.old_value);
}

/** The distinct cover URLs stored for a work's editions; with `shown`, only those the app shows as that cover. */
async function workCovers(q: Pick<PoolClient, "query">, wid: string, shown?: string): Promise<string[]> {
  const { rows } = await q.query<{ url: string }>(
    `SELECT DISTINCT cv.url FROM catalog.cover cv JOIN catalog.edition e ON e.id = cv.edition_id WHERE e.work_id = $1
       AND ($2::text IS NULL OR coalesce(cv.file, cv.url) = $2) ORDER BY cv.url`,
    [wid, shown ?? null],
  );
  return rows.map((x) => x.url);
}

/** The work's stored covers as the app names them (our copy's key, else the URL), with the edition's publisher. */
async function shownCovers(q: Pick<PoolClient, "query">, wid: string) {
  const { rows } = await q.query<{ cover: string; edition: string; source: string; publisher: string | null }>(
    `SELECT coalesce(cv.file, cv.url) AS cover, e.id::text AS edition, cv.source, coalesce(pb.name_bn, pb.name_en) AS publisher
     FROM catalog.cover cv JOIN catalog.edition e ON e.id = cv.edition_id LEFT JOIN catalog.publisher pb ON pb.id = e.publisher_id
     WHERE e.work_id = $1 ORDER BY e.id, cv.source`,
    [wid],
  );
  return rows;
}

/** The clean layer lives on the build database only (snapshots don't carry it): on the live site there is none. */
async function hasClean(c: Pick<PoolClient, "query">) {
  const { rows } = await c.query<{ ok: boolean }>("SELECT to_regclass('clean.patch') IS NOT NULL AS ok");
  return rows[0].ok;
}

async function hasCore(c: Pick<PoolClient, "query">) {
  const { rows } = await c.query<{ ok: boolean }>("SELECT to_regclass('core.thing') IS NOT NULL AS ok");
  return rows[0].ok;
}

/**
 * A fix to one work as corrections to its source records (clean.patch, docs/catalog/overview.md): the
 * same queries as catalog/boio_catalog/clean.py credit_targets / cover_targets. Tagged with the ref, so
 * Undo revokes them. Returns how many records carry the credit or cover; 0 → the caller writes the
 * old work-level decision instead. A patch already live is not written twice.
 */
async function patchRecords(
  c: PoolClient,
  targets: { source: string; source_id: string; value: unknown }[],
  p: { op: "set" | "drop"; field: string; reason: string; tag: string; by: string },
): Promise<number> {
  for (const t of targets) {
    await c.query(
      `INSERT INTO clean.patch (source, source_id, op, field, value, reason, tag, decided_by)
       SELECT $1, $2, $3, $4, $5::jsonb, $6, $7, $8
       WHERE NOT EXISTS (SELECT 1 FROM clean.patch WHERE source = $1 AND source_id = $2 AND op = $3 AND field = $4
                         AND value = $5::jsonb AND revoked_at IS NULL)`,
      [t.source, t.source_id, p.op, p.field, JSON.stringify(t.value), p.reason, p.tag, p.by],
    );
  }
  return targets.length;
}

/** 0 where the catalog has a core: its pages read who made a book from core.credit, which takes the decision in (desk.py intake), never a patch. */
async function patchCredit(c: PoolClient, wid: string, pid: string, role: "author", reason: string, tag: string, by: string) {
  if (!(await hasClean(c)) || (await hasCore(c))) return 0;
  const { rows } = await c.query<{ source: string; source_id: string; value: string }>(
    `SELECT DISTINCT cs.source, cs.source_id, cs.name AS value FROM catalog.credit_source cs
     JOIN catalog.edition e ON e.id = cs.edition_id
     JOIN clean.record r ON r.source = cs.source AND r.source_id = cs.source_id
     WHERE e.work_id = $1 AND cs.person_id = $2 AND cs.role = $3`,
    [wid, pid, role],
  );
  return patchRecords(c, rows, { op: "drop", field: "authors", reason, tag, by });
}

async function patchCover(c: PoolClient, wid: string, url: string, reason: string, tag: string, by: string) {
  if (!(await hasClean(c))) return 0;
  const { rows } = await c.query<{ source: string; source_id: string }>(
    `SELECT DISTINCT r.source, r.source_id FROM catalog.edition e
     JOIN catalog.identifier i ON i.entity_type = 'edition' AND i.entity_id = e.id AND i.scheme IN ('nanl', 'rokomari_id', 'ol_edition')
     JOIN clean.record r ON r.source = CASE i.scheme WHEN 'rokomari_id' THEN 'rokomari' ELSE i.scheme END AND r.source_id = i.value
     WHERE e.work_id = $1 AND r.data->>'cover' = $2`,
    [wid, url],
  );
  return patchRecords(c, rows.map((r) => ({ ...r, value: null })), { op: "set", field: "cover", reason, tag, by });
}

async function decision(
  c: PoolClient,
  d: { kind: string; st: string; sid: string | null; ot?: string; oid?: string | null; data?: object; source: string; by: string; note?: string | null },
) {
  await c.query(
    `INSERT INTO catalog.decision (kind, subject_type, subject_id, object_type, object_id, data, source, decided_by, note)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [d.kind, d.st, d.sid, d.ot ?? null, d.oid ?? null, JSON.stringify(d.data ?? {}), d.source, d.by, d.note ?? null],
  );
}

const log = (c: PoolClient, actor: string, action: string, ref: string, detail: object = {}) =>
  c.query(`INSERT INTO catalog.edit_log (actor, action, ref, detail) VALUES ($1, $2, $3, $4)`, [actor, action, ref, JSON.stringify(detail)]);

async function tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const r = await fn(c);
    await c.query("COMMIT");
    return r;
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

const one = async (c: PoolClient, sql: string, id: number) => {
  const { rows } = await c.query(sql + " WHERE id = $1 FOR UPDATE", [id]);
  if (!rows[0]) throw new ReviewError("not found", 404);
  return rows[0];
};

// ───────────────────────── decide ─────────────────────────

/** A librarian's approve / reject / skip / undo on one queue item. */
export async function decide(actor: string, b: DecideBody): Promise<void> {
  const [src, raw] = String(b.ref ?? "").split(":");
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw new ReviewError("bad ref");
  if (!["approve", "reject", "skip", "undo"].includes(b.action)) throw new ReviewError("bad action");
  const note = b.note?.trim().slice(0, 1000) || null;
  const ref = `${src}:${id}`;
  await tx(async (c) => {
    if (src === "review") await decideReview(c, id, actor, b, note, ref);
    else if (src === "suggestion") await decideSuggestion(c, id, actor, b, note, ref);
    else if (src === "claim") await decideClaim(c, id, actor, b, note);
    else if (src === "override") await decideOwnerEdit(c, id, actor, b, note);
    else throw new ReviewError("bad ref");
    await log(c, actor, b.action, ref, { choice: b.choice, field: b.field, value: b.value, note });
  });
  catalogEdited(); // after the commit: a cover taken down or put back shows on the next page read
}

/** Undo a decided item: revoke its decisions, revert its overrides. */
async function undoEffects(c: PoolClient, ref: string, actor: string) {
  await undoSeriesFixes(c, ref);
  await c.query(`UPDATE catalog.decision SET revoked_at = now(), revoked_by = $2 WHERE source = $1 AND revoked_at IS NULL`, [ref, actor]);
  if (await hasClean(c)) await c.query(`UPDATE clean.patch SET revoked_at = now(), revoked_by = $2 WHERE tag = $1 AND revoked_at IS NULL`, [ref, actor]);
  const { rows } = await c.query<{ id: string }>(`SELECT id::text FROM catalog.override WHERE source = $1 ORDER BY created_at DESC`, [ref]);
  for (const o of rows) await revertOverride(c, o.id);
}

const needChoice = (b: DecideBody, ok: (s: string) => boolean = isUuid) => {
  if (!b.choice || !ok(b.choice)) throw new ReviewError("pick one first");
  return b.choice;
};

async function decideReview(c: PoolClient, id: number, by: string, b: DecideBody, note: string | null, ref: string) {
  const r = await one(c, "SELECT * FROM catalog.review_queue", id);
  const set = (status: string) =>
    c.query(
      `UPDATE catalog.review_queue SET status = $2, decided_by = $3, decided_at = CASE WHEN $2 = 'open' THEN NULL ELSE now() END, note = $4 WHERE id = $1`,
      [id, status, status === "open" ? null : by, note ?? r.note],
    );
  if (b.action === "undo") {
    await undoEffects(c, ref, by);
    return set("open");
  }
  if (b.action === "skip") return set("skipped");
  if (r.status === "accepted" || r.status === "rejected") throw new ReviewError("already decided: undo first", 409);
  const p = r.payload ?? {};
  const common = { source: ref, by, note };

  if (Object.hasOwn(PAIR_KINDS, r.kind)) {
    const type = PAIR_KINDS[r.kind];
    const [ak, bk] = pairKeys(r.dedupe_key);
    const km = await keyIds(type, [ak, bk]);
    const kind = (b.action === "approve" ? "same_" : "not_same_") + type;
    await decision(c, { ...common, kind, st: type, sid: km.get(ak) ?? null, ot: type, oid: km.get(bk) ?? null, data: { a_key: ak, b_key: bk } });
  } else if (r.kind === "person_split") {
    // No catalog effect: the verdict is the item's status (accepted = needs split, rejected = fine).
  } else if (r.kind === "merge_work") {
    // Approve: the edition's work joins the target edition's work. Reject: never the same work.
    const { rows } = await c.query<{ id: string; work_id: string }>(
      `SELECT id::text, work_id::text FROM catalog.edition WHERE id = ANY($1::uuid[])`,
      [[p.edition, p.target_edition].filter(isUuid)],
    );
    const from = rows.find((x) => x.id === p.edition)?.work_id;
    const into = rows.find((x) => x.id === p.target_edition)?.work_id;
    if (!from || !into) throw new ReviewError("edition not in the current build", 409);
    if (from === into) {
      if (b.action === "reject") throw new ReviewError("already one work");
    } else {
      const kind = b.action === "approve" ? "merge_work" : "not_same_work";
      await decision(c, { ...common, kind, st: "work", sid: from, ot: "work", oid: into, data: { edition_id: p.edition, target_edition_id: p.target_edition } });
    }
  } else if (r.kind === "isbn_conflict") {
    if (b.action === "reject") {
      // isbn:<isbn>:<source>:<source_id>
      const [, isbn, source, ...rest] = String(r.dedupe_key).split(":");
      const kept = await c.query<{ id: string }>(`SELECT id::text FROM catalog.edition WHERE isbn13 = $1`, [isbn]);
      await decision(c, { ...common, kind: "isbn_same_edition", st: "edition", sid: kept.rows[0]?.id ?? null, data: { isbn, source, source_id: rest.join(":") } });
    }
  } else if (r.kind === "translator_author") {
    if (b.action === "approve") {
      const target = needChoice(b);
      const ed = await c.query<{ work_id: string }>(`SELECT work_id::text FROM catalog.edition WHERE id = $1`, [p.edition]);
      const sw = ed.rows[0]?.work_id ?? null;
      if (sw === target) throw new ReviewError("that is the same work");
      // Only the people staff ticked become translators (the rest stay authors).
      const credited = new Set(await creditedAuthors(c, sw));
      const picked = [...new Set(b.people ?? [])];
      if (!picked.length) throw new ReviewError("tick who is the translator");
      if (picked.some((x) => !isUuid(x) || !credited.has(x))) throw new ReviewError("not a credited person");
      await decision(c, {
        ...common,
        kind: "translator_credit",
        st: "work",
        sid: sw,
        ot: "work",
        oid: target,
        data: { edition_id: p.edition, person_ids: picked },
      });
    }
  } else if (r.kind === "work_relation") {
    if (b.action === "approve") {
      const target = needChoice(b);
      await decision(c, { ...common, kind: "work_relation", st: "work", sid: p.work, ot: "work", oid: target, data: { kind: "adaptation_of", detail: p.kind ?? null } });
    }
  } else if (r.kind === "wikidata_match") {
    if (b.action === "approve") {
      const qid = needChoice(b, (s) => QID.test(s));
      await decision(c, { ...common, kind: "work_wikidata", st: "work", sid: p.work, data: { qid } });
    }
  } else if (r.kind === "spelling") {
    if (b.action === "approve") {
      const choices: string[] = p.choices ?? [];
      const value = needChoice(b, (s) => choices.includes(s));
      const et = p.type === "work" ? "work" : "person";
      if (!SPELLING_FIELD[p.field] || !isUuid(p.id)) throw new ReviewError("bad item");
      const id = (await follow([p.id])).get(p.id) ?? p.id;
      await setField(c, { et, id, field: p.field, value, editor: by, source: ref, note });
    }
  } else if (r.kind === "person_wikidata") {
    if (b.action === "approve") {
      const qid = needChoice(b, (s) => QID.test(s));
      const node = pairKeys(r.dedupe_key)[0];
      const pid = (await keyIds("person", [node])).get(node) ?? null;
      await decision(c, { ...common, kind: "person_wikidata", st: "person", sid: pid, data: { qid, key: node } });
      if (pid) await setField(c, { et: "person", id: pid, field: "wikidata_qid", value: qid, editor: by, source: ref, note });
    }
  }
  await set(b.action === "approve" ? "accepted" : "rejected");
}

const SERIES_FIX: Record<string, string> = {
  missing_book: "series_add",
  not_in_series: "series_drop",
  wrong_number: "series_add",
  wrong_name: "series_name",
  duplicate: "same_series",
  wrong_kind: "series_kind",
};

async function approveSeries(c: PoolClient, r: Row, b: DecideBody, by: string, note: string | null, ref: string) {
  const kind = SERIES_FIX[r.reason];
  if (!kind) throw new ReviewError("bad reason");
  const at = await follow([r.entity_id, b.choice ?? r.target_id].filter(isUuid));
  const sid = at.get(r.entity_id) ?? r.entity_id;
  const onto = b.choice ?? r.target_id;
  const target = onto ? (at.get(onto) ?? onto) : null;
  const merge = kind === "same_series";
  const about = merge || kind === "series_add" || kind === "series_drop";
  if (about && !isUuid(target)) throw new ReviewError("pick one first");
  if (merge && target === sid) throw new ReviewError("that is the same page");
  const d = (r.data ?? {}) as { pos?: number; value?: string };
  const data: Record<string, unknown> = kind === "series_add" ? (d.pos != null ? { pos: d.pos } : {}) : kind === "series_name" ? { title: d.value } : kind === "series_kind" ? { kind: d.value } : {};
  // the build finds the series by its natural keys: its id goes away when it is merged into another
  data.keys = await seriesKeys(c, sid);
  if (merge) data.into_keys = await seriesKeys(c, target!);
  const done = await applySeriesFix(c, sid, { kind, work: about && !merge ? target : null, data });
  catalogEdited();
  await decision(c, { kind, st: "series", sid, ot: about ? (merge ? "series" : "work") : undefined, oid: about ? target : null, data: done, source: ref, by, note });
}

async function decideSuggestion(c: PoolClient, id: number, by: string, b: DecideBody, note: string | null, ref: string) {
  const r = await one(c, "SELECT * FROM catalog.suggestion", id);
  const set = (status: string) =>
    c.query(
      `UPDATE catalog.suggestion SET status = $2, decided_by = $3, decided_at = CASE WHEN $2 = 'open' THEN NULL ELSE now() END,
              decision_note = $4 WHERE id = $1`,
      [id, status, status === "open" ? null : by, note ?? r.decision_note],
    );
  if (b.action === "undo") {
    await undoEffects(c, ref, by);
    return set("open");
  }
  if (b.action === "skip") return set("skipped");
  if (r.status === "accepted" || r.status === "rejected") throw new ReviewError("already decided: undo first", 409);
  if (b.action === "reject") return set("rejected");

  if (r.entity_type === "series") {
    // A staff note or free text: nothing to apply, it is resolved.
    if (r.reason !== STAFF_NOTE && r.reason !== "other") await approveSeries(c, r, b, by, note, ref);
    return set("accepted");
  }
  const type = r.entity_type as EntityKind;
  const eid = (await follow([r.entity_id])).get(r.entity_id) ?? r.entity_id;
  const common = { source: ref, by, note };
  if (r.reason === REMOVE_COVER) {
    // Every stored cover of the editions showing it: another shop's picture of the same cover must not take its
    // place. The rows stay (the app and `covers apply` leave blocked ones out), so Undo brings the cover back.
    const eds = [...new Set((await shownCovers(c, eid)).filter((x) => x.cover === b.choice).map((x) => x.edition))];
    if (!eds.length) throw new ReviewError("pick the cover first");
    const { rows } = await c.query<{ url: string; file: string | null; edition: string }>(
      `SELECT url, file, edition_id::text AS edition FROM catalog.cover WHERE edition_id = ANY($1::uuid[])`,
      [eds],
    );
    for (const data of rows) await decision(c, { ...common, kind: "cover_block", st: "work", sid: eid, data });
    return set("accepted");
  }
  if (b.field) {
    if (!FIX_FIELDS[type]?.includes(b.field)) throw new ReviewError("field not allowed");
    await setField(c, { et: type, id: eid, field: b.field, value: coerce(b.field, b.value), editor: by, source: ref, note });
  }
  if (r.reason === "duplicate") {
    const target = b.choice ?? r.target_id;
    if (!isUuid(target)) throw new ReviewError("pick the other page first");
    const tid = (await follow([target])).get(target) ?? target;
    if (tid === eid) throw new ReviewError("that is the same page");
    const kind = type === "work" ? "merge_work" : `same_${type}`;
    await decision(c, { ...common, kind, st: type, sid: eid, ot: type, oid: tid });
  } else if ((r.reason === "not_a_book" || r.reason === OWNER_REMOVE_WORK) && type === "work" && !b.field) {
    await setField(c, { et: "work", id: eid, field: "visibility", value: "hidden", editor: by, source: ref, note });
  } else if (r.reason === "wrong_author" && type === "work" && b.choice) {
    if (!isUuid(b.choice)) throw new ReviewError("bad person");
    const pid = (await follow([b.choice])).get(b.choice) ?? b.choice;
    // a decision; without a core, the name dropped on each source record crediting it
    if (!(await patchCredit(c, eid, pid, "author", note || "wrong author", ref, by)))
      await decision(c, { ...common, kind: "drop_credit", st: "work", sid: eid, ot: "person", oid: pid, data: { role: "author" } });
  } else if (r.reason === "wrong_cover" && type === "work") {
    // docs/catalog/covers.md "Covers": the records carrying this cover lose it (patches), else a cover_block
    // decision keeps build from storing it. The row goes now; Undo brings it back with the next release.
    const urls = await workCovers(c, eid);
    const url = b.choice ?? (urls.length === 1 ? urls[0] : null);
    if (!url || !urls.includes(url)) throw new ReviewError("pick the wrong cover first");
    if (!(await patchCover(c, eid, url, note || "wrong cover", ref, by)))
      await decision(c, { ...common, kind: "cover_block", st: "work", sid: eid, data: { url } });
    await c.query(
      `DELETE FROM catalog.cover cv USING catalog.edition e WHERE e.id = cv.edition_id AND e.work_id = $1 AND cv.url = $2`,
      [eid, url],
    );
  }
  await set("accepted");
}

async function decideClaim(c: PoolClient, id: number, by: string, b: DecideBody, note: string | null) {
  const r = await one(c, "SELECT * FROM catalog.claim", id);
  const set = (status: string) =>
    c.query(`UPDATE catalog.claim SET status = $2, decided_by = $3, decided_at = CASE WHEN $2 = 'open' THEN NULL ELSE now() END, note = $4 WHERE id = $1`, [
      id,
      status,
      status === "open" ? null : by,
      note ?? r.note,
    ]);
  if (b.action === "undo") {
    await dropOwner(c, r.entity_type, r.entity_id, r.user_id);
    return set("open");
  }
  if (b.action === "skip") return set("skipped");
  if (!["open", "skipped"].includes(r.status)) throw new ReviewError("already decided: undo first", 409);
  if (b.action === "approve") {
    if (r.user_id === by) throw new ReviewError("another member of staff must check your own claim", 403);
    await c.query(
      `INSERT INTO catalog.owner (entity_type, entity_id, user_id, claim_id, verified_by) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (entity_type, entity_id, user_id) DO UPDATE SET claim_id = EXCLUDED.claim_id, verified_by = EXCLUDED.verified_by`,
      [r.entity_type, r.entity_id, r.user_id, id, by],
    );
  }
  await set(b.action === "approve" ? "approved" : "rejected");
}

/**
 * Take a page from its owner. What they wrote as themselves goes home: pieces and stories return to their
 * own profile. Notes, excerpts and updates spoke for the author and stay out of sight. They are told.
 */
async function dropOwner(c: PoolClient, type: "person" | "publisher", id: string, userId: string) {
  const r = await c.query(`DELETE FROM catalog.owner WHERE entity_type = $1 AND entity_id = $2 AND user_id = $3`, [type, id, userId]);
  if (!r.rowCount) return false;
  if (!isUuid(userId)) return true; // demo owners have no account
  if (type === "person") {
    await c.query(`UPDATE community.story SET person_id = NULL WHERE user_id = $1 AND person_id = $2`, [userId, id]);
    await c.query(`UPDATE community.author_post SET person_id = NULL, pinned_at = NULL WHERE user_id = $1 AND person_id = $2 AND kind = 'piece'`, [userId, id]);
  } else if (!(await c.query(`SELECT 1 FROM catalog.owner WHERE entity_type = 'publisher' AND entity_id = $1`, [id])).rowCount) {
    // Nobody checked is left: the team it chose goes too, and the page it made, so the next owner starts clean.
    await c.query(`DELETE FROM community.publisher_page WHERE publisher_id = $1`, [id]);
    await c.query(`DELETE FROM community.publisher_editor WHERE publisher_id = $1`, [id]);
    await c.query(`DELETE FROM community.publisher_invite WHERE publisher_id = $1`, [id]);
  }
  await c.query(`INSERT INTO ops.notification (user_id, kind, actor_id, object_id) SELECT u.id, 'page_removed', NULL, $2 FROM identity.app_user u WHERE u.id = $1::uuid`, [userId, id]);
  return true;
}

export type PageOwner = { id: string; name: string; since: string };
/** Staff: who owns this page. */
export async function pageOwners(type: "person" | "publisher", id: string): Promise<PageOwner[]> {
  if (!isUuid(id)) throw new ReviewError("bad id");
  const { rows } = await pool.query<{ user_id: string; created_at: Date }>(`SELECT user_id, created_at FROM catalog.owner WHERE entity_type = $1 AND entity_id = $2 ORDER BY created_at`, [type, id]);
  const name = await userNames(rows.map((r) => r.user_id));
  return rows.map((r) => ({ id: r.user_id, name: name(r.user_id), since: new Date(r.created_at).toISOString() }));
}

/** Staff: remove an owner, with a reason for the log. Their claim is closed as rejected. */
export async function removeOwner(by: string, type: "person" | "publisher", id: string, userId: string, reason: string) {
  if (!isUuid(id)) throw new ReviewError("bad id");
  const note = reason.trim().slice(0, 500);
  if (note.length < 4) throw new ReviewError("give a reason (4–500 characters)");
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    if (!(await dropOwner(c, type, id, userId))) throw new ReviewError("not an owner of this page", 404);
    await c.query(`UPDATE catalog.claim SET status = 'rejected', decided_by = $4, decided_at = now(), note = $5 WHERE entity_type = $1 AND entity_id = $2 AND user_id = $3 AND status = 'approved'`, [type, id, userId, by, note]);
    await log(c, by, "remove_owner", `${type}:${id}`, { user: userId, reason: note });
    await c.query("COMMIT");
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

async function decideOwnerEdit(c: PoolClient, id: number, by: string, b: DecideBody, note: string | null) {
  const r = await one(c, "SELECT * FROM catalog.override", id);
  if (!r.check_status) throw new ReviewError("not an owner edit");
  if (b.action === "reject") {
    await revertOverride(c, String(id));
    return;
  }
  const status = b.action === "approve" ? "ok" : b.action === "skip" ? "skipped" : "pending";
  await c.query(`UPDATE catalog.override SET check_status = $2, checked_by = $3, checked_at = $4, note = coalesce($5, note) WHERE id = $1`, [
    id,
    status,
    status === "pending" ? null : by,
    status === "pending" ? null : new Date(),
    note,
  ]);
}

// ───────────────────────── curation log: revoke ─────────────────────────

/**
 * Revoke one curation action (catalog.curation_action): its decision is revoked
 * (decision.revoked_at, so `desk intake` takes it back), its override reverted, the queue item or
 * note it decided reopened (the same undo as the review queue), and the action marked revoked.
 */
export async function revokeCurationAction(actor: string, id: number): Promise<void> {
  if (!Number.isInteger(id) || id <= 0) throw new ReviewError("bad id");
  await tx(async (c) => {
    const { rows } = await c.query(`SELECT * FROM catalog.curation_action WHERE id = $1 FOR UPDATE`, [id]);
    const a = rows[0];
    if (!a) throw new ReviewError("not found", 404);
    if (a.revoked_at) throw new ReviewError("already revoked", 409);
    if (a.decision_id)
      await c.query(`UPDATE catalog.decision SET revoked_at = now(), revoked_by = $2 WHERE id = $1 AND revoked_at IS NULL`, [a.decision_id, actor]);
    if (a.override_id) await revertOverride(c, String(a.override_id));
    await c.query(`UPDATE clean.patch SET revoked_at = now(), revoked_by = $2 WHERE tag = $1 AND revoked_at IS NULL`, [`curation:${id}`, actor]);
    const undo: DecideBody = { ref: "", action: "undo" };
    if (a.queue_id) {
      const ref = `review:${a.queue_id}`;
      const q = await c.query(`SELECT 1 FROM catalog.review_queue WHERE id = $1`, [a.queue_id]);
      if (q.rowCount) await decideReview(c, Number(a.queue_id), actor, { ...undo, ref }, null, ref);
    }
    if (a.suggestion_id) {
      const ref = `suggestion:${a.suggestion_id}`;
      const q = await c.query(`SELECT 1 FROM catalog.suggestion WHERE id = $1`, [a.suggestion_id]);
      if (q.rowCount) await decideSuggestion(c, Number(a.suggestion_id), actor, { ...undo, ref }, null, ref);
    }
    await c.query(`UPDATE catalog.curation_action SET revoked_at = now(), revoked_by = $2 WHERE id = $1`, [id, actor]);
    await log(c, actor, "revoke", `curation_action:${id}`, { action: a.action, decision: a.decision_id, queue: a.queue_id, suggestion: a.suggestion_id });
  });
}

// ───────────────────────── readers: reports ─────────────────────────

/**
 * "Suggest an edit" → catalog.suggestion. Staff (isStaff) may also leave a "Note for the curator"
 * (reason staff_note, free text, optional target) on any page, series included; everything staff
 * send is marked is_staff and listed as a staff note (catalog/sql/006_curation.sql).
 */
export async function createSuggestion(s: {
  type: NoteKind;
  id: string;
  reason: string;
  target?: string | null;
  note?: string | null;
  reporter: string | null;
  isStaff?: boolean;
  /** Series suggestions: the number, and the new name or kind. */
  pos?: unknown;
  value?: string | null;
  /** Wrong cover: the cover the reader picked, as the page names it. */
  cover?: string | null;
}) {
  const staffNote = s.reason === STAFF_NOTE;
  const sr = s.type === "series" ? SERIES_REASONS.find((x) => x.id === s.reason) : undefined;
  if (staffNote ? !s.isStaff : s.type === "series" ? !sr : !REPORT_REASONS.some((x) => !x.ownerOnly && x.id === s.reason && x.types.includes(s.type as EntityKind)))
    throw new ReviewError("bad reason");
  if (!isUuid(s.id) || (s.target && !isUuid(s.target))) throw new ReviewError("bad id");
  const table = s.type === "series" ? "catalog.series" : TABLE[s.type];
  const eid = (await follow([s.id])).get(s.id) ?? s.id;
  const exists = await pool.query(`SELECT 1 FROM ${table} WHERE id = $1`, [eid]);
  if (!exists.rowCount) throw new ReviewError("not found", 404);
  const note = s.note?.trim().slice(0, staffNote ? 4000 : 1000) || null;
  if ((s.reason === "other" || staffNote) && !note) throw new ReviewError("add a note");
  const needs = sr?.needs ?? [];
  const target = s.reason === "duplicate" || staffNote || needs.includes("member") || needs.includes("book") ? (s.target ?? null) : null;
  if (needs.includes("member") && !target) throw new ReviewError("pick the book first");
  if ((needs.includes("book") || needs.includes("series")) && !target && !note) throw new ReviewError("pick one, or name it in the note");
  const pos = needs.includes("pos") ? seriesPos(s.pos) : null;
  if (s.reason === "wrong_number" && pos == null) throw new ReviewError("add the number");
  const value = needs.includes("name") || needs.includes("kind") ? s.value?.trim().slice(0, 200) || null : null;
  if ((needs.includes("name") || needs.includes("kind")) && !value) throw new ReviewError("fill in the new value");
  if (needs.includes("kind") && !SERIES_KINDS.includes(value as SeriesKind)) throw new ReviewError("bad kind");
  // Kept as the cover's source URL: that is what review and the curator remove.
  const url = s.reason === "wrong_cover" && s.cover ? (await workCovers(pool, eid, s.cover))[0] : null;
  if (s.reason === "wrong_cover" && s.cover && !url) throw new ReviewError("not a cover of this book", 404);
  const data = pos != null || value || url ? { ...(pos != null && { pos }), ...(value && { value }), ...(url && { url }) } : null;
  await pool.query(
    `INSERT INTO catalog.suggestion (entity_type, entity_id, reason, target_id, note, reporter_id, is_staff${data ? ", data" : ""}) VALUES ($1, $2, $3, $4, $5, $6, $7${data ? ", $8" : ""})`,
    [s.type, s.id, s.reason, target, note, s.reporter, !!s.isStaff, ...(data ? [JSON.stringify(data)] : [])],
  );
}

/**
 * "I hold the rights: remove it" → catalog.suggestion (REMOVE_COVER). Open to anyone, since a rights holder may
 * have no account; nothing changes until staff confirm who asked. The name and contact are for that only.
 */
export async function createCoverRemoval(s: { work: string; cover: string; name: string; contact: string; note: string; reporter: string | null }) {
  if (!isUuid(s.work)) throw new ReviewError("bad id");
  const [name, contact, note] = [s.name.trim().slice(0, 200), s.contact.trim().slice(0, 200), s.note.trim().slice(0, 1000) || null];
  if (name.length < 2) throw new ReviewError("add your name");
  if (!isContact(contact)) throw new ReviewError("add an email or phone number");
  const wid = (await follow([s.work])).get(s.work) ?? s.work;
  if (!(await shownCovers(pool, wid)).some((c) => c.cover === s.cover)) throw new ReviewError("not a cover of this book", 404);
  const { rowCount } = await pool.query(
    `INSERT INTO catalog.suggestion (entity_type, entity_id, reason, note, reporter_id, is_staff, data)
     SELECT 'work', $1::uuid, $2, $3, $4, false, $5::jsonb
     WHERE NOT EXISTS (SELECT 1 FROM catalog.suggestion WHERE entity_id = $1::uuid AND reason = $2 AND status IN ('open', 'skipped')
                       AND data->>'cover' = $6 AND data->>'contact' = $7)`,
    [wid, REMOVE_COVER, note, s.reporter, JSON.stringify({ cover: s.cover, name, contact }), s.cover, contact],
  );
  if (!rowCount) throw new ReviewError("already sent", 409);
}

// ───────────────────────── claims and owners ─────────────────────────

export async function pageClaim(type: "person" | "publisher", id: string, userId: string | null): Promise<PageClaim> {
  const { rows } = await pool.query<{ claimed: boolean; mine: boolean; pending: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM catalog.owner WHERE entity_type = $1 AND entity_id = $2) AS claimed,
            EXISTS (SELECT 1 FROM ${MANAGES} o WHERE entity_type = $1 AND entity_id = $2 AND user_id = $3) AS mine,
            EXISTS (SELECT 1 FROM catalog.claim WHERE entity_type = $1 AND entity_id = $2 AND user_id = $3 AND status IN ('open', 'skipped')) AS pending`,
    [type, id, userId ?? ""],
  );
  return { signedIn: !!userId, ...rows[0] };
}

export async function createClaim(c: { type: "person" | "publisher"; id: string; userId: string; evidence: string; link?: string | null; relation?: string | null }) {
  if (!isUuid(c.id)) throw new ReviewError("bad id");
  const evidence = c.evidence.trim().slice(0, 1000);
  if (evidence.length < 10) throw new ReviewError("evidence too short");
  const link = c.link?.trim().slice(0, 300) || null;
  if (link && !/^https?:\/\/\S+$/i.test(link)) throw new ReviewError("bad link");
  const exists = await pool.query(`SELECT 1 FROM ${TABLE[c.type]} WHERE id = $1`, [c.id]);
  if (!exists.rowCount) throw new ReviewError("not found", 404);
  // A dead author can't claim: say who you are to them, for staff to check.
  const relation = CLAIM_RELATIONS.find((x) => x.id === c.relation);
  const dead = c.type === "person" && (await isDead(c.id));
  if (dead && !relation) throw new ReviewError("say how you are related to the author");
  const st = await pageClaim(c.type, c.id, c.userId);
  if (st.mine) throw new ReviewError("already yours", 409);
  try {
    await pool.query(`INSERT INTO catalog.claim (entity_type, entity_id, user_id, evidence, link) VALUES ($1, $2, $3, $4, $5)`, [
      c.type,
      c.id,
      c.userId,
      dead ? `[${relation!.label[0]}] ${evidence}` : evidence,
      link,
    ]);
  } catch (e) {
    if ((e as { code?: string }).code === "23505") throw new ReviewError("already sent", 409);
    throw e;
  }
}

/** The pages someone manages: verified owners, and a claimed publisher's editors (community.publisher_editor). */
const MANAGES = `(SELECT entity_type, entity_id, user_id, 'admin' AS role FROM catalog.owner
  UNION ALL SELECT 'publisher', e.publisher_id, e.user_id::text, 'editor' FROM community.publisher_editor e
    WHERE EXISTS (SELECT 1 FROM catalog.owner a WHERE a.entity_type = 'publisher' AND a.entity_id = e.publisher_id))`;

/** The pages (person / publisher) this user manages that credit or publish the work. */
async function ownerOf(c: PoolClient | typeof pool, userId: string, workId: string) {
  const { rows } = await c.query<{ entity_type: string; entity_id: string }>(
    `SELECT o.entity_type, o.entity_id::text FROM ${MANAGES} o
     WHERE o.user_id = $1 AND (
       (o.entity_type = 'person' AND EXISTS (SELECT 1 FROM catalog.edition e JOIN catalog.contribution c ON c.edition_id = e.id
          WHERE e.work_id = $2 AND c.person_id = o.entity_id AND c.role = 'author'))
       OR (o.entity_type = 'publisher' AND EXISTS (SELECT 1 FROM catalog.edition e WHERE e.work_id = $2 AND e.publisher_id = o.entity_id)))
     ORDER BY o.entity_type = 'person' DESC LIMIT 1`,
    [userId, workId],
  );
  return rows[0] ?? null;
}

/** Current owner-editable values when this user may edit the work, else null. */
export async function workEditable(userId: string | null, workId: string): Promise<WorkEditable | null> {
  if (!userId || !isUuid(workId)) return null;
  if (!(await ownerOf(pool, userId, workId))) return null;
  const { rows } = await pool.query(
    `SELECT subtitle, first_year, series, series_pos::text, description, description_source,
            coalesce(extra->'contents', '[]'::jsonb) AS contents FROM catalog.work WHERE id = $1`,
    [workId],
  );
  const w = rows[0];
  if (!w) return null;
  return {
    subtitle: w.subtitle,
    first_year: w.first_year,
    series: w.series,
    series_pos: w.series_pos,
    // Only an owner's own text is edited here; a sourced description (Wikipedia …) is replaced, not edited.
    description: w.description_source === "author" || w.description_source === "publisher" ? w.description : null,
    contents: Array.isArray(w.contents) ? w.contents.map(String) : [],
  };
}

/** A claimed owner edits safe fields of their own book: applied now, flagged for a spot-check. */
export async function ownerEdit(userId: string, workId: string, changes: Partial<Record<OwnerField, unknown>>) {
  if (!isUuid(workId)) throw new ReviewError("bad id");
  const fields = Object.keys(changes).filter((f): f is OwnerField => (OWNER_FIELDS as readonly string[]).includes(f));
  if (!fields.length) throw new ReviewError("nothing to change");
  return tx(async (c) => {
    const own = await ownerOf(c, userId, workId);
    if (!own) throw new ReviewError("not your book", 403);
    const source = `owner:${own.entity_type}/${own.entity_id}`;
    let n = 0;
    for (const f of fields) {
      let value = coerce(f, changes[f]);
      if (f === "description") value = value ? { text: value, source: own.entity_type === "person" ? "author" : "publisher", url: null } : null;
      if (f === "description" && value === null) {
        // Clearing: only the owner's own text can be cleared.
        const cur = (await currentValue(c, "work", workId, "description")) as { source?: string } | null;
        if (cur?.source !== "author" && cur?.source !== "publisher") continue;
        value = { text: null, source: null, url: null };
      }
      if (await setField(c, { et: "work", id: workId, field: f, value, editor: userId, source, check: true })) n++;
    }
    await log(c, userId, "owner_edit", `work:${workId}`, { fields, source });
    return n;
  });
}

// ───────────────────────── pickers ─────────────────────────

/** Typeahead for a person or publisher (catalog.alias, trigram). */
export async function pickEntities(type: "person" | "publisher" | "series", q: string): Promise<Choice[]> {
  if (type === "series") {
    const hits = await searchSeries(q, 6);
    return hits.map((h) => ({ id: h.id, label: h.title, sub: [h.authors, h.books + h.collections].filter(Boolean).join(" · "), href: `/series/${enc(h.slug ?? h.id)}` }));
  }
  const { rows } = await pool.query<{ id: string }>(
    `SELECT a.entity_id::text AS id FROM catalog.alias a WHERE a.entity_type = $1 AND a.norm % catalog.norm($2)
     GROUP BY a.entity_id ORDER BY max(similarity(a.norm, catalog.norm($2))) DESC LIMIT 6`,
    [type, q],
  );
  const refs = await refsOf(type)(rows.map((r) => r.id));
  return rows.map((r) => refs.get(r.id)).filter((x): x is Ref => !!x).map(choiceOf);
}

/** Route-handler error → JSON response (ReviewError keeps its status; catalog offline → 503). */
export function errorJson(e: unknown) {
  if (e instanceof SeriesFixError) return Response.json({ error: e.message }, { status: 400 });
  if (e instanceof ReviewError) return Response.json({ error: e.message }, { status: e.status });
  const code = (e as { code?: string } | null)?.code;
  if (code === "55P03" || code === "57014" || code === "ECONNREFUSED" || code === "57P03")
    return Response.json({ error: "The catalog is being updated. Try again in a minute." }, { status: 503 });
  console.error("[catalog review]", e);
  return Response.json({ error: "Something went wrong." }, { status: 500 });
}

// ───────────────────────── Studio → Works (owner requests) ─────────────────────────

/** dead: an author who has died; the owner is their family or estate. */
export type OwnedEntity = { type: "person" | "publisher"; id: string; name: string; slug: string | null; dead?: boolean; role?: "admin" | "editor" };
export type OwnerRequest = { id: number; reason: string; workId: string | null; title: string | null; note: string | null; status: string; created: string; decisionNote: string | null };

/** The person/publisher pages this user manages. */
export async function ownedEntities(userId: string): Promise<OwnedEntity[]> {
  const { rows } = await pool.query<OwnedEntity>(
    `SELECT o.entity_type AS type, o.entity_id::text AS id,
            coalesce(p.name_bn, p.name_rom, pb.name_bn, pb.name_en) AS name,
            (SELECT slug FROM catalog.slug s WHERE s.entity_type = o.entity_type AND s.entity_id = o.entity_id AND s.is_primary) AS slug,
            (p.died IS NOT NULL OR coalesce(p.profile ? 'died', false)) AS dead,
            CASE WHEN o.entity_type = 'publisher' THEN o.role END AS role
     FROM ${MANAGES} o
     LEFT JOIN catalog.person p ON o.entity_type = 'person' AND p.id = o.entity_id
     LEFT JOIN catalog.publisher pb ON o.entity_type = 'publisher' AND pb.id = o.entity_id
     WHERE o.user_id = $1 ORDER BY o.entity_type = 'person' DESC`,
    [userId],
  );
  return rows;
}

/** An owner's add/remove requests, newest first. */
export async function ownerRequests(reporter: string): Promise<OwnerRequest[]> {
  const { rows } = await pool.query<OwnerRequest>(
    `SELECT s.id, s.reason, CASE WHEN s.entity_type = 'work' AND s.reason <> 'add_work' THEN s.entity_id::text END AS "workId",
            coalesce(w.title, s.data->>'title') AS title, CASE WHEN s.data ? 'title' THEN s.data->>'author' ELSE s.note END AS note, s.status, s.created_at::text AS created, s.decision_note AS "decisionNote"
     FROM catalog.suggestion s LEFT JOIN catalog.work w ON s.entity_type = 'work' AND w.id = s.entity_id
     WHERE s.reporter_id = $1 AND s.reason = ANY($2) ORDER BY s.created_at DESC LIMIT 50`,
    [reporter, OWNER_REASONS],
  );
  return rows;
}

/**
 * "Request removal" from Studio: one of the works of a page they manage (ownerOf). One open request a work.
 * Requests to add a book: book-request.ts.
 */
export async function createOwnerRequest(r: {
  userId: string;
  /** Recorded as reporter_id (the real user; a demo owner's requests are marked in the note). */
  reporter: string;
  entity: { type: "person" | "publisher"; id: string };
  workId: string;
  note: string;
}) {
  const note = r.note.trim();
  if (note.length < 4 || note.length > 500) throw new ReviewError("give a reason (4–500 characters)");
  if (!isUuid(r.entity.id)) throw new ReviewError("bad id");
  const owns = await pool.query(`SELECT 1 FROM ${MANAGES} o WHERE user_id = $1 AND entity_type = $2 AND entity_id = $3`, [r.userId, r.entity.type, r.entity.id]);
  if (!owns.rowCount) throw new ReviewError("not your page", 403);
  if (!isUuid(r.workId)) throw new ReviewError("bad work");
  if (!(await ownerOf(pool, r.userId, r.workId))) throw new ReviewError("not your book", 403);
  const open = await pool.query(
    `SELECT 1 FROM catalog.suggestion WHERE reporter_id = $1 AND entity_id = $2 AND reason = $3 AND status IN ('open', 'skipped')`,
    [r.reporter, r.workId, OWNER_REMOVE_WORK],
  );
  if (open.rowCount) throw new ReviewError("already sent", 409);
  await pool.query(
    `INSERT INTO catalog.suggestion (entity_type, entity_id, reason, note, reporter_id, is_staff) VALUES ('work', $1, $2, $3, $4, false)`,
    [r.workId, OWNER_REMOVE_WORK, note, r.reporter],
  );
}
