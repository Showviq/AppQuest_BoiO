// Two colours and a readable text colour from a cover's pixels, for drawing its spine (D-079).
// Pure: the server feeds it a small RGB image (server/cover-colours.ts).

export type SpineColours = { bg: string; accent: string; fg: string };
type RGB = [number, number, number];

const hex = (c: RGB) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
const lin = (v: number) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
const lum = (c: RGB) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
export const contrast = (a: RGB, b: RGB) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const chroma = (c: RGB) => Math.max(...c) - Math.min(...c);
/** Colour difference that weighs channels roughly as eyes do ("redmean"), 0 to about 765. */
const apart = (a: RGB, b: RGB) => {
  const r = (a[0] + b[0]) / 2;
  const [dr, dg, db] = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  return Math.sqrt((2 + r / 256) * dr * dr + 4 * dg * dg + (2 + (255 - r) / 256) * db * db);
};
const mix = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

const CREAM: RGB = [250, 245, 232];
const INK: RGB = [24, 28, 34];
const READABLE = 4.5;

/** `px`: RGB bytes, 3 per pixel. */
export function coverPalette(px: Uint8Array): SpineColours {
  // Group near colours (16 steps a channel), then join groups that look alike.
  const bins = new Map<number, [number, number, number, number]>();
  for (let i = 0; i + 2 < px.length; i += 3) {
    const k = ((px[i] >> 4) << 8) | ((px[i + 1] >> 4) << 4) | (px[i + 2] >> 4);
    const b = bins.get(k) ?? bins.set(k, [0, 0, 0, 0]).get(k)!;
    b[0] += px[i];
    b[1] += px[i + 1];
    b[2] += px[i + 2];
    b[3]++;
  }
  const total = px.length / 3;
  const groups: { c: RGB; n: number }[] = [];
  for (const [r, g, b, n] of [...bins.values()].sort((a, z) => z[3] - a[3])) {
    const c: RGB = [r / n, g / n, b / n];
    const near = groups.find((x) => apart(x.c, c) < 70);
    if (!near) groups.push({ c, n });
    else {
      near.c = mix(near.c, c, n / (near.n + n));
      near.n += n;
    }
  }
  // Paper white, black and grey fill many covers but make dull spines: colour counts for more.
  const score = (x: { c: RGB; n: number }) => Math.sqrt(x.n / total) * (0.35 + chroma(x.c) / 160);
  const ranked = groups.filter((x) => x.n / total > 0.012).sort((a, z) => score(z) - score(a));
  if (!ranked.length) return { bg: hex(INK), accent: hex(CREAM), fg: hex(CREAM) };
  let bg = ranked[0].c;
  const others = ranked.slice(1).filter((x) => apart(x.c, bg) > 150);
  let accent = others[0]?.c ?? (lum(bg) > 0.3 ? mix(bg, INK, 0.65) : mix(bg, CREAM, 0.7));
  // The colour that covers more of the book is its cloth; the other one trims it. A white page never is.
  const first = others[0];
  if (first && first.n > ranked[0].n * 2.5 && chroma(first.c) > 40) [bg, accent] = [accent, bg];
  // Letters: the trim colour when it reads well, else cream or ink; mid tones move until one of them does.
  let fg = contrast(accent, bg) >= READABLE ? accent : contrast(CREAM, bg) >= contrast(INK, bg) ? CREAM : INK;
  for (let i = 0; i < 12 && contrast(fg, bg) < READABLE; i++) bg = mix(bg, fg === CREAM ? INK : CREAM, 0.08);
  if (contrast(fg, bg) < READABLE) fg = lum(bg) > 0.18 ? INK : CREAM;
  return { bg: hex(bg), accent: hex(accent), fg: hex(fg) };
}
