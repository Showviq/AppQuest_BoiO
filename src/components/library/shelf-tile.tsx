"use client";

import { Lock } from "lucide-react";
import Link from "next/link";
import { useT } from "@/components/i18n";
import { type CoverShelf, ShelfCover } from "@/components/shelf/shelf-cover";

/** Compact list row for a shelf: its cover, name, count, lock if private. */
export function ShelfRow({ shelf, href, countLabel }: { shelf: CoverShelf & { isPublic?: boolean }; href: string; countLabel: string }) {
  const t = useT();
  return (
    <Link href={href} className="card-hover group flex items-center gap-4 rounded-2xl border border-line bg-surface p-2.5 shadow-xs">
      <span className="w-28 shrink-0">
        <ShelfCover shelf={shelf} className="rounded-xl" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-center gap-1.5 font-semibold">
          <span className="truncate underline-offset-4 group-hover:underline">{shelf.name}</span>
          {shelf.isPublic === false && <Lock size={13} className="shrink-0 text-ink-soft" role="img" aria-label={t("Private", "প্রাইভেট")} />}
        </span>
        <span className="text-xs tabular-nums text-ink-soft">{countLabel}</span>
      </span>
    </Link>
  );
}
