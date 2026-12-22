// Hearts (popularity of reviews and highlights): library.log.heart_count and
// library.highlight.heart_count, one heart per reader per item, never on your own.
// Pieces (famous poems and stories, catalog.piece; catalog/RULES.md "Pieces") take hearts too, an
// experimental signal of which ones readers care about. Books never do (logs and ratings only).
// TODO(app DB): library.piece_heart (user_id, piece_id, created_at) + library.piece_stats.heart_count
// kept by trigger; until then the demo reader's piece hearts live in this browser like the others.
// Demo counts are seeded from the id (stable on server and browser); the demo reader's own
// hearts are added on top by the hearts store.

export type HeartKind = "log" | "highlight" | "piece";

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

/** Hearts from other readers (seed). None for pieces: they are real works, so no invented numbers. */
export function baseHearts(kind: HeartKind, id: string): number {
  if (kind === "piece") return 0;
  if (id in overrides) return overrides[id];
  let h = kind === "log" ? 7 : 3;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 9973;
  return h % 57;
}

/** Popular rank for Browse: hearts, counting only highlights of the last 30 days fully. */
export function popularScore(hearts: number, created: number, now: number) {
  return now - created <= 30 * 86_400_000 ? hearts : hearts / 4;
}
