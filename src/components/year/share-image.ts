// Year in Books share image, drawn in the browser (D-028).
// Why not the server image (/year/[year]/card)? Its renderer (satori) cannot shape Bangla: vowel
// signs and conjuncts come out broken even with a Bangla font. The browser's canvas shapes Bangla
// correctly and already has the app's fonts (Hind Siliguri, Tiro Bangla, Bricolage) loaded, so the
// image follows the reader's language. The server route stays as the English link preview.

import { bnDigits, groupNum, monthName, type DateLang } from "@/lib/dates";
import type { Book } from "@/lib/mock-data";
import type { YearReview } from "./data";

export type ShareFormat = "story" | "square";

const C = { night: "#0e161d", deep: "#080d12", indigo: "#1f3b4d", lime: "#dccb68", rose: "#ff7aa2", marigold: "#ffc24b", teal: "#4fd8c4", cream: "#eef0e8" };

export type Fonts = { ui: string; display: string; book: string };

export function fontFamilies(): Fonts {
  const css = getComputedStyle(document.body);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  // Bangla digits come from the digits-only face first (see app/layout.tsx), letters from Hind Siliguri.
  const ui = `${v("--font-digits", "sans-serif")}, ${v("--font-ui", "sans-serif")}`;
  return {
    ui,
    // Bricolage has no Bangla glyphs; Bangla text falls through to the stack above.
    display: `${v("--font-display-face", "sans-serif")}, ${ui}`,
    book: v("--font-book", "serif"),
  };
}

const L = (lang: DateLang, en: string, bn: string) => (lang === "bn" ? bn : en);
const num = (n: number, lang: DateLang) => groupNum(n, lang);
const yearStr = (y: number, lang: DateLang) => (lang === "bn" ? bnDigits(y) : String(y));
const titleOf = (b: Book, lang: DateLang) => (lang === "bn" ? b.title : b.lang === "bn" ? b.titleAlt : b.title);
const authorOf = (b: Book, lang: DateLang) => (lang === "bn" ? b.author : b.lang === "bn" ? b.authorAlt : b.author);
const month = (year: number, m: number, lang: DateLang, width: "short" | "long") => monthName(Date.UTC(year, m, 15), lang, width);

export function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/** Shorten text with "…" so it fits maxW at the current font. */
export function fit(ctx: CanvasRenderingContext2D, text: string, maxW: number) {
  if (ctx.measureText(text).width <= maxW) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxW) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}

/** Wrap text into at most `lines` lines within maxW. */
export function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number, lines: number) {
  const words = text.split(/\s+/);
  const out: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(next).width <= maxW || !cur) cur = next;
    else {
      out.push(cur);
      cur = w;
    }
  }
  if (cur) out.push(cur);
  if (out.length > lines) {
    const kept = out.slice(0, lines);
    kept[lines - 1] = fit(ctx, `${kept[lines - 1]} ${out.slice(lines).join(" ")}`, maxW);
    return kept;
  }
  return out;
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

export function background(ctx: CanvasRenderingContext2D, W: number, H: number) {
  ctx.fillStyle = C.deep;
  ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(W * 0.85, 0, 0, W * 0.85, 0, Math.max(W, H) * 1.05);
  g.addColorStop(0, C.indigo);
  g.addColorStop(0.45, C.night);
  g.addColorStop(1, C.deep);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

export function cover(ctx: CanvasRenderingContext2D, b: Book, x: number, y: number, w: number, angle: number, f: Fonts, lang: DateLang) {
  const h = Math.round(w * 1.5);
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate((angle * Math.PI) / 180);
  ctx.translate(-w / 2, -h / 2);
  ctx.shadowColor = "rgba(0,0,0,.55)";
  ctx.shadowBlur = 30;
  ctx.shadowOffsetY = 16;
  ctx.fillStyle = b.cover.bg;
  roundRect(ctx, 0, 0, w, h, 10);
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.fillStyle = "rgba(0,0,0,.18)";
  ctx.fillRect(0, 0, Math.max(4, Math.round(w / 22)), h);
  const pad = Math.round(w / 10);
  ctx.fillStyle = b.cover.fg;
  ctx.textBaseline = "top";
  ctx.font = `${Math.round(w / 7.5)}px ${f.book}`;
  wrap(ctx, titleOf(b, lang), w - pad * 2, 3).forEach((line, i) => ctx.fillText(line, pad, pad + i * Math.round(w / 6)));
  ctx.globalAlpha = 0.8;
  ctx.font = `${Math.round(w / 12)}px ${f.ui}`;
  ctx.textBaseline = "bottom";
  ctx.fillText(fit(ctx, authorOf(b, lang), w - pad * 2), pad, h - pad);
  ctx.restore();
}

/** Small uppercase-ish label: spaced letters in English, plain in Bangla (no case, no tracking). */
export function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, f: Fonts, lang: DateLang, color = C.cream, alpha = 0.75) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.font = `${lang === "bn" ? 600 : 500} ${lang === "bn" ? Math.round(size * 1.15) : size}px ${f.ui}`;
  if (lang === "en") ctx.letterSpacing = `${Math.round(size * 0.16)}px`;
  ctx.fillText(lang === "en" ? text.toUpperCase() : text, x, y);
  ctx.restore();
}

