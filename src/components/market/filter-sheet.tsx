"use client";

import { useNum, useT } from "@/components/i18n";
import { Sheet } from "@/components/sheet";
import { Button, Chip, Switch } from "@/components/ui";
import { useTerm } from "@/lib/i18n-terms";
import { type Area, type Condition, areas, conditions } from "@/lib/mock/market";
import { useTaka } from "./my-listings";

export type Filters = { conditions: Condition[]; max: number; area: Area | null; delivery: boolean; pickup: boolean };
export const MAX_PRICE = 500;
export const noFilters: Filters = { conditions: [], max: MAX_PRICE, area: null, delivery: false, pickup: false };
export const activeFilterCount = (f: Filters) =>
  f.conditions.length + (f.max < MAX_PRICE ? 1 : 0) + (f.area ? 1 : 0) + (f.delivery ? 1 : 0) + (f.pickup ? 1 : 0);
export const toggleCondition = (f: Filters, c: Condition): Filters => ({
  ...f,
  conditions: f.conditions.includes(c) ? f.conditions.filter((y) => y !== c) : [...f.conditions, c],
});

export function FilterSheet({
  open,
  onClose,
  f,
  setF,
  count,
}: {
  open: boolean;
  onClose: () => void;
  f: Filters;
  setF: (fn: (f: Filters) => Filters) => void;
  count: number;
}) {
  const t = useT();
  const term = useTerm();
  const taka = useTaka();
  const num = useNum();
  const any = t("Any", "যেকোনো");
  return (
    <Sheet open={open} onClose={onClose} title={t("Filters", "ফিল্টার")}>
      <p className="mb-2 text-sm font-medium">{t("Condition", "অবস্থা")}</p>
      <div className="flex flex-wrap gap-2">
        {conditions.map((c) => (
          <Chip key={c} active={f.conditions.includes(c)} onClick={() => setF((x) => toggleCondition(x, c))}>
            {term(c)}
          </Chip>
        ))}
      </div>
      <label htmlFor="max-price" className="mb-1 mt-6 flex justify-between text-sm font-medium">
        {t("Max price", "সর্বোচ্চ দাম")}{" "}
        <span className="font-semibold tabular-nums">{f.max >= MAX_PRICE ? any : taka(f.max)}</span>
      </label>
      <input
        id="max-price"
        type="range"
        min={50}
        max={MAX_PRICE}
        step={10}
        value={f.max}
        onChange={(e) => setF((x) => ({ ...x, max: Number(e.target.value) }))}
        aria-valuetext={f.max >= MAX_PRICE ? any : taka(f.max)}
        className="h-11 w-full cursor-pointer accent-[var(--forest)]"
      />
      <p className="mb-2 mt-6 text-sm font-medium">{t("Area", "এলাকা")}</p>
      <div className="flex flex-wrap gap-2">
        {areas.map((a) => (
          <Chip key={a} active={f.area === a} onClick={() => setF((x) => ({ ...x, area: x.area === a ? null : a }))}>
            {term(a)}
          </Chip>
        ))}
      </div>
      <div className="mt-4 divide-y divide-line">
        <Switch label={t("Pickup", "সরাসরি নেওয়া")} checked={f.pickup} onChange={(v) => setF((x) => ({ ...x, pickup: v }))} />
        <Switch label={t("Delivery", "ডেলিভারি")} checked={f.delivery} onChange={(v) => setF((x) => ({ ...x, delivery: v }))} />
      </div>
      <div className="mt-6 grid grid-cols-2 gap-3">
        <Button variant="outline" onClick={() => setF(() => noFilters)} disabled={activeFilterCount(f) === 0}>
          {t("Reset", "রিসেট")}
        </Button>
        <Button onClick={onClose}>{t(`Show ${count}`, `${num(count)}টি দেখুন`)}</Button>
      </div>
    </Sheet>
  );
}
