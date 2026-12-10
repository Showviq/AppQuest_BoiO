"use client";

import { SearchX } from "lucide-react";
import { useState } from "react";
import { SkeletonWorkRows, WorkRow } from "@/components/catalog/parts";
import { useT } from "@/components/i18n";
import { Button, EmptyState } from "@/components/ui";
import { type CatalogFilters, PAGE, filterQuery } from "@/lib/catalog-params";
import type { WorkHit } from "@/server/catalog/db";

/**
 * Works list with "Load more". The first page comes from the server; later pages from
 * /api/catalog/works with the same filters. Give it `key={filterQuery(filters)}` so a
 * filter change starts over.
 */
export function WorkList({
  initial,
  hasMore,
  filters,
  empty,
}: {
  initial: WorkHit[];
  hasMore: boolean;
  filters: CatalogFilters;
  empty?: React.ReactNode;
}) {
  const t = useT();
  const [items, setItems] = useState(initial);
  const [more, setMore] = useState(hasMore);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  const load = async () => {
    setLoading(true);
    setFailed(false);
    try {
      const res = await fetch(`/api/catalog/works?${filterQuery(filters, { offset: items.length, limit: PAGE })}`);
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { hits: WorkHit[]; hasMore: boolean };
      const seen = new Set(items.map((h) => h.work_id));
      setItems([...items, ...data.hits.filter((h) => !seen.has(h.work_id))]);
      setMore(data.hasMore);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };

  if (items.length === 0) return empty ?? <EmptyState icon={SearchX} title={t("No books found", "কোনো বই পাওয়া যায়নি")} />;

  return (
    <>
      <ul className="divide-y divide-line">
        {items.map((h) => (
          <WorkRow key={h.work_id} h={h} />
        ))}
      </ul>
      {loading && (
        <div role="status" aria-label={t("Loading", "লোড হচ্ছে")}>
          <SkeletonWorkRows rows={3} />
        </div>
      )}
      {failed && (
        <p role="alert" className="mt-3 text-center text-sm text-danger">
          {t("Couldn’t load more. Try again.", "আর লোড করা গেল না। আবার চেষ্টা করুন।")}
        </p>
      )}
      {more && (
        <div className="mt-4 flex justify-center">
          <Button variant="outline" onClick={load} loading={loading} disabled={loading}>
            {t("Load more", "আরও দেখুন")}
          </Button>
        </div>
      )}
    </>
  );
}
