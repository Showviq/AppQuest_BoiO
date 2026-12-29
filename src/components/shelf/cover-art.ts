// The art on a shelf's cover (D-079). Each style is one layout: a list of shapes on a sheet 160 wide and
// `h` tall. Three places draw that list: the page (toSvg), the link preview (toSvg on the server) and the
// picture to share (drawArt, on a canvas). So the cover looks the same everywhere.

import type { SpineColours } from "@/lib/cover-palette";
import { coverSrc } from "@/lib/cover-src";
import type { Book } from "@/lib/mock-data";
import type { ShelfCoverStyle } from "@/lib/reader-data";
import { TRIM, pileOrder, spineOf } from "./spine";

export const W = 160;
export const DEFAULT_COLOR = "#2e3192";
const CREAM = "#faf5e8";
const WOOD = "#8a6238";

export type ArtShelf = { name: string; color?: string; coverStyle?: ShelfCoverStyle };
type Box = { x: number; y: number; w: number; h: number; rot?: number; r?: number; o?: number };
export type Shape =
  | ({ k: "rect"; fill: string } & Box)
  /** A cover. arch: cut to a window with a round top. blur: a soft backdrop. */
  | ({ k: "book"; b: Book; arch?: boolean; blur?: boolean; shadow?: boolean } & Box)
  | { k: "text"; t: string; x: number; y: number; size: number; fill: string; font: "book" | "ui"; end?: boolean; mid?: boolean; o?: number }
  | { k: "path"; d: string; stroke: string; width: number; dash?: string; o?: number };

/** Letters that take room: Bangla vowel signs and joiners mostly sit on their consonant. */
const wide = (s: string) => s.replace(/[\p{Mn}\u200c\u200d]/gu, "").length;
const EM = 0.54;

function lines(s: string, size: number, width: number, max: number): string[] {
  const fits = (t: string) => wide(t) * size * EM <= width;
  const out: string[] = [];
  let cur = "";
  for (const word of s.trim().split(/\s+/)) {
    const next = cur ? `${cur} ${word}` : word;
    if (cur && !fits(next)) {
      out.push(cur);
      cur = word;
    } else cur = next;
  }
  if (cur) out.push(cur);
  if (out.length > max) out.splice(max - 1, out.length, out.slice(max - 1).join(" "));
  return out.map((l) => cut(l, size, width));
}
function cut(s: string, size: number, width: number) {
  if (wide(s) * size * EM <= width) return s;
  const parts = [...new Intl.Segmenter("bn", { granularity: "grapheme" }).segment(s)].map((x) => x.segment);
  while (parts.length > 1 && wide(parts.join("")) * size * EM > width - size * 0.6) parts.pop();
  return `${parts.join("").trimEnd()}…`;
}

/** The shelf's name, as big as fits the box, from its top. */
function title(name: string, x: number, y: number, w: number, h: number, big: number, fill: string, mid = false): Shape[] {
  let size = big;
  let ls = lines(name, size, w, 4);
  while (size > 6 && (ls.length * size * 1.22 > h || ls.some((l) => l.endsWith("…")))) {
    size -= 0.5;
    ls = lines(name, size, w, 4);
  }
  const top = y + (h - ls.length * size * 1.22) / 2;
  return ls.map((t, i) => ({ k: "text", t, x: mid ? x + w / 2 : x, y: top + size * 0.95 + i * size * 1.22, size, fill, font: "book", mid }));
}

type Colours = (b: Book) => SpineColours | undefined;

