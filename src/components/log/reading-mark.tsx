"use client";

import { BookOpen, BookX, History } from "lucide-react";
import { useNum, useT } from "@/components/i18n";
import { cn } from "@/components/ui";
import type { MyLog } from "@/lib/reader-data";

/** Where the reviewer was: still reading, or stopped at a page. An earlier review says so. Nothing for a finished book. */
export function ReadingMark({ log, className }: { log: Pick<MyLog, "state" | "stoppedPage" | "earlier">; className?: string }) {
  const t = useT();
  const num = useNum();
  if (!log.state && !log.earlier) return null;
  const Icon = log.earlier ? History : log.state === "stopped" ? BookX : BookOpen;
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs font-medium text-ink-soft", className)}>
      <Icon size={13} className="shrink-0" aria-hidden />
      {log.earlier
        ? t("Earlier review", "আগের রিভিউ")
        : log.state === "stopped"
          ? `${t("Not finished", "অসমাপ্ত")}${log.stoppedPage ? ` · ${t("p.", "পৃ.")} ${num(log.stoppedPage)}` : ""}`
          : t("Still reading", "এখনো পড়ছেন")}
    </span>
  );
}
