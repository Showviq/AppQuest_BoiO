"use client";

// Illustrated Classics (চিত্রকথা, D-027): short illustrated retellings. The card shows the
// first scene's art; motion is off under reduced motion (SceneArt handles it).

import Link from "next/link";
import { useT } from "@/components/i18n";
import { useReducedMotion } from "@/components/play/motion";
import { SceneArt } from "@/components/play/scene-art";
import { getBook } from "@/lib/mock-data";
import { type Classic, stories } from "@/lib/mock/fandom";

export const classics = Object.entries(stories) as [string, Classic][];

export function ClassicCard({ id, c, big = false }: { id: string; c: Classic; big?: boolean }) {
  const t = useT();
  const reduced = useReducedMotion();
  const book = getBook(c.bookId);
  return (
    <Link href={`/classics/${id}`} className="card-hover group block overflow-hidden rounded-2xl border border-line bg-surface shadow-xs">
      <div className={big ? "" : "[&>div]:rounded-none"} aria-hidden>
        <SceneArt kind={c.scenes[0].scene} animate={big && !reduced} />
      </div>
      <div className="p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">{book?.title}</p>
        <p className="mt-0.5 font-serif text-xl leading-snug group-hover:text-forest">{t(c.title, c.titleBn ?? c.title)}</p>
        <p className="mt-1 text-sm text-ink-soft">{t(c.blurb, c.blurbBn)}</p>
      </div>
    </Link>
  );
}