/** A book lying flat, spine towards us. */
function flat(b: Book, colours: Colours, x: number, y: number, w: number, h: number, words = true): Shape[] {
  const s = spineOf(b, colours(b));
  const out: Shape[] = [{ k: "rect", x, y, w, h, r: Math.min(0.7, h * 0.12), fill: s.bg }];
  for (const [a, z] of TRIM[s.trim]) out.push({ k: "rect", x: x + a * w, y, w: (z - a) * w, h, fill: s.accent });
  if (s.trim === 3) out.push({ k: "rect", x, y: y + h * 0.1, w, h: h * 0.07, fill: s.accent }, { k: "rect", x, y: y + h * 0.83, w, h: h * 0.07, fill: s.accent });
  out.push({ k: "rect", x, y: y + h * 0.78, w, h: h * 0.22, r: 0.4, fill: "#000", o: 0.16 }, { k: "rect", x, y, w, h: h * 0.16, r: 0.4, fill: "#fff", o: 0.14 });
  if (words && h > 3.4) out.push({ k: "text", t: cut(b.title, h * 0.52, w * 0.78), x: x + w * 0.1, y: y + h * 0.66, size: h * 0.52, fill: s.fg, font: "book" });
  return out;
}

const shelfBoard = (y: number, thick = 3): Shape[] => [
  { k: "rect", x: 0, y, w: W, h: thick, fill: WOOD },
  { k: "rect", x: 0, y, w: W, h: thick * 0.25, fill: "#fff", o: 0.18 },
  { k: "rect", x: 0, y: y + thick, w: W, h: thick * 0.8, fill: "#000", o: 0.28 },
];

