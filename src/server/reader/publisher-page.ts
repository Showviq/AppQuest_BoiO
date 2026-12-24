import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { sql } from "kysely";
import { dayKey } from "@/lib/dates";
import {
  type PageDraft, type PageSection, type Pattern, PUBLISHER_COVER, PUBLISHER_LOGO, PUBLISHER_PAGE, type PublisherLook, type PublisherPicture, type SectionKind, type ShownSection, isColour, isPattern,
} from "@/lib/publisher-page";
import { UUID_RE } from "@/lib/reader-data";
import { limited } from "@/server/auth/rate-limit";
import { atPublisherEdition, getWorkHits, listWorksCached } from "@/server/catalog/db";
import { db } from "@/server/db";
import { ReaderError } from "./library";
import { photoType } from "./shelves";
import { teamRole } from "./teams";

/** A publisher's look and sections (D-089). Admins set the look; the whole team sets the sections. */

const DIR = path.join(process.cwd(), ".data", "publisher-pictures");
const KINDS: SectionKind[] = ["books", "new", "popular"];
const COLS = ["colour", "colour_2", "pattern", "background", "cover_key", "logo_key", "picture_version", "sections", "version"] as const;
const rowOf = (id: string) => db.selectFrom("community.publisher_page").select(COLS).where("publisher_id", "=", id).executeTakeFirst();
type Row = NonNullable<Awaited<ReturnType<typeof rowOf>>>;
export const publisherPictureUrl = (id: string, which: PublisherPicture, v: number) => `/api/publishers/${id}/picture/${which}?v=${v}`;
const lookOf = (id: string, r: Row | undefined): PublisherLook => ({
  colours: r?.colour && r.colour_2 ? { main: r.colour, second: r.colour_2, pattern: (r.pattern as Pattern | null) ?? undefined, background: r.background ?? undefined } : undefined,
  cover: r?.cover_key ? publisherPictureUrl(id, "cover", r.picture_version) : undefined,
  logo: r?.logo_key ? publisherPictureUrl(id, "logo", r.picture_version) : undefined,
});
const sectionsOf = (r: Row | undefined) => (r?.sections ?? []) as unknown as PageSection[];

/** The page for a visitor; the team also sees the sections whose last day has passed. */
export async function publisherPage(id: string, team: boolean): Promise<{ look: PublisherLook; sections: ShownSection[] }> {
  const r = await rowOf(id);
  const today = dayKey();
  const live = sectionsOf(r).filter((s) => team || !s.until || s.until >= today);
  const chosen = [...new Set(live.flatMap((s) => s.books))];
  // One look-up for every hand-picked book, however many sections.
  const hits = chosen.length ? await getWorkHits(chosen).then((h) => atPublisherEdition(h, id)) : [];
  const by = new Map(hits.map((h) => [h.work_id, h]));
  const sections = await Promise.all(
    live.map(async ({ books, ...s }): Promise<ShownSection> => ({
      ...s,
      ended: (!!s.until && s.until < today) || undefined,
      hits: s.kind === "books" ? books.flatMap((b) => by.get(b) ?? []) : (await listWorksCached({ publisher: id, sort: s.kind === "new" ? "newest" : "popular", limit: 16 })).hits,
    })),
  );
  return { look: lookOf(id, r), sections: sections.filter((s) => s.hits.length) };
}

async function role(userId: string, id: string, admin = false) {
  const r = await teamRole(userId, id);
  if (!r) throw new ReaderError(404, "Publisher not found.");
  if (admin && r !== "admin") throw new ReaderError(403, "Only an admin can change the look.");
  return r;
}

export async function pageDraft(userId: string, id: string): Promise<PageDraft> {
  const mine = await role(userId, id);
  const r = await rowOf(id);
  const sections = sectionsOf(r);
  const titles = Object.fromEntries((await getWorkHits([...new Set(sections.flatMap((s) => s.books))])).map((h) => [h.work_id, h.title]));
  return {
    version: r?.version ?? 0,
    admin: mine === "admin",
    look: lookOf(id, r),
    sections: sections.map((s) => ({ ...s, titles: Object.fromEntries(s.books.filter((b) => titles[b]).map((b) => [b, titles[b]])) })),
  };
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.replaceAll("\u0000", "").replace(/\s+/g, " ").trim().slice(0, max + 1) : "");

async function cleanSections(id: string, v: unknown): Promise<PageSection[]> {
  if (!Array.isArray(v) || v.length > PUBLISHER_PAGE.sections) throw new ReaderError(400, `At most ${PUBLISHER_PAGE.sections} sections.`);
  const out = v.map((s: Record<string, unknown>): PageSection => {
    const kind = s?.kind as SectionKind;
    if (!KINDS.includes(kind)) throw new ReaderError(400, "Unknown section.");
    const [title, note] = [text(s.title, PUBLISHER_PAGE.title), text(s.note, PUBLISHER_PAGE.note)];
    if (!title || title.length > PUBLISHER_PAGE.title || note.length > PUBLISHER_PAGE.note) throw new ReaderError(400, "Give the section a short title.");
    if (s.until && !/^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(String(s.until))) throw new ReaderError(400, "Bad date.");
    const books = kind === "books" && Array.isArray(s.books) ? [...new Set(s.books.filter((b): b is string => typeof b === "string" && UUID_RE.test(b)))] : [];
    if (books.length > PUBLISHER_PAGE.books) throw new ReaderError(400, `At most ${PUBLISHER_PAGE.books} books in a section.`);
    if (kind === "books" && !books.length) throw new ReaderError(400, "Choose the books.");
    return { id: typeof s.id === "string" && UUID_RE.test(s.id) ? s.id : randomUUID(), kind, title, note: note || undefined, until: s.until ? String(s.until) : undefined, books };
  });
  // Only this publisher's own books: the page is not an advert for someone else's.
  const all = [...new Set(out.flatMap((s) => s.books))];
  if (all.length) {
    const own = await sql<{ id: string }>`SELECT DISTINCT work_id::text AS id FROM catalog.edition WHERE publisher_id = ${id}::uuid AND work_id = ANY(${all}::uuid[])`.execute(db);
    const ok = new Set(own.rows.map((x) => x.id));
    for (const s of out) s.books = s.books.filter((b) => ok.has(b));
    if (out.some((s) => s.kind === "books" && !s.books.length)) throw new ReaderError(400, "Choose books this publisher published.");
  }
  return out;
}

