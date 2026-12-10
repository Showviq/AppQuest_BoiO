"use client";

import { Headphones, Star } from "lucide-react";
import Link from "next/link";
import { useLang, useNum, useT } from "@/components/i18n";
import { audioHref } from "@/lib/links";
import { fmtDuration, getAudiobook, getNarrator, relationLabel, totalSecs } from "@/lib/mock/audio";

/** A recording in a list: narrator, kind, length, rating. Used here and on the book page. */
export function AudioRow({ audioId }: { audioId: string }) {
  const t = useT();
  const n = useNum();
  const { lang } = useLang();
  const ab = getAudiobook(audioId);
  if (!ab) return null;
  const narrator = getNarrator(ab.narrator);
  return (
    <Link href={audioHref(ab.id)} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-3 hover:bg-surface-2">
      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-forest-soft text-forest" aria-hidden>
        <Headphones size={20} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{narrator?.name}</span>
        <span className="block truncate text-sm text-ink-soft">
          {t(...relationLabel[ab.relation])} · {fmtDuration(totalSecs(ab), lang)} · {ab.label}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-1 text-sm tabular-nums text-ink-soft">
        <Star size={13} className="text-gold" fill="currentColor" strokeWidth={0} aria-hidden /> {n(ab.ratingAvg)}
      </span>
    </Link>
  );
}
