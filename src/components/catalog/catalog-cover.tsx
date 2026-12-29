import { BookCover, SacredCover } from "@/components/book-cover";
import { useNames } from "@/components/names";
import { ExternalImg } from "@/components/external-media";
import { clothFor } from "@/lib/cloth";
import { coverSrc, coverSrcSet } from "@/lib/cover-src";
import type { Book } from "@/lib/mock-data";
import { isSacredCover } from "@/lib/sacred";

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
  /** As the reader sees it: useNames().title. */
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
  if (isSacredCover(url)) return <SacredCover title={title} url={url} size={size} fill={fill} />;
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
