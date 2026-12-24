"use client";

import { Star, StarHalf } from "lucide-react";
import { useNum, useT } from "@/components/i18n";

export function Stars({ value, size = 14 }: { value: number; size?: number }) {
  const t = useT();
  const n = useNum();
  return (
    <span className="inline-flex text-gold" role="img" aria-label={t(`${+value.toFixed(1)} out of 5`, `৫-এর মধ্যে ${n(+value.toFixed(1))}`)}>
      {[1, 2, 3, 4, 5].map((i) =>
        value >= i ? (
          <Star key={i} size={size} fill="currentColor" strokeWidth={0} aria-hidden />
        ) : value >= i - 0.5 ? (
          <StarHalf key={i} size={size} fill="currentColor" strokeWidth={0} aria-hidden />
        ) : (
          <Star key={i} size={size} strokeWidth={1.5} className="opacity-40" aria-hidden />
        )
      )}
    </span>
  );
}

/** Half-star input: left half of a star = .5, right half = full. */
export function StarInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const t = useT();
  const n = useNum();
  return (
    <div data-stars className="flex items-center justify-center gap-1 text-gold" role="radiogroup" aria-label={t("Rating", "রেটিং")}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className="relative transition-transform has-[:hover]:scale-110 has-[:focus-visible]:scale-110">
          {value >= i ? (
            <Star size={40} fill="currentColor" strokeWidth={0} aria-hidden />
          ) : value >= i - 0.5 ? (
            <StarHalf size={40} fill="currentColor" strokeWidth={0} aria-hidden />
          ) : (
            <Star size={40} strokeWidth={1.25} className="opacity-50" aria-hidden />
          )}
          <button
            role="radio"
            aria-checked={value === i - 0.5}
            aria-label={t(`${i - 0.5} stars`, `${n(i - 0.5)} তারা`)}
            type="button"
            onClick={() => onChange(i - 0.5)}
            className="absolute inset-y-0 left-0 w-1/2 rounded-l-md"
          />
          <button
            role="radio"
            aria-checked={value === i}
            aria-label={t(`${i} stars`, `${n(i)} তারা`)}
            type="button"
            onClick={() => onChange(i)}
            className="absolute inset-y-0 right-0 w-1/2 rounded-r-md"
          />
        </span>
      ))}
    </div>
  );
}
