import { BookCover } from "@/components/book-cover";
import { useNames } from "@/components/names";
import { ExternalImg } from "@/components/external-media";
import { coverSrc, coverSrcSet } from "@/lib/cover-src";
import type { Book } from "@/lib/mock-data";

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

// Display widths in CSS px per size, for the browser's pick between the 128 and 256 px copies.
const SIZES = { sm: "56px", md: "112px", lg: "160px" };

/** Real cover when we have one (url: our stored copy's key or an outside URL), else the generated cloth cover. */
export function CatalogCover({
  id,
  title,
  author,
  authorEn,
  url,
  size = "md",
  fill = false,
}: {
  id: string;
  title: string;
  /** As the Bangla view shows it; authorEn: the English view (useNames). */
  author: string;
  authorEn?: string | null;
  url?: string | null;
  size?: "sm" | "md" | "lg";
  fill?: boolean;
}) {
  const by = useNames().by({ author, authorAlt: authorEn });
  const book = { id, title, author: by, cover: clothFor(id) } as Book;
  const cloth = <BookCover book={book} size={size} fill={fill} />;
  if (url) {
    const w = fill ? "w-full" : { sm: "w-14", md: "w-28", lg: "w-40" }[size];
    // a cover that fails to load is reported and replaced by the generated cloth cover
    return (
      <ExternalImg
        src={coverSrc(url, size === "sm" ? 128 : 256)}
        srcSet={coverSrcSet(url)}
        sizes={fill ? "(max-width: 640px) 34vw, 160px" : SIZES[size]}
        width={256}
        height={384}
        decoding="async"
        kind="cover"
        entity={{ type: "work", id }}
        fallback={cloth}
        alt={`${title} — ${by}`}
        loading="lazy"
        className={`aspect-[2/3] shrink-0 rounded-md object-cover shadow ${w}`}
      />
    );
  }
  return cloth;
}
