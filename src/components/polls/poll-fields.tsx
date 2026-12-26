"use client";

import { Plus, X } from "lucide-react";
import { useNum, useT } from "@/components/i18n";
import { Button, Chip, IconButton, field } from "@/components/ui";
import { POLL_OPTION_MAX } from "@/lib/limits";
import { POLL_DAYS, POLL_OPTIONS } from "@/lib/polls";

/** The options of a new poll. `bn`: a second column with each option in Bangla (Boi-O's polls). */
export function OptionFields({ value, onChange, bn, onBn }: { value: string[]; onChange: (v: string[]) => void; bn?: string[]; onBn?: (v: string[]) => void }) {
  const t = useT();
  const num = useNum();
  const put = (list: string[], i: number, v: string) => list.map((x, k) => (k === i ? v : x));
  const drop = (list: string[], i: number) => list.filter((_, k) => k !== i);
  return (
    <div className="flex flex-col gap-2">
      {value.map((v, i) => (
        <div key={i} className="flex items-center gap-1">
          <input value={v} onChange={(e) => onChange(put(value, i, e.target.value))} maxLength={POLL_OPTION_MAX} autoComplete="off" aria-label={bn ? `Option ${i + 1}, English` : t(`Option ${i + 1}`, `বিকল্প ${num(i + 1)}`)} placeholder={bn ? `${i + 1}` : t(`Option ${i + 1}`, `বিকল্প ${num(i + 1)}`)} className={field} />
          {bn && <input value={bn[i]} onChange={(e) => onBn!(put(bn, i, e.target.value))} maxLength={POLL_OPTION_MAX} autoComplete="off" aria-label={`Option ${i + 1}, Bangla`} placeholder="বাংলা" className={field} />}
          {value.length > POLL_OPTIONS.min && (
            <IconButton
              label={t(`Remove option ${i + 1}`, `বিকল্প ${num(i + 1)} সরান`)}
              onClick={() => {
                onChange(drop(value, i));
                if (bn) onBn!(drop(bn, i));
              }}
            >
              <X size={16} aria-hidden />
            </IconButton>
          )}
        </div>
      ))}
      {value.length < POLL_OPTIONS.max && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="self-start"
          onClick={() => {
            onChange([...value, ""]);
            if (bn) onBn!([...bn, ""]);
          }}
        >
          <Plus size={16} aria-hidden /> {t("Add option", "বিকল্প যোগ")}
        </Button>
      )}
    </div>
  );
}

export function DaysField({ value, onChange }: { value: number; onChange: (d: number) => void }) {
  const t = useT();
  const num = useNum();
  return (
    <div role="group" aria-label={t("Runs for", "চলবে")} className="flex flex-wrap gap-2">
      {POLL_DAYS.map((d) => (
        <Chip key={d} active={value === d} onClick={() => onChange(d)}>
          {d ? t(`${d} ${d === 1 ? "day" : "days"}`, `${num(d)} দিন`) : t("No end", "শেষ নেই")}
        </Chip>
      ))}
    </div>
  );
}