function months(ctx: CanvasRenderingContext2D, r: YearReview, x: number, bottom: number, h: number, barW: number, gap: number, f: Fonts, lang: DateLang) {
  const max = Math.max(...r.monthly, 1);
  r.monthly.forEach((v, m) => {
    const bh = Math.max(6, Math.round((v / max) * h));
    const bx = x + m * (barW + gap);
    ctx.fillStyle = m === r.busiestMonth ? C.lime : "rgba(246,241,223,.22)";
    roundRect(ctx, bx, bottom - 34 - bh, barW, bh, 6);
    ctx.fill();
    ctx.save();
    ctx.globalAlpha = m === r.busiestMonth ? 1 : 0.55;
    ctx.fillStyle = C.cream;
    ctx.font = `500 20px ${f.ui}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    // Bangla month names don't shorten to one letter, so only the busiest month is named there.
    if (lang === "en") ctx.fillText(month(r.year, m, "en", "short")[0], bx + barW / 2, bottom);
    else if (m === r.busiestMonth) ctx.fillText(month(r.year, m, "bn", "short"), bx + barW / 2, bottom);
    ctx.restore();
  });
  return 12 * barW + 11 * gap;
}

function pill(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, f: Fonts) {
  ctx.save();
  ctx.font = `700 ${size}px ${f.ui}`;
  const w = ctx.measureText(text).width + size * 1.3;
  const h = size * 1.75;
  ctx.fillStyle = C.lime;
  roundRect(ctx, x, y, w, h, h / 2);
  ctx.fill();
  ctx.fillStyle = C.night;
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + size * 0.65, y + h / 2 + size * 0.04);
  ctx.restore();
}

function statBlock(ctx: CanvasRenderingContext2D, value: string, name: string, x: number, y: number, size: number, color: string, f: Fonts, lang: DateLang) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.textBaseline = "alphabetic";
  ctx.font = `800 ${size}px ${lang === "bn" ? f.ui : f.display}`;
  if (lang === "en") ctx.letterSpacing = `${-Math.round(size * 0.04)}px`;
  ctx.fillText(value, x, y + size * 0.85);
  ctx.restore();
  label(ctx, name, x, y + size * 0.85 + size * 0.3, Math.round(size * 0.22), f, lang);
}

function row(ctx: CanvasRenderingContext2D, k: string, v: string, x: number, y: number, w: number, accent: string, f: Fonts, lang: DateLang) {
  ctx.fillStyle = "rgba(246,241,223,.14)";
  ctx.fillRect(x, y, w, 2);
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(x + 8, y + 46, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.textBaseline = "middle";
  label(ctx, k, x + 34, y + 46, 30, f, lang, C.cream, 0.7);
  ctx.save();
  ctx.fillStyle = C.cream;
  ctx.font = `600 40px ${f.ui}`;
  ctx.textAlign = "right";
  ctx.fillText(fit(ctx, v, 600), x + w, y + 46);
  ctx.restore();
  ctx.textBaseline = "alphabetic";
}

function drawStory(ctx: CanvasRenderingContext2D, r: YearReview, logo: HTMLImageElement, f: Fonts, lang: DateLang) {
  const W = 1080, H = 1920, PX = 84;
  background(ctx, W, H);
  ctx.drawImage(logo, PX, 70, 176, 110);
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  label(ctx, L(lang, "Year in Books", "বইয়ের বছর"), W - PX, 125, 28, f, lang, C.lime, 1);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";

  ctx.fillStyle = C.cream;
  ctx.globalAlpha = 0.85;
  ctx.font = `600 54px ${f.ui}`;
  ctx.fillText(L(lang, "My", "আমার"), PX, 290);
  ctx.globalAlpha = 1;
  ctx.fillStyle = C.lime;
  ctx.font = `800 220px ${lang === "bn" ? f.ui : f.display}`;
  if (lang === "en") ctx.letterSpacing = "-12px";
  ctx.fillText(yearStr(r.year, lang), PX - 6, 490);
  ctx.letterSpacing = "0px";
  ctx.fillStyle = C.cream;
  ctx.globalAlpha = 0.85;
  ctx.font = `600 54px ${f.ui}`;
  ctx.fillText(L(lang, "in books", "বইয়ে বইয়ে"), PX, 570);
  ctx.globalAlpha = 1;

  const covers = r.shelf.slice(0, 5);
  covers.forEach((b, k) => cover(ctx, b, PX + k * 174, 640 + Math.abs(k - 2) * 12, 210, (k - 2) * 4, f, lang));

  statBlock(ctx, num(r.booksRead, lang), L(lang, "books", "বই"), PX, 1020, 130, C.lime, f, lang);
  statBlock(ctx, num(r.pages, lang), L(lang, "pages", "পাতা"), 560, 1020, 130, C.marigold, f, lang);

  const rowsY = 1240;
  const longest = `${titleOf(r.longest, lang)} · ${lang === "bn" ? bnDigits(r.longest.pages) : r.longest.pages}${L(lang, "p", " পাতা")}`;
  row(ctx, L(lang, "Top genre", "প্রিয় ধরন"), L(lang, r.topGenre.en, r.topGenre.bn), PX, rowsY, W - PX * 2, C.rose, f, lang);
  row(ctx, L(lang, "Favourite author", "প্রিয় লেখক"), L(lang, r.favouriteAuthor.en, r.favouriteAuthor.bn), PX, rowsY + 92, W - PX * 2, C.teal, f, lang);
  row(ctx, L(lang, "Longest book", "সবচেয়ে বড় বই"), longest, PX, rowsY + 184, W - PX * 2, C.marigold, f, lang);
  row(ctx, L(lang, "Busiest month", "সবচেয়ে বেশি পড়া মাস"), month(r.year, r.busiestMonth, lang, "long"), PX, rowsY + 276, W - PX * 2, C.lime, f, lang);

  label(ctx, L(lang, "Reader type", "পাঠকের ধরন"), PX, 1640, 26, f, lang, C.cream, 0.7);
  pill(ctx, L(lang, r.readerType.en, r.readerType.bn), PX, 1666, 44, f);
  const barW = 22, gap = 10;
  months(ctx, r, W - PX - (12 * barW + 11 * gap), 1750, 110, barW, gap, f, lang);

  ctx.textAlign = "center";
  label(ctx, L(lang, "Read with me on Boi-O", "Boi-O-তে আমার সঙ্গে পড়ুন"), W / 2, 1850, 26, f, lang, C.cream, 0.6);
  ctx.textAlign = "left";
}

function drawSquare(ctx: CanvasRenderingContext2D, r: YearReview, logo: HTMLImageElement, f: Fonts, lang: DateLang) {
  const W = 1080, P = 72;
  background(ctx, W, W);
  ctx.drawImage(logo, P, P, 150, 94);
  label(ctx, L(lang, "Year in Books", "বইয়ের বছর"), P, 230, 24, f, lang, C.lime, 1);
  ctx.fillStyle = C.lime;
  ctx.font = `800 200px ${lang === "bn" ? f.ui : f.display}`;
  if (lang === "en") ctx.letterSpacing = "-10px";
  ctx.fillText(yearStr(r.year, lang), P - 6, 410);
  ctx.letterSpacing = "0px";

  statBlock(ctx, num(r.booksRead, lang), L(lang, "books", "বই"), P, 460, 110, C.cream, f, lang);
  statBlock(ctx, num(r.pages, lang), L(lang, "pages", "পাতা"), P + 270, 460, 110, C.marigold, f, lang);

  const line = (k: string, v: string, y: number) => {
    ctx.save();
    ctx.font = `500 32px ${f.ui}`;
    ctx.fillStyle = C.cream;
    ctx.globalAlpha = 0.6;
    ctx.fillText(k, P, y);
    const kw = ctx.measureText(k).width + 14;
    ctx.globalAlpha = 1;
    ctx.font = `600 32px ${f.ui}`;
    ctx.fillText(fit(ctx, v, 520 - kw), P + kw, y);
    ctx.restore();
  };
  line(L(lang, "Top genre", "প্রিয় ধরন"), L(lang, r.topGenre.en, r.topGenre.bn), 790);
  line(L(lang, "Favourite", "প্রিয় লেখক"), L(lang, r.favouriteAuthor.en, r.favouriteAuthor.bn), 840);
  pill(ctx, L(lang, r.readerType.en, r.readerType.bn), P, 880, 34, f);

  const shelf = r.shelf.slice(0, 4);
  shelf.forEach((b, i) => {
    const rowI = Math.floor(i / 2), col = i % 2;
    cover(ctx, b, 620 + col * 204, P + rowI * 296, 180, (rowI + col) % 2 ? 3 : -3, f, lang);
  });
  ctx.textAlign = "right";
  label(ctx, L(lang, "Read with me on Boi-O", "Boi-O-তে আমার সঙ্গে পড়ুন"), W - P, W - P, 22, f, lang, C.cream, 0.6);
  ctx.textAlign = "left";
}

/** Draw the share image and return it as a PNG blob. */
export async function makeShareImage(r: YearReview, format: ShareFormat, lang: DateLang): Promise<Blob> {
  const f = fontFamilies();
  const sample = lang === "bn" ? "আমার বইয়ের বছর ০১২৩৪৫৬৭৮৯ ক্ষ ি" : "My Year in Books 0123456789";
  await Promise.all(
    [`500 40px ${f.ui}`, `600 40px ${f.ui}`, `700 40px ${f.ui}`, `800 40px ${f.display}`, `40px ${f.book}`].map((font) =>
      document.fonts.load(font, sample).catch(() => []),
    ),
  );
  await document.fonts.ready;
  const logo = await loadImage("/brand/logo-cream.png");

  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = format === "story" ? 1920 : 1080;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas not available");
  if (format === "story") drawStory(ctx, r, logo, f, lang);
  else drawSquare(ctx, r, logo, f, lang);

  return new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob failed"))), "image/png"));
}
