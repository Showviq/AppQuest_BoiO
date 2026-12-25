import type { WorkHit } from "@/server/catalog/db";

// A publisher's page as its team sets it up (D-089): two colours, a cover, a logo, and rows of books.

export const PUBLISHER_PAGE = { sections: 8, books: 20, title: 50, note: 120 } as const;
export const PUBLISHER_COVER = { w: 1500, h: 500, maxBytes: 600_000 } as const;
export const PUBLISHER_LOGO = { w: 400, h: 400, maxBytes: 200_000 } as const;
export type PublisherPicture = "cover" | "logo";

/** "books" are chosen by hand; "new" and "popular" fill themselves from the publisher's catalog. */
export type SectionKind = "books" | "new" | "popular";
export type PageSection = {
  id: string;
  kind: SectionKind;
  title: string;
  /** One line under the title: what an offer covers, where. */
  note?: string;
  /** Last day it shows (YYYY-MM-DD), so an offer never outlives itself. */
  until?: string;
  /** Work ids, in order (kind "books"). */
  books: string[];
};
/** Drawn in the second colour behind the name, and as a strip under the last section. */
export type Pattern = "stitch" | "jamdani" | "alpona" | "kalka" | "waves";
export const PATTERNS: { id: Pattern; name: [string, string] }[] = [
  { id: "stitch", name: ["Kantha stitch", "কাঁথা সেলাই"] },
  { id: "jamdani", name: ["Jamdani", "জামদানি"] },
  { id: "alpona", name: ["Alpona", "আলপনা"] },
  { id: "kalka", name: ["Kalka", "কলকা"] },
  { id: "waves", name: ["River", "নদী"] },
];
export const isPattern = (s: unknown): s is Pattern => PATTERNS.some((p) => p.id === s);
export type Colours = { main: string; second: string; pattern?: Pattern; /** The page behind everything; without it Boi-O's own. */ background?: string };
export type PublisherLook = { colours?: Colours; cover?: string; logo?: string };
export type ShownSection = Omit<PageSection, "books"> & { hits: WorkHit[]; ended?: boolean };
/** What the team edits. `version` goes back with a save. */
export type PageDraft = { version: number; admin: boolean; look: PublisherLook; sections: (PageSection & { titles: Record<string, string> })[] };

export const COLOUR_SETS: { name: [string, string]; colours: Colours }[] = [
  { name: ["Night", "রাত"], colours: { main: "#1f3b4d", second: "#d2bc4a" } },
  { name: ["Krishnachura", "কৃষ্ণচূড়া"], colours: { main: "#a32616", second: "#f2a33a" } },
  { name: ["River", "নদী"], colours: { main: "#0f5f73", second: "#7cc5b8" } },
  { name: ["Paddy", "ধানখেত"], colours: { main: "#2f6b2f", second: "#d9c04a" } },
  { name: ["Jamdani", "জামদানি"], colours: { main: "#6b2358", second: "#e59ab8" } },
  { name: ["Terracotta", "পোড়ামাটি"], colours: { main: "#8a4b2a", second: "#e3b283" } },
  { name: ["Monsoon", "বর্ষা"], colours: { main: "#34437a", second: "#8fb0e8" } },
  { name: ["Ink", "কালি"], colours: { main: "#2b2b2b", second: "#c94f3d" } },
];

export const isColour = (s: unknown): s is string => typeof s === "string" && /^#[0-9a-f]{6}$/.test(s);
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a: string, b: string, part: number) =>
  `#${rgb(a).map((x, i) => Math.round(x + (rgb(b)[i] - x) * part).toString(16).padStart(2, "0")).join("")}`;
