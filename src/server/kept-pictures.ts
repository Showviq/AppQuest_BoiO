import "server-only";

/**
 * Link preview pictures, drawn one at a time and kept: each takes tens of megabytes while it is drawn, and a shared
 * link is asked for by many at once. The key must hold everything the picture shows; who may see it is checked before.
 */
const KEEP = 40; // about 100 KB each
const kept = new Map<string, Promise<Buffer>>();
let last: Promise<unknown> = Promise.resolve();

export function keptPicture(key: string, draw: () => Promise<Buffer>): Promise<Buffer> {
  const have = kept.get(key);
  if (have) {
    kept.delete(key); // most recent last
    kept.set(key, have);
    return have;
  }
  const p = last.then(draw);
  last = p.catch(() => {});
  kept.set(key, p);
  p.catch(() => kept.delete(key));
  if (kept.size > KEEP) kept.delete(kept.keys().next().value!);
  return p;
}
