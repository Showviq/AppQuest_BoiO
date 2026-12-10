"use client";

import { useT } from "@/components/i18n";
import { Skeleton, SkeletonCovers } from "@/components/ui";

export default function Loading() {
  const t = useT();
  return (
    <div role="status" aria-label={t("Loading", "লোড হচ্ছে")} className="flex flex-col gap-6 pt-2">
      <Skeleton className="h-9 w-40" />
      <Skeleton className="h-14 w-full rounded-full" />
      <Skeleton className="h-6 w-36" />
      <SkeletonCovers />
      <Skeleton className="h-6 w-36" />
      <SkeletonCovers />
    </div>
  );
}
