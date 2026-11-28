import { Skeleton, SkeletonCovers, SkeletonList } from "@/components/ui";

// Shown while a page's code or data loads, instead of a blank screen.
export default function Loading() {
  return (
    <div role="status" aria-label="Loading" className="flex flex-col gap-8 pt-2">
      <Skeleton className="h-9 w-40" />
      <SkeletonCovers />
      <SkeletonList rows={3} />
      <span className="sr-only">Loading…</span>
    </div>
  );
}
