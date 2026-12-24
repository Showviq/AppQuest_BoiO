import "server-only";
import sharp from "sharp";
import { type SpineColours, coverPalette } from "@/lib/cover-palette";
import { isStoredCover } from "@/lib/cover-src";
import { readCover } from "@/server/covers";
import { db } from "@/server/db";

export const MAX_COLOUR_KEYS = 200;
const AT_ONCE = 6;

/** Spine colours by cover key: from ops.cover_colour, worked out (once per cover, ever) when missing. */
export async function coverColours(asked: string[]): Promise<Record<string, SpineColours>> {
  const keys = [...new Set(asked.filter(isStoredCover))].slice(0, MAX_COLOUR_KEYS);
  if (!keys.length) return {};
  const rows = await db.selectFrom("ops.cover_colour").select(["cover_key", "bg", "accent", "fg"]).where("cover_key", "in", keys).execute();
  const out: Record<string, SpineColours> = Object.fromEntries(rows.map((r) => [r.cover_key, { bg: r.bg, accent: r.accent, fg: r.fg }]));
  const missing = keys.filter((k) => !out[k]);
  const fresh: ({ cover_key: string } & SpineColours)[] = [];
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (let k = missing.pop(); k; k = missing.pop()) {
        const file = await readCover(`${k}-128.webp`);
        const px = file && (await sharp(file).resize(48, 72, { fit: "fill" }).removeAlpha().toColourspace("srgb").raw().toBuffer().catch(() => null));
        if (px) fresh.push({ cover_key: k, ...coverPalette(px) });
      }
    }),
  );
  for (const { cover_key, ...c } of fresh) out[cover_key] = c;
  if (fresh.length) await db.insertInto("ops.cover_colour").values(fresh).onConflict((oc) => oc.doNothing()).execute();
  return out;
}
