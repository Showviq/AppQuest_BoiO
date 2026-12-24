import { useId } from "react";
import type { Pattern } from "@/lib/publisher-page";

/** One repeat of each pattern: its size and the drawing. */
const TILES: Record<Pattern, [w: number, h: number, art: React.ReactNode]> = {
  stitch: [28, 16, <path key="p" d="M2 4h9M17 4h9M-5 12h9M10 12h9M24 12h9" strokeWidth="2" />],
  jamdani: [32, 32, <path key="p" d="M16 3L22 9L16 15L10 9ZM16 6.5v5M13.5 9h5M0 19L6 25L0 31M32 19L26 25L32 31M0 22.5v5M32 22.5v5" />],
  alpona: [
    52,
    52,
    <g key="p" transform="translate(26 26)">
      <circle r="3" />
      <circle r="21" strokeDasharray="1 4" />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((d) => (
        <path key={d} d="M0 -5C5 -9 5 -13 0 -17C-5 -13 -5 -9 0 -5" transform={`rotate(${d})`} />
      ))}
    </g>,
  ],
  kalka: [
    44,
    48,
    <g key="p">
      <path d="M13 3C24 7 26 24 17 33C11 39 2 36 1 28C0 21 7 17 12 20C16 23 15 28 11 28" />
      <circle cx="34" cy="12" r="1.6" />
      <circle cx="34" cy="36" r="1.6" />
    </g>,
  ],
  waves: [40, 16, <path key="p" d="M0 5Q10 -3 20 5T40 5M0 13Q10 5 20 13T40 13" />],
};

/** A repeating pattern in the current colour, filling its box. */
export function PatternFill({ pattern, className = "" }: { pattern: Pattern; className?: string }) {
  const id = useId();
  const [w, h, art] = TILES[pattern];
  return (
    <svg width="100%" height="100%" aria-hidden className={className}>
      <defs>
        <pattern id={id} width={w} height={h} patternUnits="userSpaceOnUse">
          <g fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
            {art}
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}
