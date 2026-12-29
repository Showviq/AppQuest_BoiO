"use client";

import { SearchX } from "lucide-react";
import { useRef, useState } from "react";
import { WorkRow } from "@/components/catalog/parts";
import { useNum, useT } from "@/components/i18n";
import { Pager } from "@/components/pager";
import { Accordion, EmptyState, motionOK } from "@/components/ui";
import { type CatalogFilters, PAGE, filterQuery, pageCount } from "@/lib/catalog-params";
import type { WorkHit, WorkPage } from "@/server/catalog/db";

/** Works in rows, without pages: a short list. */
export function Rows({ hits, second }: { hits: WorkHit[]; second?: boolean }) {
  return (
    <ul className="divide-y divide-line">
      {hits.map((h) => (
        <WorkRow key={h.work_id} h={h} second={second} />
      ))}
    </ul>
  );
}

function NoBooks() {
  const t = useT();
  return <EmptyState icon={SearchX} title={t("No books found", "কোনো বই পাওয়া যায়নি")} />;
}

/** One page of works from the server, with page links (`href` of a page number). */
export function WorkList({ list, href, empty, second }: { list: WorkPage; second?: boolean; href: (page: number) => string; empty?: React.ReactNode }) {
  if (list.hits.length === 0) return empty ?? <NoBooks />;
  return (
    <>
      <Rows hits={list.hits} second={second} />
      <Pager page={list.page} pages={pageCount(list.total)} hasMore={list.hasMore} href={href} />
    </>
  );
}

/**
 * Under a list of books: the ones of other types that answer the same question (study books, reference works,
 * reports), closed so they never crowd the books. `open`: there is nothing else to show.
 */
export function OtherTypes({ list, filters, title, open }: { list: WorkPage | undefined; filters: CatalogFilters; title: string; open?: boolean }) {
  const num = useNum();
  if (!list?.hits.length) return null;
  const count = list.total ?? list.hits.length;
  return (
    <div className="mt-8 border-t border-line">
      {/* By filters: another search starts from its own first page. */}
      <Accordion key={filterQuery(filters)} title={title} meta={num(count) + (list.total === undefined && list.hasMore ? "+" : "")} defaultOpen={open}>
        <WorkTabList first={list} filters={filters} />
      </Accordion>
    </div>
  );
}

/**
 * The same list inside a tab ("Appears in", "Reports"), where the URL's page belongs to the main list:
 * later pages come from /api/catalog/works with the same filters.
 */
export function WorkTabList({ first, filters }: { first: WorkPage; filters: CatalogFilters }) {
  const t = useT();
  const [list, setList] = useState(first);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const top = useRef<HTMLDivElement>(null);

  const load = async (page: number) => {
    setLoading(true);
    setFailed(false);
    try {
      const res = await fetch(`/api/catalog/works?${filterQuery(filters, { offset: (page - 1) * PAGE, limit: PAGE })}`);
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { hits: WorkHit[]; hasMore: boolean };
      setList({ hits: data.hits, hasMore: data.hasMore, page, total: first.total });
      top.current?.scrollIntoView({ behavior: motionOK() ? "smooth" : "auto", block: "start" });
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };

  if (first.hits.length === 0) return <NoBooks />;
  return (
    <div ref={top} className="scroll-mt-20">
      <div aria-busy={loading} className={`transition-opacity ${loading ? "opacity-60" : ""}`}>
        <Rows hits={list.hits} />
      </div>
      {failed && (
        <p role="alert" className="mt-3 text-center text-sm text-danger">
          {t("Couldn’t load that page. Try again.", "পাতাটি লোড করা গেল না। আবার চেষ্টা করুন।")}
        </p>
      )}
      <Pager page={list.page} pages={pageCount(first.total)} hasMore={list.hasMore} onPage={load} busy={loading} />
    </div>
  );
}