/** Every style but `photo`. `name: false` leaves the shelf's name out, where it is printed next to the art. */
export function coverArt(s: ArtShelf, books: Book[], colours: Colours, h = 90, { name = true } = {}): Shape[] {
  const color = s.color ?? DEFAULT_COLOR;
  const ground: Shape = { k: "rect", x: 0, y: 0, w: W, h, fill: color };
  const style = !books.length ? "plain" : (s.coverStyle ?? "collage");
  const at = (i: number) => books[i % books.length];
  const tall = h > W * 0.8;

  switch (style) {
    case "fan": {
      const list = books.slice(0, 5);
      const mid = (list.length - 1) / 2;
      const w = tall ? 46 : 37;
      const step = Math.min(w * 0.62, (W - w - (tall ? 34 : 14)) / Math.max(1, list.length - 1));
      return [
        ground,
        { k: "rect", x: -20, y: h * 0.72, w: W + 40, h: h, fill: "#000", o: 0.14 },
        ...list
          .map((b, i) => ({ b, i }))
          .sort((a, z) => Math.abs(z.i - mid) - Math.abs(a.i - mid))
          .map(({ b, i }): Shape => ({ k: "book", b, x: W / 2 - w / 2 + (i - mid) * step, y: h / 2 - w * 0.75 + Math.abs(i - mid) ** 1.6 * 2.6, w, h: w * 1.5, rot: (i - mid) * 7, shadow: true, r: 1 })),
      ];
    }
    case "spotlight": {
      const w = tall ? 72 : 45;
      const [cx, cy] = name && !tall ? [38, h / 2] : [W / 2, h / 2];
      return [
        ground,
        { k: "book", b: at(0), x: -30, y: h / 2 - 165, w: 220, h: 330, blur: true },
        { k: "rect", x: 0, y: 0, w: W, h, fill: "#0b1016", o: 0.5 },
        ...(books[2] ? [{ k: "book", b: books[2], x: cx - w / 2 + 11, y: cy - w * 0.7, w: w * 0.92, h: w * 1.38, rot: 11, shadow: true, r: 1 } as Shape] : []),
        ...(books[1] ? [{ k: "book", b: books[1], x: cx - w / 2 + 5, y: cy - w * 0.72, w: w * 0.96, h: w * 1.44, rot: 5, shadow: true, r: 1 } as Shape] : []),
        { k: "book", b: at(0), x: cx - w / 2, y: cy - w * 0.75, w, h: w * 1.5, rot: -2, shadow: true, r: 1 },
        ...(name && !tall ? title(s.name, 80, 12, 72, h - 24, 14, "#fff") : []),
      ];
    }
    case "gallery": {
      // Covers facing out on bookshop ledges, each under its own light.
      const rows = tall ? 3 : books.length > 5 ? 2 : 1;
      const per = rows === 1 ? Math.min(4, books.length) : tall ? 4 : 6;
      const bh = tall ? h / 3 - 14 : rows === 1 ? 56 : 32;
      const w = Math.min(bh / 1.5, (W - 12) / per - 3);
      const out: Shape[] = [ground, { k: "rect", x: 0, y: 0, w: W, h, fill: "#000", o: 0.12 }];
      for (let r = 0; r < rows; r++) {
        const base = rows === 1 ? h - 16 : ((r + 1) * h) / rows - 6.5;
        const row = rows === 1 ? books.slice(0, per) : Array.from({ length: per }, (_, i) => at(r * per + i));
        const gap = (W - row.length * w) / (row.length + 1);
        row.forEach((b, i) => {
          const x = gap + i * (w + gap);
          out.push({ k: "rect", x: x - 2, y: base - w * 1.5 - 3, w: w + 4, h: w * 1.5 + 3, r: 3, fill: "#fff", o: 0.13 }, { k: "book", b, x, y: base - w * 1.5, w, h: w * 1.5, shadow: true, r: 0.6 });
        });
        out.push(...shelfBoard(base, 2.4));
      }
      return out;
    }
    case "arches": {
      // Mosque and mansion windows, with a running kantha stitch around each.
      const n = books.length >= 5 ? 5 : Math.min(3, books.length);
      const rows = tall ? 2 : 1;
      const per = tall ? Math.min(3, n) : n;
      const w = per === 5 ? 25 : tall ? 42 : 36;
      const ah = tall ? h / 2 - 22 : per === 5 ? 58 : 66;
      const gap = (W - per * w) / (per + 1);
      const out: Shape[] = [ground];
      for (let r = 0; r < rows; r++)
        for (let i = 0; i < per; i++) {
          const x = gap + i * (w + gap);
          const y = tall ? 12 + r * (h / 2 - 4) : (h - ah) / 2 + (per === 5 ? Math.abs(i - 2) * 2.5 : 0);
          const [a, o] = [w / 2 + 2, 2];
          out.push(
            { k: "book", b: at(r * per + i), x, y, w, h: ah, arch: true },
            { k: "path", d: `M${x - o} ${y + ah + o}V${y + w / 2}A${a} ${a} 0 0 1 ${x + w + o} ${y + w / 2}V${y + ah + o}Z`, stroke: CREAM, width: 0.55, dash: "2 1.4", o: 0.85 },
          );
        }
      const stitch = (y: number): Shape => ({ k: "path", d: `M0 ${y}H${W}`, stroke: CREAM, width: 0.5, dash: "2 1.4", o: 0.5 });
      return [...out, stitch(5), stitch(h - 5)];
    }
    case "stripes": {
      // The shelf as colours: each book gives its cover's two.
      const list = Array.from({ length: Math.max(6, Math.min(14, books.length)) }, (_, i) => at(i));
      const spines = list.map((b) => spineOf(b, colours(b)));
      const total = spines.reduce((n, x) => n + x.thick, 0);
      let x = 0;
      const out: Shape[] = [];
      for (const sp of spines) {
        const w = (sp.thick / total) * W;
        out.push({ k: "rect", x, y: 0, w: w + 0.3, h, fill: sp.bg }, { k: "rect", x: x + w * 0.7, y: 0, w: w * 0.16, h, fill: sp.accent });
        x += w;
      }
      if (!name) return out;
      return [...out, { k: "rect", x: 26, y: h / 2 - 21, w: 108, h: 42, fill: CREAM, r: 1.5 }, { k: "path", d: `M29 ${h / 2 - 18}h102v36h-102z`, stroke: "#18242c", width: 0.5, dash: "2 1.4", o: 0.6 }, ...title(s.name, 34, h / 2 - 16, 92, 32, 13, "#18242c", true)];
    }
    case "stack": {
      const list = pileOrder(books.slice(0, tall ? 14 : 8));
      const side = name && !tall;
      const [px, pw] = side ? [80, 74] : [22, W - 44];
      const each = Math.min(tall ? 13 : 11, (h - 18) / list.length);
      const out: Shape[] = [ground, { k: "rect", x: 0, y: h - 9, w: W, h: 9, fill: "#000", o: 0.22 }];
      let y = h - 9;
      for (const b of [...list].reverse()) {
        const sp = spineOf(b);
        const th = each * sp.thick;
        const w = pw * sp.length;
        y -= th;
        out.push(...flat(b, colours, px + (pw - w) * (((sp.trim * 37) % 10) / 10), y, w, th));
      }
      return side ? [...out, ...title(s.name, 9, 10, 64, h - 24, 14, "#fff")] : out;
    }
    case "spines": {
      const n = books.length;
      const k = Math.max(1, Math.round(h / 90));
      const [boards, slots, levels] = n <= 9 ? [k, 3, 6] : n <= 28 ? [2 * k, 4, 6] : [3 * k, 5, 6];
      const room = h / boards;
      const slot = (W - 6) / slots;
      const out: Shape[] = [ground, { k: "rect", x: 0, y: 0, w: W, h, fill: "#000", o: 0.2 }];
      let next = 0;
      for (let bo = 0; bo < boards; bo++) {
        const base = (bo + 1) * room - 3.6;
        const inner = room - 9;
        for (let sl = 0; sl < slots; sl++) {
          const x = 3 + sl * slot;
          // One cover faces out on each board, as in a bookshop.
          if (sl === (bo * 2 + 1) % slots) {
            const w = Math.min(slot - 3, inner / 1.5);
            const b = at(next++);
            out.push({ k: "book", b, x: x + (slot - w) / 2, y: base - w * 1.5, w, h: w * 1.5, shadow: true, r: 0.5 });
            continue;
          }
          let y = base;
          // Drawn from the bottom up.
          const pile = pileOrder(Array.from({ length: levels - ((bo + sl) % 2) }, () => at(next++)).reverse()).reverse();
          for (const b of pile) {
            const sp = spineOf(b);
            const th = (inner / levels) * sp.thick;
            const w = (slot - 2.5) * sp.length;
            y -= th;
            out.push(...flat(b, colours, x + (slot - w) / 2, y, w, th));
          }
        }
        out.push(...shelfBoard(base, 2.4));
      }
      return out;
    }
    case "plain": {
      const rings: Shape[] = [14, 22, 30, 38, 46, 54].map((r) => ({ k: "path", d: `M${W - r} 0A${r} ${r} 0 0 0 ${W} ${r}`, stroke: CREAM, width: 0.7, dash: "2.4 1.6", o: 0.4 }));
      return [ground, ...rings, ...(name ? title(s.name, 12, h * 0.36, 118, h * 0.56, 17, "#fff") : [])];
    }
    default: {
      // Collage: a tilted wall of covers past every edge. Few books repeat, so it is never half empty.
      const [cols, w, gap] = tall ? [6, 38, 3.4] : [7, 29, 2.6];
      const [cw, ch] = [w + gap, w * 1.5 + gap];
      const rows = Math.ceil((h * 1.5) / ch) + 1;
      const [sin, cos] = [Math.sin((-9 * Math.PI) / 180), Math.cos((-9 * Math.PI) / 180)];
      const out: Shape[] = [ground];
      for (let r = 0; r < rows; r++)
        for (let c = 0; c < cols; c++) {
          const x = (c - (cols - 1) / 2) * cw;
          const y = (r - (rows - 1) / 2) * ch + (c % 2 ? ch * 0.25 : -ch * 0.12);
          const [px, py] = [W / 2 + x * cos - y * sin, h / 2 + x * sin + y * cos];
          if (px < -w || px > W + w || py < -w || py > h + w) continue;
          out.push({ k: "book", b: at(r * cols + c + r * 2), x: px - w / 2, y: py - w * 0.75, w, h: w * 1.5, rot: -9, shadow: true, r: 0.8 });
        }
      return out;
    }
  }
}

