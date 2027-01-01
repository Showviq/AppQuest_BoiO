import "server-only";
import { opendir, stat, unlink } from "node:fs/promises";
import path from "node:path";

const DIR = path.join(process.cwd(), process.env.NEXT_DIST_DIR || ".next", "cache", "fetch-cache");
const KEEP_MS = 2 * 24 * 60 * 60_000;

/**
 * Deletes what the page cache holds from before yesterday. Its keys carry the day, the snapshot and the last edit
 * (server/catalog/db.ts pageCached), so old files are never read again, and Next never deletes them: a crawler
 * could fill the disk PostgreSQL writes to. One file at a time: nobody waits for it.
 */
export async function sweepPageCache(): Promise<number> {
  let gone = 0;
  try {
    for await (const f of await opendir(DIR)) {
      if (!f.isFile() || !/^[0-9a-f]{64}$/.test(f.name)) continue;
      const file = path.join(DIR, f.name);
      const s = await stat(file).catch(() => null);
      if (s && Date.now() - s.mtimeMs > KEEP_MS && (await unlink(file).then(() => true, () => false))) gone++;
    }
  } catch {} // no cache yet
  return gone;
}
