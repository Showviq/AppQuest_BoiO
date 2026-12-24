"use client";

import { useEffect, useRef } from "react";
import { useT } from "@/components/i18n";
import { Button } from "@/components/ui";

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
