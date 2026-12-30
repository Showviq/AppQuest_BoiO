"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ExternalImg } from "@/components/external-media";
import { volumeCuts } from "@/components/catalog/work-volumes";
import { useNum, useT } from "@/components/i18n";
import { Button, cn, motionOK } from "@/components/ui";
import { coverSrc } from "@/lib/cover-src";
import { volumeLabel } from "@/lib/editions";
import type { Edition, Work } from "@/server/catalog/db";

/** Covers shown before "Show all", in full rows: two of 4 on a phone, one of 6 when wider. The rest are not in the page, so a book with 70 covers loads like any other. */
const FIRST = 8;
const FIRST_WIDE = 6;

/** The covers of the work's other editions, each picture once. Picking one shows that edition in the header. */
export function EditionCovers({ work, current, href }: { work: Work; current: Edition; href: (e: Edition) => string }) {
  const t = useT();
  const num = useNum();
  const [all, setAll] = useState(false);
  const list = useMemo(() => {
    const seen = new Set([current.cover_url, ...volumeCuts(work, current).flatMap((c) => c.tiles.map((x) => x.ed?.cover_url))]); // the volumes have their covers above
    return work.editions.filter((e) => e.cover_url && !seen.has(e.cover_url) && seen.add(e.cover_url));
  }, [work, current]);
  if (!list.length) return null;
  return (
    <section aria-labelledby="w-covers" className="mt-8">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 id="w-covers" className="font-display text-lg font-semibold tracking-tight">
          {t("Other covers", "অন্য প্রচ্ছদ")}
        </h2>
        <span className="text-sm tabular-nums text-ink-soft">{num(list.length)}</span>
      </div>
      <ul className="grid grid-cols-4 gap-2 sm:grid-cols-6">
        {(all ? list : list.slice(0, FIRST)).map((e, i) => {
          const label = [e.volume && volumeLabel(e.volume, t, num), e.publisher, e.pub_year ? num(e.pub_year) : null].filter(Boolean).join(" · ") || t("Publisher unknown", "প্রকাশক অজানা");
          return (
            <li key={e.id} className={cn("min-w-0", !all && i >= FIRST_WIDE && "sm:hidden")}>
              <Link
                href={href(e)}
                replace
                scroll={false}
                prefetch={false}
                onClick={() => window.scrollTo({ top: 0, behavior: motionOK() ? "smooth" : "auto" })}
                className="block rounded-lg p-1 text-center text-xs text-ink-soft hover:bg-surface-2"
              >
                <ExternalImg
                  src={coverSrc(e.cover_url!, 128)}
                  kind="cover"
                  entity={{ type: "work", id: work.id }}
                  fallback={<span className="block aspect-[2/3] w-full rounded bg-surface-2" />}
                  alt=""
                  width={128}
                  height={192}
                  loading="lazy"
                  decoding="async"
                  className="aspect-[2/3] w-full rounded object-cover shadow-xs"
                />
                <span className="mt-1 line-clamp-2">{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      {list.length > FIRST_WIDE && (
        <Button variant="ghost" size="sm" className={cn("mt-2 w-full", list.length <= FIRST && "hidden sm:inline-flex")} aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? t("Show fewer", "কম দেখুন") : t(`Show all ${num(list.length)}`, `সব ${num(list.length)}টি দেখুন`)}
        </Button>
      )}
    </section>
  );
}