/** { version, sections? , colours?: {main, second, pattern?, background?} | null } */
export async function savePage(userId: string, id: string, b: Record<string, unknown>): Promise<PageDraft> {
  await role(userId, id, "colours" in b);
  if (await limited(`publisher-page:${userId}`, { max: 120, windowMs: 3_600_000 })) throw new ReaderError(429, "Too many changes. Try later.");
  const set: Record<string, unknown> = {};
  if ("sections" in b) set.sections = JSON.stringify(await cleanSections(id, b.sections));
  if ("colours" in b) {
    const c = b.colours as { main?: unknown; second?: unknown; pattern?: unknown; background?: unknown } | null;
    if (c && (!isColour(c.main) || !isColour(c.second))) throw new ReaderError(400, "Bad colour.");
    if (c?.pattern && !isPattern(c.pattern)) throw new ReaderError(400, "Unknown pattern.");
    if (c?.background && !isColour(c.background)) throw new ReaderError(400, "Bad colour.");
    set.background = c?.background || null;
    set.pattern = c?.pattern || null;
    set.colour = c?.main ?? null;
    set.colour_2 = c?.second ?? null;
  }
  await db.transaction().execute(async (trx) => {
    await trx.insertInto("community.publisher_page").values({ publisher_id: id }).onConflict((oc) => oc.doNothing()).execute();
    const r = await trx
      .updateTable("community.publisher_page")
      .set((eb) => ({ ...set, version: eb("version", "+", 1), updated_by: userId, updated_at: new Date() }))
      .where("publisher_id", "=", id).where("version", "=", Number(b.version) || 0)
      .returning("version").executeTakeFirst();
    if (!r) throw new ReaderError(409, "Someone on your team changed the page. Reload it first.");
  });
  return pageDraft(userId, id);
}

const drop = async (id: string, which: PublisherPicture) => {
  for (const ext of ["webp", "jpg"]) await rm(path.join(DIR, `${id}-${which}.${ext}`), { force: true });
};
async function saveKey(userId: string, id: string, which: PublisherPicture, key: string | null) {
  const col = which === "cover" ? "cover_key" : "logo_key";
  await db.insertInto("community.publisher_page").values({ publisher_id: id }).onConflict((oc) => oc.doNothing()).execute();
  await db.updateTable("community.publisher_page").set((eb) => ({ [col]: key, picture_version: eb("picture_version", "+", 1), updated_by: userId, updated_at: new Date() })).where("publisher_id", "=", id).execute();
}

export async function setPagePicture(userId: string, id: string, which: PublisherPicture, bytes: Buffer) {
  await role(userId, id, true);
  const type = photoType(bytes);
  if (!type) throw new ReaderError(415, "WebP or JPEG only.");
  if (bytes.length > (which === "cover" ? PUBLISHER_COVER : PUBLISHER_LOGO).maxBytes) throw new ReaderError(413, "Picture too large.");
  await mkdir(DIR, { recursive: true });
  const key = `${id}-${which}.${type === "image/webp" ? "webp" : "jpg"}`;
  const tmp = path.join(DIR, `${key}.${randomUUID()}.tmp`);
  await writeFile(tmp, bytes);
  await drop(id, which);
  await rename(tmp, path.join(DIR, key));
  await saveKey(userId, id, which, key);
}

export async function removePagePicture(userId: string, id: string, which: PublisherPicture) {
  await role(userId, id, true);
  await saveKey(userId, id, which, null);
  await drop(id, which);
}

/** Shown only while the page has an owner: removing the owner takes the pictures down too. */
export async function readPagePicture(id: string, which: PublisherPicture) {
  if (!UUID_RE.test(id)) return null;
  const r = await sql<{ cover_key: string | null; logo_key: string | null; picture_version: number }>`
    SELECT cover_key, logo_key, picture_version FROM community.publisher_page p WHERE publisher_id = ${id}::uuid
      AND EXISTS (SELECT 1 FROM catalog.owner o WHERE o.entity_type = 'publisher' AND o.entity_id = p.publisher_id)`.execute(db);
  const key = which === "cover" ? r.rows[0]?.cover_key : r.rows[0]?.logo_key;
  if (!key || !/^[0-9a-f-]{36}-(cover|logo)\.(webp|jpg)$/i.test(key)) return null;
  const bytes = await readFile(path.join(DIR, key)).catch(() => null);
  return bytes && { bytes, type: key.endsWith("webp") ? "image/webp" : "image/jpeg", version: r.rows[0].picture_version };
}
