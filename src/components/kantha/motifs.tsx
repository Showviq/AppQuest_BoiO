// Nakshi kantha motifs (D-018). Decorative only: always aria-hidden, low opacity,
// at most one per section. Colours come from tokens so both themes work.
// Usage: <Lotus className="pointer-events-none absolute -right-20 -top-20 size-64 text-forest opacity-15" />

type P = { className?: string; style?: React.CSSProperties };

const petals = [0, 45, 90, 135, 180, 225, 270, 315];

/** Padma (lotus) medallion. Size with className (size-64 etc.). */
export function Lotus({ className = "", style }: P) {
  return (
    <svg viewBox="-50 -50 100 100" fill="none" stroke="currentColor" strokeWidth={0.8} aria-hidden className={className} style={style}>
      <circle r="47" strokeDasharray="1.5 2.5" />
      <circle r="40" />
      <circle r="9" />
      <circle r="4" strokeDasharray="1 1.5" />
      {petals.map((d) => (
        <ellipse key={d} cx="0" cy="-24" rx="8" ry="14" transform={`rotate(${d})`} />
      ))}
    </svg>
  );
}

/** Kalka (paisley). */
export function Kalka({ className = "", style }: P) {
  return (
    <svg viewBox="0 0 60 80" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden className={className} style={style}>
      <path d="M30 4C52 12 56 46 38 64C26 76 8 70 6 54C4 40 18 32 28 38C36 43 34 54 26 54" />
      <path d="M31 13C45 21 47 43 36 56" strokeDasharray="2 4" />
    </svg>
  );
}

/** Tara (eight-point star). */
export function Tara({ className = "", style }: P) {
  return (
    <svg viewBox="-20 -20 40 40" fill="none" stroke="currentColor" strokeWidth={1} aria-hidden className={className} style={style}>
      <rect x="-12" y="-12" width="24" height="24" />
      <rect x="-12" y="-12" width="24" height="24" transform="rotate(45)" />
      <circle r="4" />
    </svg>
  );
}

/** A row of stitched diamonds, full width. Place at the top edge of a card. */
export function DiamondBorder({ className = "" }: P) {
  return (
    <svg width="100%" height="14" aria-hidden className={className}>
      <defs>
        <pattern id="kantha-diamond" width="14" height="14" patternUnits="userSpaceOnUse">
          <path d="M7 2L12 7L7 12L2 7Z" fill="none" stroke="currentColor" strokeWidth="1.2" />
        </pattern>
      </defs>
      <rect width="100%" height="14" fill="url(#kantha-diamond)" />
    </svg>
  );
}

/** Running stitch line, full width (dashes) or dotted. */
export function StitchLine({ className = "", dotted = false }: P & { dotted?: boolean }) {
  return (
    <svg width="100%" height="4" aria-hidden className={className}>
      <line
        x1="0"
        y1="2"
        x2="100%"
        y2="2"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeDasharray={dotted ? "1 5" : "5 6"}
        strokeLinecap="round"
      />
    </svg>
  );
}
