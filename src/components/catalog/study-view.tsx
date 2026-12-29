"use client";

// /study: the books people have to study, by field; /sacred-texts: sacred texts by faith (D-121).

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { WorkTile } from "@/components/catalog/parts";
import { WorkList } from "@/components/catalog/work-list";
import { useNum, useT } from "@/components/i18n";
import { BackButton, Chip, PageTitle, Rail } from "@/components/ui";
import { filterQuery, pageHref } from "@/lib/catalog-params";
import { groupNum } from "@/lib/dates";
import { STUDY_FIELDS } from "@/lib/study";
import type { WorkHit, WorkPage } from "@/server/catalog/db";
import type { SacredShelf } from "@/server/catalog/sacred";

const hrefOf = (field: string | undefined, page = 1) => pageHref("/study", filterQuery({ field }), page);

export function StudyView({ list, counts, field }: { list: WorkPage; counts: { total: number; fields: Record<string, number> }; field?: string }) {
  const t = useT();
  const num = useNum();
  const router = useRouter();
  const [pending, start] = useTransition();
  const pick = (f?: string) => start(() => router.push(hrefOf(f), { scroll: false }));
  const count = (n: number) => <span className="tabular-nums opacity-70">{num(groupNum(n))}</span>;
  return (
    <>
      <BackButton href="/genre" />
      <PageTitle subtitle={t("Textbooks, professional manuals, job and language tests", "পাঠ্যবই, পেশাগত বই, চাকরি ও ভাষা পরীক্ষার বই")}>{t("Study", "পড়াশোনা")}</PageTitle>
      <Rail as="div" role="group" label={t("Fields", "বিষয়")} className="gap-2 pb-1">
        <Chip active={!field} onClick={() => pick()}>
          {t("All", "সব")} {count(counts.total)}
        </Chip>
        {STUDY_FIELDS.filter((f) => counts.fields[f.slug] || f.slug === field).map((f) => (
          <Chip key={f.slug} active={f.slug === field} onClick={() => pick(f.slug === field ? undefined : f.slug)}>
            {t(f.en, f.bn)} {count(counts.fields[f.slug] ?? 0)}
          </Chip>
        ))}
      </Rail>
      <div className={`mt-3 transition-opacity ${pending ? "opacity-60" : ""}`} aria-busy={pending}>
        <WorkList list={list} href={(n) => hrefOf(field, n)} />
      </div>
    </>
  );
}

export function SacredTextsView({ faiths }: { faiths: SacredShelf<WorkHit>[] }) {
  const t = useT();
  return (
    <>
      <span data-no-ads hidden />
      <BackButton href="/genre/religion" />
      <PageTitle>{t("Sacred texts", "ধর্মগ্রন্থ")}</PageTitle>
      <Rail as="div" role="navigation" label={t("Religions", "ধর্ম")} className="mb-6 gap-2 pb-1">
        {faiths.map((f) => (
          <a key={f.slug} href={`#${f.slug}`} className="inline-flex min-h-9 shrink-0 items-center rounded-full border border-line px-3 text-sm font-medium text-ink">
            {t(f.en, f.bn)}
          </a>
        ))}
      </Rail>
      <div className="flex flex-col gap-10">
        {faiths.map((f) => (
          <section key={f.slug} id={f.slug} aria-labelledby={`h-${f.slug}`} className="scroll-mt-20">
            <h2 id={`h-${f.slug}`} className="font-display text-xl font-bold tracking-tight">
              {t(f.en, f.bn)}
            </h2>
            {f.groups.map((g) => (
              <div key={g.slug} className="mt-2">
                {g.name && <h3 className="mt-5 text-sm font-semibold text-ink-soft">{t(g.name.en, g.name.bn)}</h3>}
                <ul className="mt-3 grid grid-cols-3 gap-x-4 gap-y-6 sm:grid-cols-4">
                  {g.hits.map((h) => (
                    <li key={h.work_id} className="[&>a]:w-full">
                      <WorkTile h={h} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        ))}
      </div>
    </>
  );
}
