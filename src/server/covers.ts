import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { coverTakenDown } from "@/server/catalog/db";

// Stored cover copies (D-061) when no CDN is set (NEXT_PUBLIC_COVER_BASE): dev, or a server that keeps
// the files itself. With a CDN set, files missing here come from it: drawing a share image needs covers from our
// own address (a canvas with pictures from another site can't be saved). Names are content hashes, so a file never changes: cached for a year.
const DIR = process.env.COVER_DIR || path.join(process.cwd(), ".data", "covers");
// What readers get (covers serve): a Rokomari cover's watermark-free copy under Rokomari's permission (D-061), else
// ours; a file stored since the last relink comes from DIR.
const SERVE = process.env.COVER_SERVE_DIR || path.join(process.cwd(), ".data", "covers_serve");
const CDN = /^https:\/\//.test(process.env.NEXT_PUBLIC_COVER_BASE ?? "") ? process.env.NEXT_PUBLIC_COVER_BASE!.replace(/\/$/, "") : null;
const NAME = /^[0-9a-f]{2}\/[0-9a-f]{20}-(?:128|256)\.webp$/;

/** One stored cover file ("ab/abcdef…-256.webp"), or null: not stored, or taken down. */
export async function readCover(name: string): Promise<Buffer | null> {
  if (!NAME.test(name)) return null;
  // Taken down for a rights holder (D-078). While the catalog can't answer, covers still show.
  if (await coverTakenDown(name.replace(/-\d+\.webp$/, "")).catch(() => false)) return null;
  const local = await readFile(path.join(SERVE, name)).catch(() => readFile(path.join(DIR, name))).catch(() => null);
  if (local || !CDN) return local;
  const res = await fetch(`${CDN}/${name}`, { signal: AbortSignal.timeout(5000) }).catch(() => null);
  return res?.ok ? Buffer.from(await res.arrayBuffer()) : null;
}
