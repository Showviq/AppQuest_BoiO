// Cover image URLs (D-061). The catalog gives either our stored copy's key ("ab/abcdef…", files
// <key>-128.webp and <key>-256.webp, content-addressed so cached for good) or an outside URL
// (Open Library, until its copy is stored). Stored copies come from NEXT_PUBLIC_COVER_BASE (a CDN)
// or, without one, from this app's /covers route.

const BASE = (process.env.NEXT_PUBLIC_COVER_BASE || "/covers").replace(/\/$/, "");
export const COVER_WIDTHS = [128, 256] as const;
const KEY = /^[0-9a-f]{2}\/[0-9a-f]{20}$/;

/** True for a stored copy's key, false for an outside URL. */
export const isStoredCover = (v: string) => KEY.test(v);

/** The URL of a cover at a width (stored copies only have 128 and 256). */
export function coverSrc(v: string, width: 128 | 256 = 256): string {
  if (isStoredCover(v)) return `${BASE}/${v}-${width}.webp`;
  // Open Library's large size is 5–10x the bytes of the medium one, which is plenty for a thumbnail.
  return v.replace(/^(https:\/\/covers\.openlibrary\.org\/b\/id\/\d+)-L\.jpg$/, "$1-M.jpg");
}

/** srcset for a stored copy (the browser picks by display size and pixel density). */
export function coverSrcSet(v: string): string | undefined {
  return isStoredCover(v) ? COVER_WIDTHS.map((w) => `${coverSrc(v, w)} ${w}w`).join(", ") : undefined;
}