/** Book covers a style can show: no need to load more. */
export const ART_BOOKS = 60;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const f = (n: number) => +n.toFixed(2);
const spin = (b: Box) => (b.rot ? ` transform="rotate(${b.rot} ${f(b.x + b.w / 2)} ${f(b.y + b.h / 2)})"` : "");
const archPath = (b: Box) => `M${f(b.x)} ${f(b.y + b.h)}V${f(b.y + b.w / 2)}A${b.w / 2} ${b.w / 2} 0 0 1 ${f(b.x + b.w)} ${f(b.y + b.w / 2)}V${f(b.y + b.h)}Z`;

/** Words on a book that has no cover picture. */
function cloth(s: Extract<Shape, { k: "book" }>): Extract<Shape, { k: "text" }>[] {
  const size = s.w / 7.5;
  return lines(s.b.title, size, s.w * 0.76, 4).map((t, i) => ({ k: "text", t, x: s.x + s.w * 0.13, y: s.y + s.w * 0.24 + i * size * 1.3, size, fill: s.b.cover.fg, font: "book" }));
}

/**
 * Inside of an <svg viewBox="0 0 160 h">. `id` keeps clip ids apart on one page; `href` gives a cover's
 * picture (null = draw it as cloth); `soft` a backdrop already blurred (librsvg's own blur takes seconds); `words: false` for the server, whose fonts don't shape Bangla.
 */
