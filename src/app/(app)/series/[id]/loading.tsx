"use client";

import { SkeletonWorkRows } from "@/components/catalog/parts";
import { useT } from "@/components/i18n";
import { Skeleton } from "@/components/ui";

export default function Loading() {
  const t = useT();
  return (
    <div role="status" aria-label={t("Loading", "লোড হচ্ছে")} className="flex flex-col gap-4 pt-14">
      <Skeleton className="h-9 w-32" />
      <Skeleton className="h-12 w-full rounded-full" />
      <div className="flex gap-2">
        {["w-20", "w-24", "w-20", "w-28"].map((w, i) => (
          <Skeleton key={i} className={`h-9 rounded-full ${w}`} />
        ))}
      </div>
      <SkeletonWorkRows />
    </div>
  );
}
