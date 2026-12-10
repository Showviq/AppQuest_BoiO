// Hearts (popularity of reviews and highlights): library.log.heart_count and
// library.highlight.heart_count, one heart per reader per item, never on your own.
// Demo counts are seeded from the id (stable on server and browser); the demo reader's own
// hearts are added on top by the hearts store.

export type HeartKind = "log" | "highlight";

const overrides: Record<string, number> = {
  l1: 128,
  l4: 96,
  r2: 74,
  fh1: 212,
  fh3: 140,
  fh7: 88,
  "my-1": 12,
  "my-3": 5,
};

/** Hearts from other readers (seed). */
export function baseHearts(kind: HeartKind, id: string): number {
  if (id in overrides) return overrides[id];
  let h = kind === "log" ? 7 : 3;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 9973;
  return h % 57;
}

/** Popular rank for Browse: hearts, counting only highlights of the last 30 days fully. */
export function popularScore(hearts: number, created: number, now: number) {
  return now - created <= 30 * 86_400_000 ? hearts : hearts / 4;
}
