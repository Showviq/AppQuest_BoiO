"use client";

import { Clock, Newspaper } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useNum, useT } from "@/components/i18n";
import { BackButton, Button, Chip, EmptyState, PageTitle, Rail } from "@/components/ui";
import { useTerm } from "@/lib/i18n-terms";
import { articles } from "@/lib/mock/magazine";

const sections = ["Essays", "Interviews", "Lists", "Fair diary"] as const;

export default function Magazine() {
  const [sec, setSec] = useState<string | null>(null);
  const t = useT();
  const n = useNum();
  const term = useTerm();
  const [cover, ...rest] = articles;
  const list = rest.filter((a) => !sec || a.section === sec);

  return (
    <>
      <BackButton href="/more" />
      <PageTitle>{t("Magazine", "ম্যাগাজিন")}</PageTitle>

      <Link href={`/magazine/${cover.id}`} className="card-hover block overflow-hidden rounded-3xl shadow-sm" style={{ background: cover.tint }}>
        <div className="px-5 pb-6 pt-16 text-[#f3eedd]">
          <p className="text-xs font-medium uppercase tracking-widest">{t("Cover story", "প্রচ্ছদ")} · {term(cover.section)}</p>
          <h2 className="mt-2 break-words font-serif text-3xl leading-tight">{t(cover.title, cover.titleBn ?? cover.title)}</h2>
          <p className="mt-2">{t(cover.dek, cover.dekBn ?? cover.dek)}</p>
          <p className="mt-4 flex items-center gap-1 text-sm">
            <Clock size={14} aria-hidden /> {t(`${cover.minutes} min`, `${n(cover.minutes)} মিনিট`)}
          </p>
        </div>
      </Link>

      <Rail as="div" className="mt-8 gap-2" role="group" label={t("Sections", "বিভাগ")}>
        {sections.map((s) => (
          <Chip key={s} active={sec === s} onClick={() => setSec(sec === s ? null : s)}>
            {term(s)}
          </Chip>
        ))}
      </Rail>

      <ul className="mt-3 divide-y divide-line">
        {list.map((a) => (
          <li key={a.id}>
            <Link href={`/magazine/${a.id}`} className="group -mx-2 flex gap-4 rounded-xl px-2 py-4 transition-colors hover:bg-surface-2">
              <span className="w-1.5 shrink-0 rounded-full" style={{ background: a.tint }} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-xs uppercase tracking-wide text-ink-soft">{term(a.section)}</p>
                <p className="break-words font-serif text-xl leading-snug group-hover:text-forest">{t(a.title, a.titleBn ?? a.title)}</p>
                <p className="text-sm text-ink-soft">
                  {t(a.author, a.authorBn ?? a.author)} · {t(`${a.minutes} min`, `${n(a.minutes)} মিনিট`)}
                </p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
      {list.length === 0 && (
        <EmptyState
          compact
          icon={Newspaper}
          title={t("Nothing here yet", "এখানে এখনো কিছু নেই")}
          action={
            <Button size="sm" variant="outline" onClick={() => setSec(null)}>
              {t("All sections", "সব বিভাগ")}
            </Button>
          }
        />
      )}
    </>
  );
}
