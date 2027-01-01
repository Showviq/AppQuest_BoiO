import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { BOOK_REQUEST_MAX, type BookRequest, OWNER_ADD_WORK, READER_ADD_WORK, isbn13 } from "@/lib/catalog-review";
import { BOOK_REQUESTS, REQUEST_COVER } from "@/lib/limits";
import { limited } from "@/server/auth/rate-limit";
import { cleanPicture, photoType } from "@/server/picture";
import { ReaderError } from "@/server/reader/error";
import { catalogPool as pool } from "./db";
import { ReviewError, ownedEntities } from "./review";

/**
 * Requests to add a book, from readers (/request-book), authors (Studio) and publishers (Manage). They are
 * catalog.suggestion rows for staff; approving one closes it, the book itself comes with a catalog build.
 */

const DIR = path.join(process.cwd(), ".data", "request-covers");
const KEY = /^[0-9a-f-]{36}\.(webp|jpg)$/;

export type InCatalog = { title: string; slug: string };

async function byIsbn(isbn: string): Promise<InCatalog | null> {
  const { rows } = await pool.query<InCatalog>(
    `SELECT coalesce((SELECT b.title FROM serving.book_search b WHERE b.work_id = w.id), w.title) AS title, coalesce((SELECT slug FROM catalog.slug s WHERE s.entity_type = 'work' AND s.entity_id = w.id AND s.is_primary LIMIT 1), w.id::text) AS slug
     FROM catalog.edition e JOIN catalog.work w ON w.id = e.work_id WHERE e.isbn13 = $1 AND w.visibility IS DISTINCT FROM 'hidden' LIMIT 1`,
    [isbn],
  );
  return rows[0] ?? null;
}

/** { page?, title, author, publisher, isbn?, noIsbn?, cover? (data URL), info? }. `exists`: the ISBN is in the catalog already. */
export async function requestBook(userId: string, b: Record<string, unknown>): Promise<{ ok: true } | { exists: InCatalog }> {
  const text = (v: unknown) => (typeof v === "string" ? v.replaceAll("\u0000", "").replace(/\s+/g, " ").trim() : "");
  const page = b.page ? (await ownedEntities(userId)).find((p) => p.id === b.page) : undefined;
  if (b.page && !page) throw new ReviewError("not your page", 403);
  const title = text(b.title);
  const author = page?.type === "person" ? page.name : text(b.author);
  const publisher = page?.type === "publisher" ? page.name : text(b.publisher);
  const info = typeof b.info === "string" ? b.info.replaceAll("\u0000", "").trim() : "";
  if (!title || title.length > BOOK_REQUEST_MAX.title) throw new ReviewError("Write the title.");
  if (!author || author.length > BOOK_REQUEST_MAX.name) throw new ReviewError("Write the author.");
  if (!publisher || publisher.length > BOOK_REQUEST_MAX.name) throw new ReviewError("Write the publisher.");
  if (info.length > BOOK_REQUEST_MAX.info) throw new ReviewError("That is too long.");
  const given = text(b.isbn);
  const isbn = given ? isbn13(given) : null;
  if (given && !isbn) throw new ReviewError("That ISBN is not right. Check the digits.");
  const noIsbn = b.noIsbn === true && !isbn;
  if (page && !isbn && !noIsbn) throw new ReviewError("Write the ISBN.");
  const m = typeof b.cover === "string" ? /^data:image\/(?:webp|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(b.cover) : null;
  const sent = m && Buffer.from(m[1], "base64");
  if (b.cover && (!sent || !photoType(sent))) throw new ReviewError("WebP or JPEG only.", 415);
  if (page && !sent) throw new ReviewError("Add the cover.");

  const exists = isbn ? await byIsbn(isbn) : null;
  if (exists) return { exists };
  const open = await pool.query(
    `SELECT 1 FROM catalog.suggestion WHERE reporter_id = $1 AND reason = ANY($2) AND status IN ('open', 'skipped') AND lower(data->>'title') = lower($3) AND data->>'author' = $4`,
    [userId, [OWNER_ADD_WORK, READER_ADD_WORK], title, author],
  );
  if (open.rowCount) throw new ReviewError("You already asked for this book.", 409);
  if (await limited(`book-request:${userId}`, BOOK_REQUESTS)) throw new ReviewError("Too many requests today. Try again tomorrow.", 429);

  const bytes = sent && (await cleanPicture(sent, REQUEST_COVER).catch((e) => Promise.reject(e instanceof ReaderError ? new ReviewError(e.message, e.status) : e)));
  const cover = bytes ? `${randomUUID()}.webp` : undefined;
  if (cover && bytes) {
    await mkdir(DIR, { recursive: true });
    await writeFile(path.join(DIR, cover), bytes);
  }
  const data: BookRequest = { title, author, publisher, isbn: isbn ?? undefined, noIsbn: noIsbn || undefined, info: info || undefined, cover };
  try {
    await pool.query(`INSERT INTO catalog.suggestion (entity_type, entity_id, reason, note, reporter_id, is_staff, data) VALUES ($1, $2, $3, $4, $5, false, $6)`, [
      page?.type ?? "work",
      page?.id ?? randomUUID(),
      page ? OWNER_ADD_WORK : READER_ADD_WORK,
      // For the curator, who reads notes: the whole request in one line.
      [title, author, publisher, isbn ? `ISBN ${isbn}` : noIsbn && "no ISBN", info].filter(Boolean).join(" · "),
      userId,
      JSON.stringify(data),
    ]);
  } catch (e) {
    if (cover) await rm(path.join(DIR, cover), { force: true });
    throw e;
  }
  return { ok: true };
}

/** A requested book's cover: for staff and for who sent it. */
export async function requestCover(key: string, userId: string, staff: boolean) {
  if (!KEY.test(key)) return null;
  if (!staff && !(await pool.query(`SELECT 1 FROM catalog.suggestion WHERE reporter_id = $1 AND data->>'cover' = $2`, [userId, key])).rowCount) return null;
  const bytes = await readFile(path.join(DIR, key)).catch(() => null);
  return bytes && { bytes, type: key.endsWith("webp") ? "image/webp" : "image/jpeg" };
}