export function toSvg(shapes: Shape[], id: string, { href = (b: Book, w: number): string | null => (b.coverUrl ? coverSrc(b.coverUrl, w > 34 ? 256 : 128) : null), words = true, soft = null as string | null } = {}): string {
  const text = (s: Extract<Shape, { k: "text" }>) =>
    words ? `<text x="${f(s.x)}" y="${f(s.y)}" font-size="${f(s.size)}" fill="${s.fill}" class="${s.font === "book" ? "font-serif" : "font-sans"}"${s.mid ? ' text-anchor="middle"' : s.end ? ' text-anchor="end"' : ""}${s.o ? ` opacity="${s.o}"` : ""}>${esc(s.t)}</text>` : "";
  return shapes
    .map((s, i) => {
      if (s.k === "text") return text(s);
      if (s.k === "path") return `<path d="${s.d}" fill="none" stroke="${s.stroke}" stroke-width="${s.width}"${s.dash ? ` stroke-dasharray="${s.dash}"` : ""}${s.o ? ` opacity="${s.o}"` : ""}/>`;
      const box = `x="${f(s.x)}" y="${f(s.y)}" width="${f(s.w)}" height="${f(s.h)}"`;
      if (s.k === "rect") return `<rect ${box}${s.r ? ` rx="${f(s.r)}"` : ""} fill="${s.fill}"${s.o ? ` opacity="${s.o}"` : ""}${spin(s)}/>`;
      const src = href(s.b, s.w);
      if (s.blur && soft) return `<image ${box} href="${soft}" preserveAspectRatio="xMidYMid slice"/>`;
      if (s.blur) return src ? `<filter id="${id}b" x="0" y="0" width="1" height="1"><feGaussianBlur stdDeviation="7"/></filter><image ${box} href="${esc(src)}" preserveAspectRatio="xMidYMid slice" filter="url(#${id}b)"/>` : `<rect ${box} fill="${s.b.cover.bg}"/>`;
      const clip = `${id}c${i}`;
      const shape = s.arch ? `<path d="${archPath(s)}"/>` : `<rect ${box} rx="${s.r ?? 0}"/>`;
      return `<g${spin(s)}>${s.shadow ? `<rect x="${f(s.x + s.w * 0.02)}" y="${f(s.y + s.w * 0.04)}" width="${f(s.w)}" height="${f(s.h)}" rx="${s.r ?? 0}" opacity=".32"/>` : ""}<clipPath id="${clip}">${shape}</clipPath><g clip-path="url(#${clip})"><rect ${box} fill="${s.b.cover.bg}"/>${src ? `<image ${box} href="${esc(src)}" preserveAspectRatio="xMidYMid slice"/>` : cloth(s).map(text).join("")}</g></g>`;
    })
    .join("");
}

