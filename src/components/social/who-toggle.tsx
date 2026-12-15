"use client";

import { useT } from "@/components/i18n";
import { cn } from "@/components/ui";

export type Who = "everyone" | "following";

/** Everyone | Following, the same pill as SortToggle (Community › Reviews, Highlights, Pieces). */
export function WhoToggle({ value, onChange }: { value: Who; onChange: (v: Who) => void }) {
  const t = useT();
  return (
    <div role="radiogroup" aria-label={t("Whose", "কার")} className="inline-flex rounded-full border border-line bg-surface p-0.5">
      {(
        [
          ["everyone", t("Everyone", "সবাই")],
          ["following", t("Following", "ফলো করছেন")],
        ] as const
      ).map(([v, label]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={cn("h-8 rounded-full px-3 text-xs font-medium", value === v ? "bg-forest text-on-forest" : "text-ink-soft hover:text-ink")}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
