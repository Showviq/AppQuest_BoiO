import type { SpineColours } from "@/lib/cover-palette";
import type { Book } from "@/lib/mock-data";

// How a book's spine looks: its colours from the cover, its size and trim from the book itself, so the
// same book looks the same on every shelf. Plain numbers, no drawing: any renderer can use them.

export type Spine = SpineColours & {
  /** Length and thickness of the spine, as shares of the longest and thickest book. */
  length: number;
  thick: number;
  /** Which trim: 0 bands near both ends, 1 block at the head, 2 double lines, 3 lines along the edges, 4 one broad band. */
  trim: 0 | 1 | 2 | 3 | 4;
};

/** A pile from the top down: nothing lies on a sacred text, so it comes first. */
export const pileOrder = (pile: Book[]) => [...pile.filter((b) => b.type === "scripture"), ...pile.filter((b) => b.type !== "scripture")];

export function spineOf(b: Pick<Book, "id" | "pages" | "cover">, colours?: SpineColours): Spine {
  let n = 0;
  for (const c of b.id) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  const { bg, fg } = b.cover;
  return {
    ...(colours ?? { bg, accent: fg, fg }),
    length: 0.84 + (n % 17) / 100,
    thick: b.pages ? 0.7 + Math.min(0.3, b.pages / 1500) : 0.78 + ((n >>> 5) % 23) / 100,
    trim: ((n >>> 9) % 5) as Spine["trim"],
  };
}

/** Trim as stripes across the spine: from and to, as shares of its length. */
export const TRIM: Record<Spine["trim"], [from: number, to: number][]> = {
  0: [[0.035, 0.06], [0.94, 0.965]],
  1: [[0, 0.07]],
  2: [[0.03, 0.038], [0.05, 0.058], [0.942, 0.95], [0.962, 0.97]],
  3: [],
  4: [[0.9, 0.96]],
};
