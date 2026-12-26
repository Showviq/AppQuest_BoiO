// "I am Himu", as a picture to post: the drawing, the name, the line, and the question for whoever sees it.
// Drawn in the browser, like Year in Books, because its canvas shapes Bangla and the server's renderer can't.

import { fontFamilies, loadImage, roundRect, wrap } from "@/components/year/share-image";
import { type Character, TRAITS, type TraitId, type Two, writerOf } from "@/lib/characters";
import type { DateLang } from "@/lib/dates";
import { PICTURE, type PictureFormat } from "@/lib/picture-format";

const CREAM = "#fdfaf0";

/** The drawing at `size`: some browsers give a drawing without a size of its own none at all. */
async function emblem(id: string, size: number) {
  const svg = await (await fetch(`/characters/${id}.svg`)).text();
  const url = URL.createObjectURL(new Blob([svg.replace("<svg ", `<svg width="${size}" height="${size}" `)], { type: "image/svg+xml" }));
  return loadImage(url).finally(() => URL.revokeObjectURL(url));
}

export async function makeCharacterImage(c: Character, line: Two, traits: TraitId[], format: PictureFormat, lang: DateLang): Promise<Blob> {
  const { w, h } = PICTURE[format];
  const at = lang === "bn" ? 1 : 0;
  const f = fontFamilies();
  const story = format === "story";
  const art = story ? 760 : 410;
  const [logo, drawing] = await Promise.all([
    loadImage("/brand/logo-cream.png"),
    emblem(c.id, art),
    ...[`500 40px ${f.ui}`, `700 40px ${f.ui}`, `40px ${f.book}`].map((font) => document.fonts.load(font, `${lang === "bn" ? c.bn : c.en} ক্ষি`).catch(() => [])),
  ]);

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas not available");
  ctx.fillStyle = c.ground;
  ctx.fillRect(0, 0, w, h);
  const shade = ctx.createLinearGradient(0, 0, 0, h);
  shade.addColorStop(0, "rgb(12 18 24 / 0.42)");
  shade.addColorStop(1, "rgb(12 18 24 / 0.8)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, w, h);
  // The kantha stitch round the edge.
  ctx.strokeStyle = "rgb(253 250 240 / 0.55)";
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  ctx.setLineDash([26, 20]);
  roundRect(ctx, 36, 36, w - 72, h - 72, 44);
  ctx.stroke();
  ctx.setLineDash([]);

  // Everything between the top and the logo, as one block in the middle of the room there is.
  const wide = w - 200;
  const name = c[lang === "bn" ? "bn" : "en"];
  let big = story ? 168 : 132;
  ctx.font = `${big}px ${f.book}`;
  while (big > 72 && ctx.measureText(name).width > wide) ctx.font = `${(big -= 6)}px ${f.book}`;
  const small = 40;
  const said = story ? 58 : 50;
  ctx.font = `${said}px ${f.book}`;
  const lines = wrap(ctx, line[at], wide, 3);
  const block = art + 90 + small + big * 1.3 + small * 1.7 + 40 + lines.length * said * 1.4 + 40 + 84;
  const foot = 190;
  let y = Math.max(80, (h - foot - block) / 2 + 20);

  ctx.save();
  ctx.shadowColor = "rgb(0 0 0 / 0.45)";
  ctx.shadowBlur = 60;
  ctx.shadowOffsetY = 24;
  ctx.fillStyle = c.ground;
  roundRect(ctx, (w - art) / 2, y, art, art, 56);
  ctx.fill();
  ctx.restore();
  ctx.save();
  roundRect(ctx, (w - art) / 2, y, art, art, 56);
  ctx.clip();
  ctx.drawImage(drawing, (w - art) / 2, y, art, art);
  ctx.restore();

  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  const text = (s: string, font: string, alpha = 1) => {
    ctx.fillStyle = CREAM;
    ctx.globalAlpha = alpha;
    ctx.font = font;
    ctx.fillText(s, w / 2, y);
    ctx.globalAlpha = 1;
  };
  y += art + 90;
  text(["I am", "আমি"][at], `500 ${small}px ${f.ui}`, 0.85);
  y += big * 1.12;
  text(name, `${big}px ${f.book}`);
  y += small * 1.7;
  text(writerOf(c)[at], `500 ${small}px ${f.ui}`, 0.85);
  y += 40;
  for (const l of lines) {
    y += said * 1.4;
    text(l, `${said}px ${f.book}`);
  }
  // What we share, as pills.
  y += 50;
  ctx.font = `700 34px ${f.ui}`;
  const pills = traits.map((x) => ({ s: TRAITS[x][at], w: ctx.measureText(TRAITS[x][at]).width + 56 }));
  let x = (w - pills.reduce((n, p) => n + p.w + 18, -18)) / 2;
  ctx.textBaseline = "middle";
  for (const p of pills) {
    ctx.fillStyle = "rgb(253 250 240 / 0.16)";
    roundRect(ctx, x, y, p.w, 68, 34);
    ctx.fill();
    ctx.fillStyle = CREAM;
    ctx.fillText(p.s, x + p.w / 2, y + 36);
    x += p.w + 18;
  }

  ctx.textBaseline = "alphabetic";
  ctx.drawImage(logo, 90, h - 90 - 94, 150, 94);
  ctx.textAlign = "right";
  ctx.font = `700 42px ${f.ui}`;
  ctx.fillText(["Which character are you?", "আপনি কোন চরিত্র?"][at], w - 90, h - 122);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("encode"))), "image/png"));
}
