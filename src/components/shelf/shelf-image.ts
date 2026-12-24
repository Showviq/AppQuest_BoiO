// A shelf as a picture to post (D-079): story 1080×1920, post 1080×1350. Drawn in the browser, like
// Year in Books, because its canvas shapes Bangla and the server's image renderer can't. Covers are read
// from our own /covers address (never the CDN's), or the canvas could not be saved.

import { ensureBooks } from "@/components/book-loader";
import { fit, fontFamilies, loadImage, wrap } from "@/components/year/share-image";
import { isStoredCover } from "@/lib/cover-src";
import { type DateLang, bnDigits } from "@/lib/dates";
import { DEFAULT_COLOR, W, coverArt, drawArt } from "./cover-art";
import { type CoverShelf, coverBooks, drawnStyle } from "./shelf-cover";
import { coloursOf, loadColours } from "./spine-colours";

export type ShelfFormat = "story" | "post";
export const SHELF_IMAGE = { story: { w: 1080, h: 1920 }, post: { w: 1080, h: 1350 } } as const;

/** The shelf colour, darker by `f` (0–1). */
function shade(hex: string, f: number) {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v * (1 - f)));
  return `rgb(${c.join(",")})`;
}

export async function makeShelfImage(s: CoverShelf & { owner: string }, format: ShelfFormat, lang: DateLang): Promise<Blob> {
  const f = fontFamilies();
  const { w, h } = SHELF_IMAGE[format];
  const color = s.color ?? DEFAULT_COLOR;
  const style = drawnStyle(s);
  // Tapped before the page finished loading: wait, or the picture keeps plain covers.
  if (style !== "photo") await ensureBooks(s.bookIds);
  const books = style === "photo" ? [] : coverBooks(s);
  await Promise.all(
    [`600 40px ${f.ui}`, `700 40px ${f.ui}`, `40px ${f.book}`].map((font) => document.fonts.load(font, `${s.name} ০১২ক্ষি`).catch(() => [])),
  );
  const pics = new Map<string, HTMLImageElement>();
  const [logo, photo] = await Promise.all([
    loadImage("/brand/logo-cream.png"),
    style === "photo" ? loadImage(s.photo!).catch(() => null) : null,
    loadColours(books),
    ...books.map(async (b) => {
      if (!b.coverUrl || !isStoredCover(b.coverUrl)) return;
      const pic = await loadImage(`/covers/${b.coverUrl}-256.webp`).catch(() => null);
      if (pic) pics.set(b.id, pic);
    }),
  ]);

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas not available");
  ctx.fillStyle = shade(color, 0.45);
  ctx.fillRect(0, 0, w, h);

  // Art on top, words below on the shelf's own colour.
  const art = Math.round(h * (format === "story" ? 0.62 : 0.6));
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, w, art);
  ctx.clip();
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w, art);
  if (photo) {
    const k = Math.max(w / photo.naturalWidth, art / photo.naturalHeight);
    ctx.drawImage(photo, (w - photo.naturalWidth * k) / 2, (art - photo.naturalHeight * k) / 2, photo.naturalWidth * k, photo.naturalHeight * k);
  } else drawArt(ctx, coverArt({ ...s, coverStyle: style }, books, coloursOf, (art * W) / w, { name: false }), w / W, pics, f);
  ctx.restore();
  ctx.textAlign = "left";
  const fade = ctx.createLinearGradient(0, art - 220, 0, art);
  fade.addColorStop(0, "rgba(0,0,0,0)");
  fade.addColorStop(1, shade(color, 0.45));
  ctx.fillStyle = fade;
  ctx.fillRect(0, art - 220, w, 221);

  const pad = 84;
  ctx.fillStyle = "#ffffff";
  ctx.textBaseline = "alphabetic";
  const size = [...s.name].length > 24 ? 84 : 104;
  ctx.font = `${size}px ${f.book}`;
  const lines = wrap(ctx, s.name, w - pad * 2, format === "story" ? 3 : 2);
  let y = art + size;
  for (const line of lines) {
    ctx.fillText(line, pad, y);
    y += size * 1.24;
  }
  const count = s.bookIds.length;
  ctx.globalAlpha = 0.85;
  ctx.font = `600 40px ${f.ui}`;
  ctx.fillText(fit(ctx, lang === "bn" ? `${s.owner} · ${bnDigits(count)}টি বই` : `${s.owner} · ${count} ${count === 1 ? "book" : "books"}`, w - pad * 2), pad, y - size * 0.35);
  ctx.globalAlpha = 1;

  ctx.drawImage(logo, pad, h - pad - 94, 150, 94);
  ctx.globalAlpha = 0.75;
  ctx.textAlign = "right";
  ctx.font = `600 32px ${f.ui}`;
  ctx.fillText(lang === "bn" ? "বাংলা বইয়ের ঘর" : "The home of Bangla books", w - pad, h - pad - 30);

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("encode"))), "image/png"));
}
