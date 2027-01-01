import "server-only";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { bookFromHit } from "@/lib/catalog-book";
import { ART_BOOKS, W as ART_W, coverArt, toSvg } from "@/components/shelf/cover-art";
import { isStoredCover } from "@/lib/cover-src";
import type { Book } from "@/lib/mock-data";
import { coverColours } from "@/server/cover-colours";
import { getWorkHitsAsAsked } from "@/server/catalog/db";
import { readCover } from "@/server/covers";
import { PICTURE_MAX_PIXELS } from "@/server/picture";
import { keptPicture } from "@/server/kept-pictures";
import { readPhoto, shelfPage } from "./shelves";

// The picture a shared shelf link shows (1200×630): the reader's photo, else the shelf's cover art (cover-art.ts).
// No words on it: chat apps print the shelf's name (og:title) beside the picture, and server image
// libraries don't shape Bangla reliably. The picture to post (with words) is drawn in the browser.

const W = 1200;
const H = 630;

/** The Boi-O mark in the corner. */
async function corner() {
  const logo = await sharp(await readFile(path.join(process.cwd(), "public", "brand", "logo-cream.png"))).resize({ width: 150 }).png().toBuffer();
  return {
    input: await sharp({ create: { width: 210, height: 134, channels: 4, background: { r: 14, g: 22, b: 29, alpha: 0.82 } } }).composite([{ input: logo, gravity: "centre" }]).png().toBuffer(),
    left: 0,
    top: H - 134,
  };
}

export async function shelfPreview(id: string): Promise<Buffer | null> {
  // As a signed-out visitor: a private or hidden shelf has no picture.
  const page = await shelfPage(null, id).catch(() => null);
  if (!page) return null;
  const { shelf } = page;
  if (shelf.coverStyle === "photo") {
    const photo = await readPhoto(null, id);
    // Photos sent before cleanPicture() were kept as they came, so the size is checked here too.
    const pic =
      photo &&
      (await keptPicture(`shelf-photo:${id}:${photo.version}`, async () =>
        sharp(photo.bytes, { limitInputPixels: PICTURE_MAX_PIXELS }).resize(W, H, { fit: "cover" }).composite([await corner()]).jpeg({ quality: 82 }).toBuffer(),
      ).catch(() => null));
    if (pic) return pic;
  }

  const ids = [...new Set([...(shelf.coverBookId ? [shelf.coverBookId] : []), ...shelf.bookIds])].slice(0, ART_BOOKS);
  const hits = ids.length ? await getWorkHitsAsAsked(ids).catch(() => []) : [];
  const byId = new Map(hits.map((x) => [x.work_id, bookFromHit(x)]));
  const books = ids.map((x) => byId.get(x)).filter((b): b is Book => Boolean(b));
  const colours = await coverColours(books.map((b) => b.coverUrl ?? ""));
  // A photo that can't be read falls back to the wall, as on the page.
  const coverStyle = shelf.coverStyle === "photo" ? "collage" : shelf.coverStyle;
  const shapes = coverArt({ ...shelf, coverStyle }, books, (b) => colours[b.coverUrl ?? ""], (H * ART_W) / W, { name: false });
  // The shapes say all that is drawn, covers included: a cover taken down or another book gives another key.
  const key = createHash("sha1").update(JSON.stringify(shapes)).digest("hex");
  return keptPicture(`shelf:${id}:${key}`, () => draw(shapes));
}

async function draw(shapes: ReturnType<typeof coverArt>): Promise<Buffer> {
  const pics = new Map<string, string>();
  const shown = [...new Set(shapes.flatMap((s) => (s.k === "book" && s.b.coverUrl && isStoredCover(s.b.coverUrl) ? [s.b.coverUrl] : [])))];
  await Promise.all(
    shown.map(async (k) => {
      const file = await readCover(`${k}-256.webp`);
      const jpg = file && (await sharp(file).jpeg({ quality: 85 }).toBuffer().catch(() => null));
      if (jpg) pics.set(k, `data:image/jpeg;base64,${jpg.toString("base64")}`);
    }),
  );
  const back = shapes.find((s) => s.k === "book" && s.blur);
  const file = back?.k === "book" && back.b.coverUrl && isStoredCover(back.b.coverUrl) ? await readCover(`${back.b.coverUrl}-128.webp`) : null;
  const blurred = file && (await sharp(file).resize(120, 180, { fit: "fill" }).blur(5).jpeg().toBuffer().catch(() => null));
  const soft = blurred ? `data:image/jpeg;base64,${blurred.toString("base64")}` : null;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${ART_W} ${(H * ART_W) / W}">${toSvg(shapes, "p", { href: (b) => pics.get(b.coverUrl ?? "") ?? null, words: false, soft })}</svg>`;
  return sharp(Buffer.from(svg), { unlimited: true }).resize(W, H).composite([await corner()]).jpeg({ quality: 84 }).toBuffer();
}
