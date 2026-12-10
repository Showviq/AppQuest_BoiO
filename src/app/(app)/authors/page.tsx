"use client";

import { BadgeCheck, Star } from "lucide-react";
import Link from "next/link";
import { useNum, useT } from "@/components/i18n";
import { Avatar, BackButton, PageTitle } from "@/components/ui";
import { authorRating, popularAuthors } from "@/lib/search";
import { mockAuthorHref } from "@/lib/links";

export default function Authors() {
  const t = useT();
  const n = useNum();
  return (
    <>
      <BackButton />
      <PageTitle>{t("Authors", "লেখক")}</PageTitle>
      <ul className="divide-y divide-line">
        {popularAuthors().map((a) => {
          const r = authorRating(a);
          return (
            <li key={a.id}>
              <Link href={mockAuthorHref(a.id)} className="-mx-2 flex items-center gap-4 rounded-xl px-2 py-3 transition-colors hover:bg-surface-2">
                <Avatar name={a.nameAlt} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1 font-medium">
                    <span className="truncate">{a.name}</span>
                    {a.profile && <BadgeCheck size={15} className="shrink-0 text-forest" role="img" aria-label={t("Verified author", "যাচাই করা লেখক")} />}
                  </span>
                  <span className="block truncate text-sm text-ink-soft">
                    {a.nameAlt} · {n(a.bookIds.length)} {t("books", "বই")}
                  </span>
                </span>
                {r.avg > 0 && (
                  <span className="flex shrink-0 items-center gap-1 text-sm tabular-nums text-ink-soft">
                    <Star size={14} className="text-gold" fill="currentColor" strokeWidth={0} aria-hidden /> {n(r.avg)}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
