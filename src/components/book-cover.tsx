import { By, useNames } from "@/components/names";
import { AfterMount } from "@/components/after-mount";
import { clothTitle } from "@/lib/cloth-title";
import { coverSrc, coverSrcSet } from "@/lib/cover-src";
import type { Book } from "@/lib/mock-data";
import { isPlainCover, isSacredCover } from "@/lib/sacred";

const sizes = {
  sm: "rounded-[3px_8px_8px_3px]",
  md: "rounded-[4px_10px_10px_4px]",
  lg: "rounded-[5px_12px_12px_5px]",
};
const widths = { sm: "w-14", md: "w-28", lg: "w-40" };

/**
 * Generated cloth-bound cover: spine edge, title in the book serif, author below.
 * `fill` makes it take its container's width (for grids that must shrink on narrow screens).
 */
export function BookCover({ book, size = "md", fill = false }: { book: Book; size?: keyof typeof sizes; fill?: boolean }) {
  const { by, title } = useNames();
  const cloth = <Cloth book={book} size={size} fill={fill} />;
  if (isSacredCover(book.coverUrl)) return <SacredCover title={title(book)} url={book.coverUrl} size={size} fill={fill} />;
  if (book.coverUrl) {
    const img = (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={coverSrc(book.coverUrl, size === "sm" ? 128 : 256)}
        srcSet={coverSrcSet(book.coverUrl)}
        sizes={fill ? "(max-width: 640px) 34vw, 160px" : { sm: "56px", md: "112px", lg: "160px" }[size]}
        width={256}
        height={384}
        decoding="async"
        alt={`${book.title} — ${by(book)}`}
        loading="lazy"
        className={`aspect-[2/3] shrink-0 rounded-md object-cover shadow ${fill ? "w-full" : widths[size]}`}
      />
    );
    return book.deviceCover ? <AfterMount fallback={cloth}>{img}</AfterMount> : img;
  }
  return cloth;
}

/** A sacred text's cover with its name (none at the smallest size: it stands beside it). */
export function SacredCover({ title, url, size, fill }: { title: string; url: string; size: keyof typeof sizes; fill: boolean }) {
  const letters = title.length <= 10 ? "text-[14cqw]" : title.length <= 16 ? "text-[11.5cqw]" : "text-[10cqw]";
  return (
    <span role="img" aria-label={title} className={`@container relative block aspect-[2/3] shrink-0 overflow-hidden rounded-md shadow ${fill ? "w-full" : widths[size]}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt="" width={256} height={384} loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover" />
      {size !== "sm" && (
        <span className={`absolute flex items-center justify-center text-center ${isPlainCover(url) ? "inset-x-[12%] bottom-[24%] top-[12%]" : "inset-x-[9%] bottom-[15.5%] h-[21%]"}`}>
          <span className={`line-clamp-4 font-serif leading-tight text-[#f3dfb0] [overflow-wrap:anywhere] ${letters}`}>{title}</span>
        </span>
      )}
    </span>
  );
}

/** The generated cloth cover. Letters are sized in % of its width (cqw), so any width shows the same cover. */
function Cloth({ book, size, fill }: { book: Book; size: keyof typeof sizes; fill: boolean }) {
  const { by } = useNames();
  const fit = clothTitle(book.title, size === "sm");
  const title = { fontSize: `${fit.size}cqw`, WebkitLineClamp: fit.lines };
  const titleClass = "line-clamp-3 font-serif leading-tight [overflow-wrap:anywhere]"; // line count: from fit
  return (
    <div
      role="img"
      aria-label={`${book.title} — ${by(book)}`}
      className={`lift @container relative aspect-[2/3] shrink-0 overflow-hidden shadow-[0_6px_14px_-6px_rgba(0,0,0,.45)] ${sizes[size]} ${
        fill ? "w-full" : widths[size]
      }`}
      style={{ background: book.cover.bg, color: book.cover.fg }}
    >
      {/* spine hinge */}
      <span className="absolute inset-y-0 left-[7%] w-px bg-black/25" aria-hidden />
      <span className="absolute inset-y-0 left-[8%] w-px bg-white/15" aria-hidden />
      {/* cloth texture */}
      <span
        className="absolute inset-0 opacity-[.12] mix-blend-overlay"
        style={{
          backgroundImage:
            "repeating-linear-gradient(45deg,#fff 0 1px,transparent 1px 3px),repeating-linear-gradient(-45deg,#000 0 1px,transparent 1px 3px)",
        }}
        aria-hidden
      />
      {size !== "sm" && (
        <div className="relative flex h-full flex-col justify-between gap-1 py-[14%] pl-[18%] pr-[10%]">
          <span className={titleClass} style={title}>{book.title}</span>
          <span className="line-clamp-2 shrink-0 text-[8cqw] leading-snug opacity-80 [overflow-wrap:anywhere]"><By b={book} /></span>
        </div>
      )}
      {size === "sm" && (
        <div className="relative pl-[18%] pr-[14%] pt-[16%]">
          <span className={titleClass} style={title}>{book.title}</span>
        </div>
      )}
    </div>
  );
}
