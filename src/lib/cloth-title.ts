// The title on a generated cloth cover: letters sized to the title, so a long one stays on the cover.

/** Letters as drawn: a conjunct is about one letter, া and ি about half, ু and ্ nothing. */
const width = (s: string) => {
  const drawn = s.normalize("NFC").replace(/্\p{L}/gu, "").replace(/\p{Mn}/gu, "");
  const signs = drawn.match(/\p{Mc}/gu)?.length ?? 0;
  return drawn.length - signs / 2;
};

const LINE = 1.25; // leading-tight
const LETTER = 0.68; // a letter's width, in letter heights
const ROOM = { across: 70, small: 64 }; // the text column, in % of the cover's width

/**
 * Letter size (in % of the cover's width) and the lines that fit: the largest size at which the longest
 * word fits the column and the whole title fits the height. What still does not fit ends in "…".
 */
export function clothTitle(title: string, small: boolean): { size: number; lines: number } {
  const across = small ? ROOM.small : ROOM.across;
  const down = small ? 118 : 88; // the small cover names no author
  const sizes = small ? [19, 17, 15, 13.5] : [12.5, 11, 9.8, 8.6];
  const words = title.trim().split(/\s+/).map(width);
  for (const size of sizes) {
    const perLine = across / (size * LETTER);
    const lines = Math.floor(down / (size * LINE));
    if (Math.max(...words) > perLine) continue;
    let used = 1;
    let at = 0;
    for (const w of words) {
      if (at && at + 1 + w > perLine) {
        used++;
        at = w;
      } else at += (at ? 1 : 0) + w;
    }
    if (used <= lines) return { size, lines };
  }
  const size = sizes[sizes.length - 1];
  return { size, lines: Math.floor(down / (size * LINE)) };
}
