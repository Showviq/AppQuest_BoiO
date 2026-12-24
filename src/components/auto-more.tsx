"use client";

import { useEffect, useRef } from "react";
import { useT } from "@/components/i18n";
import { Button, Skeleton } from "@/components/ui";

/**
 * The end of a list that grows by itself: asks for more a little before the reader gets here, and shows
 * `children` (a placeholder) meanwhile. When that fails it stops and offers a button.
 */
export function AutoMore({ onMore, busy = false, failed = false, children }: { onMore: () => void; busy?: boolean; failed?: boolean; children?: React.ReactNode }) {
  const t = useT();
  const end = useRef<HTMLDivElement>(null);
  const ask = useRef(onMore);
  useEffect(() => {
    ask.current = onMore;
  });
  // Watched afresh after every page: a page too short to push this off the screen asks for the next one.
  useEffect(() => {
    if (busy || failed || !end.current) return;
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && ask.current(), { rootMargin: "0px 0px 900px" });
    io.observe(end.current);
    return () => io.disconnect();
  }, [busy, failed]);
  return (
    <div ref={end} className="min-h-px">
      {failed ? (
        <div className="flex justify-center py-4">
          <Button variant="secondary" size="sm" onClick={onMore}>
            {t("Try again", "আবার চেষ্টা করুন")}
          </Button>
        </div>
      ) : (
        children && (
          <div role="status" aria-label={t("Loading more", "আরও লোড হচ্ছে")}>
            {children}
          </div>
        )
      )}
    </div>
  );
}

/** Placeholder in the shape of the cards, so the page doesn't move when they come. */
export function SkeletonCards({ rows = 4, className = "" }: { rows?: number; className?: string }) {
  return (
    <ul aria-hidden className={`flex flex-col gap-2 ${className}`}>
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="flex gap-3 rounded-2xl border border-line bg-surface p-4">
          <Skeleton className="size-8 shrink-0 rounded-full" />
          <div className="flex flex-1 flex-col gap-2.5 pt-1">
            <Skeleton className="h-3 w-2/5" />
            <Skeleton className="h-4 w-3/5" />
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-4/5" />
          </div>
          <Skeleton className="h-[72px] w-12 shrink-0 rounded-md" />
        </li>
      ))}
    </ul>
  );
}