const light = (hex: string) => {
  const [r, g, b] = rgb(hex).map((x) => (x / 255 <= 0.04045 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string) => {
  const [x, y] = [light(a), light(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
/** Black or white ink, whichever reads better on it. */
export const inkOn = (bg: string) => (contrast(bg, "#ffffff") >= contrast(bg, "#0e161d") ? "#ffffff" : "#0e161d");
/** The colour, moved toward `to` only as far as it needs to be read on all of `on` (WCAG AA for text). */
function readable(hex: string, on: string[], to: string, least = 4.6) {
  for (let p = 0; p <= 1; p += 0.05) {
    const c = mix(hex, to, p);
    if (on.every((bg) => contrast(c, bg) >= least)) return c;
  }
  return to;
}
/** A colour as a background, moved away from its ink where neither black nor white reads on it (mid tones). */
function ground(hex: string, least = 4.6): [bg: string, ink: string] {
  const ink = inkOn(hex);
  return [readable(hex, [ink], ink === "#ffffff" ? "#000000" : "#ffffff", least), ink];
}

const NIGHT = "#0e161d";
/** Boi-O's accents on light and on dark (globals.css). */
const ACCENTS = {
  light: { gold: "#716009", rose: "#b4235a", piece: "#866300", marigold: "#8f5d00", teal: "#0f766e", danger: "#b3261e" },
  dark: { gold: "#dccb68", rose: "#ff7aa2", piece: "#ffd54a", marigold: "#ffc24b", teal: "#4fd8c4", danger: "#ff8a80" },
};
type Page = { grounds: string[]; surface: string; ink: string; tokens: Record<string, string> };

/** `bg` with as much of `colour` in it as its ink allows, `most` at the most. */
function lit(bg: string, colour: string, ink: string, most: number, least: number) {
  for (let p = most; p > 0; p -= 0.04) {
    const c = mix(bg, colour, p);
    if (contrast(c, ink) >= least) return c;
  }
  return bg;
}

/**
 * Every colour a page needs, from its background and the pair that lights it: cards, two inks, lines and accents. Cards are never
 * harder to read on than the background, so what reads on it reads everywhere.
 */
function pageOn(background: string, main: string, second: string): Page {
  const [bg, ink] = ground(background, 6);
  const dark = ink === "#ffffff";
  const away = dark ? "#000000" : "#ffffff";
  const roomy = contrast(bg, ink) >= 12; // pale or near black: cards may step toward the ink, as Boi-O's own do
  const surface = roomy && dark ? mix(bg, ink, 0.05) : mix(bg, away, dark ? 0.25 : 0.5);
  const surface2 = roomy ? mix(bg, ink, 0.09) : mix(bg, away, 0.15);
  // Two glows behind the page: the main colour above, the second below.
  const glow = lit(bg, main, ink, dark ? 0.5 : 0.22, 6);
  const glow2 = lit(bg, second, ink, dark ? 0.16 : 0.24, 6);
  const grounds = [bg, surface, surface2, glow, glow2];
  const accents = Object.fromEntries(Object.entries(ACCENTS[dark ? "dark" : "light"]).map(([k, c]) => [k, readable(c, [...grounds, mix(c, surface, 0.88)], ink)]));
  const tint = (c: string) => readable(mix(c, surface, 0.88), [c], surface);
  return {
    grounds, surface, ink,
    tokens: {
      bg, surface, "surface-2": surface2, ink,
      "ink-soft": readable(mix(ink, bg, 0.32), grounds, ink),
      line: mix(bg, ink, 0.16),
      "line-strong": readable(mix(bg, ink, 0.4), grounds, ink, 3.1),
      ...accents,
      glow, "glow-2": glow2,
      "gold-soft": tint(accents.gold),
      "danger-soft": tint(accents.danger),
      scheme: dark ? "dark" : "light",
    },
  };
}
const BOIO: Record<"l" | "d", Page> = {
  l: { grounds: ["#f4f2ea", "#faf9f3", "#e7e5d8"], surface: "#faf9f3", ink: "#000000", tokens: {} },
  d: { grounds: [NIGHT, "#152029", "#1e2c37"], surface: "#152029", ink: "#ffffff", tokens: {} },
};
/**
 * In the dark theme every background is a night of its own hue: a flat mid-dark colour over a whole page looks
 * muddy, so the base goes deep and the glows carry the colour.
 */
function atNight(bg: string) {
  if (inkOn(bg) === "#ffffff") return mix(bg, "#0b1014", light(bg) > 0.012 ? 0.62 : 0.25);
  const c = [1, 3, 5].map((i) => parseInt(bg.slice(i, i + 2), 16));
  const [lo, hi] = [Math.min(...c), Math.max(...c)];
  if (hi - lo < 6) return NIGHT; // a grey or white has no hue to keep
  // The hue at full strength, then most of the way to black.
  const hue = "#" + c.map((x) => Math.round(((x - lo) / (hi - lo)) * 255).toString(16).padStart(2, "0")).join("");
  return mix(hue, "#14171a", 0.9);
}

/** Backgrounds that go with a pair: a tint of each colour, and a deep shade of the main one. */
export const backgroundsFor = ({ main, second }: Colours) => [mix(main, "#fffdf6", 0.9), mix(second, "#fffdf6", 0.78), mix(main, "#0b1014", 0.7)];

/**
 * The page's CSS variables for both themes (.pub-theme and .pub-ground in globals.css). Any colours work:
 * what is used as text or under text is moved until it reads, so a publisher can't make a page nobody can read.
 */
export function themeVars({ main, second, background }: Colours): Record<string, string> {
  const [band, ink] = ground(main);
  const [label, labelInk] = ground(second);
  const vars: Record<string, string> = { "--pub-main": band, "--pub-main-2": lit(band, second, ink, 0.45, 4.6), "--pub-ink": ink, "--pub-second": label, "--pub-second-ink": labelInk };
  for (const k of ["l", "d"] as const) {
    const page = background ? pageOn(k === "l" ? background : atNight(background), main, second) : BOIO[k];
    const soft = mix(main, page.surface, 0.86);
    const text = readable(main, [...page.grounds, soft], page.ink);
    Object.assign(vars, { [`--pub-${k}`]: text, [`--pub-${k}-on`]: inkOn(text), [`--pub-${k}-soft`]: readable(soft, [text], page.surface) });
    for (const [name, v] of Object.entries(page.tokens)) vars[`--pub-${k}-${name}`] = v;
  }
  return vars;
}
