// Here and not beside the cover it colours: the server builds books too, and must not load a screen component for a colour.

/** The generated cover's cloth colour for a work: always the same one. */
export const clothFor = (id: string) => PALETTE[hash(id) % PALETTE.length];

// Mela Kantha cloth colours; a work always gets the same one.
export const PALETTE = [
  { bg: "#1f3d2b", fg: "#e7d29a" },
  { bg: "#2c5866", fg: "#e9f0ea" },
  { bg: "#3b2a4a", fg: "#efe3c8" },
  { bg: "#3e6fa3", fg: "#f2f2ea" },
  { bg: "#4a3b2a", fg: "#ecdcbc" },
  { bg: "#56713f", fg: "#f4ecd2" },
  { bg: "#6d6a3a", fg: "#f6f0d4" },
  { bg: "#2a2b27", fg: "#e6d6ac" },
];

export function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}
