"use client";

// A YouTube video on a review or a group post (D-082, D-083). Until the reader taps play nothing is asked of YouTube, not even
// a thumbnail: the poster is the book's own cover, or a plain one when a post names no book. The player is the no-cookie one.

import { Play, Youtube } from "lucide-react";
import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import { useT } from "@/components/i18n";
import type { Book } from "@/lib/mock-data";
import { playerSrc } from "@/lib/youtube";

export function ReviewVideo({ id, book, title: about, className = "" }: { id: string; book?: Book; title?: string; className?: string }) {
  const t = useT();
  const [playing, setPlaying] = useState(false);
  const title = book ? t(`YouTube video about ${book.title}`, `${book.title} নিয়ে ইউটিউব ভিডিও`) : `${t("YouTube video", "ইউটিউব ভিডিও")}${about ? `: ${about}` : ""}`;
  const box = `relative block aspect-video w-full overflow-hidden rounded-xl ${className}`;

  if (playing)
    return (
      <iframe
        ref={(el) => el?.focus()}
        src={playerSrc(id)}
        title={title}
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        className={`${box} border-0 bg-black`}
      />
    );
  return (
    <button type="button" onClick={() => setPlaying(true)} aria-label={t(`Play: ${title}`, `চালান: ${title}`)} className={`group bg-black ${box}`}>
      {book ? (
        <>
          <span aria-hidden className="absolute inset-0 grid scale-125 place-items-center opacity-50 blur-xl">
            <BookCover book={book} fill />
          </span>
          <span aria-hidden className="absolute inset-0 grid place-items-center">
            <span className="block w-[29%]">
              <BookCover book={book} fill />
            </span>
          </span>
        </>
      ) : (
        <span aria-hidden className="absolute inset-0 bg-gradient-to-br from-slate-600 to-slate-900" />
      )}
      <span aria-hidden className="absolute inset-0 grid place-items-center bg-black/25 transition-colors group-hover:bg-black/10">
        <span className="grid size-14 place-items-center rounded-full bg-black/75 text-white shadow-lg ring-2 ring-white/80">
          <Play size={24} className="translate-x-0.5 fill-current" />
        </span>
      </span>
      <span aria-hidden className="absolute bottom-2 left-2 flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-xs font-medium text-white">
        <Youtube size={14} /> YouTube
      </span>
    </button>
  );
}

/** The small mark on a review that has a video. */
export function VideoMark() {
  const t = useT();
  const label = t("Has a video", "ভিডিও আছে");
  return (
    <span title={label} className="inline-flex text-ink-soft">
      <Youtube size={16} aria-hidden />
      <span className="sr-only">{label}</span>
    </span>
  );
}
