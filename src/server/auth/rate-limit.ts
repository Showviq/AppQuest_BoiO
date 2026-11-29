import "server-only";

/** In-memory sliding-window limiter (single process, D-010). */

export type Limit = { max: number; windowMs: number };

const g = globalThis as unknown as { __boioHits?: Map<string, number[]> };
const hits = (g.__boioHits ??= new Map<string, number[]>());

/** Counts this attempt; true when the limit was already reached. */
export function limited(key: string, { max, windowMs }: Limit) {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= max) {
    hits.set(key, list);
    return true;
  }
  list.push(now);
  hits.set(key, list);
  return false;
}

export const clearLimit = (key: string) => void hits.delete(key);

export const clientIp = (req: Request) => req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
