"use client";

import { SkeletonWorkRows } from "@/components/catalog/parts";
import { useT } from "@/components/i18n";
import { Skeleton } from "@/components/ui";

export default function Loading() {
  const t = useT();
  return (
    <div role="status" aria-label={t("Loading", "লোড হচ্ছে")} className="flex flex-col gap-6 pt-14">
      <div className="flex items-end gap-4">
        <Skeleton className="aspect-[2/3] w-28 shrink-0 rounded-md" />
        <div className="flex flex-1 flex-col gap-2 pb-1">
          <Skeleton className="h-8 w-4/5" />
          <Skeleton className="h-4 w-2/5" />
          <Skeleton className="h-3 w-1/3" />
        </div>
      </div>
      <Skeleton className="h-16 w-full rounded-2xl" />
      <Skeleton className="h-24 w-full rounded-2xl" />
      <SkeletonWorkRows rows={3} />
    </div>
  );
}
