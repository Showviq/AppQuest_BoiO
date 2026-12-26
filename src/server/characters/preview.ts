import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import type { Character } from "@/lib/characters";

// The picture a shared "I am Himu" link shows (1200×630): the drawing on its own colour. No words on it, as
// with a shelf's: chat apps print the title beside it, and server image libraries don't shape Bangla reliably.

const W = 1200;
const H = 630;
const ART = 470;
const file = (...p: string[]) => readFile(path.join(process.cwd(), "public", ...p));

export async function characterPreview(c: Character): Promise<Buffer> {
  const [drawing, logo] = await Promise.all([
    sharp(await file("characters", `${c.id}.svg`), { density: 380 }).resize(ART, ART).png().toBuffer(),
    sharp(await file("brand", "logo-cream.png")).resize({ width: 170 }).png().toBuffer(),
  ]);
  const left = (W - ART) / 2;
  const top = (H - ART) / 2;
  const back = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="${c.ground}"/><rect width="${W}" height="${H}" fill="#0c1218" opacity="0.55"/>
    <rect x="22" y="22" width="${W - 44}" height="${H - 44}" rx="28" fill="none" stroke="#fdfaf0" stroke-opacity="0.55" stroke-width="4" stroke-linecap="round" stroke-dasharray="20 15"/></svg>`;
  const round = `<svg xmlns="http://www.w3.org/2000/svg" width="${ART}" height="${ART}"><rect width="${ART}" height="${ART}" rx="36"/></svg>`;
  const rounded = await sharp(drawing).composite([{ input: Buffer.from(round), blend: "dest-in" }]).png().toBuffer();
  return sharp(Buffer.from(back))
    .composite([
      { input: rounded, left, top },
      { input: logo, left: 62, top: H - 62 - 106 },
    ])
    .jpeg({ quality: 86 })
    .toBuffer();
}