/** The same shapes on a canvas, `scale` px to a unit. */
export function drawArt(ctx: CanvasRenderingContext2D, shapes: Shape[], scale: number, pics: Map<string, HTMLImageElement>, fonts: { book: string; ui: string }) {
  const text = (s: Extract<Shape, { k: "text" }>) => {
    ctx.globalAlpha = s.o ?? 1;
    ctx.fillStyle = s.fill;
    ctx.font = `${s.size}px ${fonts[s.font]}`;
    ctx.textAlign = s.mid ? "center" : s.end ? "right" : "left";
    ctx.fillText(s.t, s.x, s.y);
  };
  ctx.save();
  ctx.scale(scale, scale);
  ctx.textBaseline = "alphabetic";
  for (const s of shapes) {
    ctx.save();
    if (s.k === "text") text(s);
    else if (s.k === "path") {
      ctx.globalAlpha = s.o ?? 1;
      ctx.strokeStyle = s.stroke;
      ctx.lineWidth = s.width;
      if (s.dash) ctx.setLineDash(s.dash.split(" ").map(Number));
      ctx.stroke(new Path2D(s.d));
    } else {
      if (s.rot) {
        ctx.translate(s.x + s.w / 2, s.y + s.h / 2);
        ctx.rotate((s.rot * Math.PI) / 180);
        ctx.translate(-s.x - s.w / 2, -s.y - s.h / 2);
      }
      const outline = new Path2D();
      if (s.k === "book" && s.arch) outline.addPath(new Path2D(archPath(s)));
      else if (s.r && outline.roundRect) outline.roundRect(s.x, s.y, s.w, s.h, Math.min(s.r, s.w / 2, s.h / 2));
      else outline.rect(s.x, s.y, s.w, s.h);
      if (s.k === "rect") {
        ctx.globalAlpha = s.o ?? 1;
        ctx.fillStyle = s.fill;
        ctx.fill(outline);
      } else {
        if (s.shadow) {
          ctx.shadowColor = "rgba(0,0,0,.45)";
          ctx.shadowBlur = (s.w * scale) / 9;
          ctx.shadowOffsetY = (s.w * scale) / 22;
        }
        ctx.fillStyle = s.b.cover.bg;
        ctx.fill(outline);
        ctx.shadowColor = "transparent";
        ctx.clip(outline);
        let pic: HTMLImageElement | HTMLCanvasElement | undefined = pics.get(s.b.id);
        if (pic) {
          let [pw, ph] = [pic.naturalWidth, pic.naturalHeight];
          if (s.blur) {
            // Shrink, then stretch: a blur that Safari's canvas can do too.
            const small = document.createElement("canvas");
            [small.width, small.height] = [10, 15];
            small.getContext("2d")!.drawImage(pic, 0, 0, 10, 15);
            pic = small;
            [pw, ph] = [10, 15];
          }
          const k = Math.max(s.w / pw, s.h / ph);
          ctx.imageSmoothingQuality = "high";
          ctx.drawImage(pic, s.x + (s.w - pw * k) / 2, s.y + (s.h - ph * k) / 2, pw * k, ph * k);
        } else if (!s.blur) cloth(s).forEach(text);
      }
    }
    ctx.restore();
  }
  ctx.restore();
}
