"use client";

import { MapPin } from "lucide-react";
import Link from "next/link";
import { useNum, useT } from "@/components/i18n";
import { BackButton, PageTitle } from "@/components/ui";
import { publishers } from "@/lib/mock/market";
import { mockPublisherHref } from "@/lib/links";

const k = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));

export default function Publishers() {
  const t = useT();
  const n = useNum();
  return (
    <>
      <BackButton />
      <PageTitle>{t("Publishers", "প্রকাশক")}</PageTitle>
      <ul className="grid gap-3 sm:grid-cols-2">
        {[...publishers]
          .sort((a, b) => b.followers - a.followers)
          .map((p) => (
            <li key={p.id}>
              <Link href={mockPublisherHref(p.id)} className="stitch card-hover flex items-center gap-4 rounded-2xl border border-line bg-surface p-4 shadow-xs">
                <span className="grid size-14 shrink-0 place-items-center rounded-2xl font-serif text-2xl text-white" style={{ background: p.color }} aria-hidden>
                  {[...p.name][0]}
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-serif text-lg">{p.name}</span>
                  <span className="block truncate text-sm text-ink-soft">
                    {p.nameAlt} · {n(k(p.followers))} {t("followers", "ফলোয়ার")}
                  </span>
                  <span className="mt-0.5 flex items-center gap-1 text-xs text-marigold">
                    <MapPin size={12} aria-hidden /> {t(p.stall, n(p.stall.replace(/^Pavilion/, "প্যাভিলিয়ন").replace(/^Stall/, "স্টল")))}
                  </span>
                </span>
              </Link>
            </li>
          ))}
      </ul>
    </>
  );
}
