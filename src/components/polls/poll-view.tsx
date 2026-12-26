"use client";

import { Check } from "lucide-react";
import { useEffect, useState } from "react";
import { guestMay } from "@/components/guest-gate";
import { useLang, useNum, useT } from "@/components/i18n";
import { meApi } from "@/components/me-data";
import { useToast } from "@/components/toast";
import { cn } from "@/components/ui";
import { type Poll, share } from "@/lib/polls";

/** Days, then hours, left until a poll closes. */
function useTimeLeft() {
  const t = useT();
  const num = useNum();
  return (closesAt: number) => {
    const hours = Math.max(1, Math.ceil((closesAt - Date.now()) / 3_600_000));
    const days = Math.round(hours / 24);
    return hours >= 24 ? t(`${days} ${days === 1 ? "day" : "days"} left`, `${num(days)} দিন বাকি`) : t(`${hours} h left`, `${num(hours)} ঘণ্টা বাকি`);
  };
}

/** A poll: tap to answer, tap another to change it. Shares show once I answered, or when it is closed. */
export function PollView({ poll, label, locked = false, className = "" }: { poll: Poll; /** The question, for screen readers. */ label: string; /** I may look but not vote (not a member, a closed group). */ locked?: boolean; className?: string }) {
  const t = useT();
  const num = useNum();
  const { lang } = useLang();
  const toast = useToast();
  const left = useTimeLeft();
  const [p, setP] = useState(poll);
  const [busy, setBusy] = useState(false);
  useEffect(() => setP(poll), [poll]);
  const results = p.mine != null || p.closed;
  const still = p.closed || locked;
  const pick = async (n: number) => {
    if (busy || n === p.mine || !guestMay("social")) return;
    setBusy(true);
    const r = await meApi("POST", `/api/me/polls/${p.id}`, { n });
    setBusy(false);
    if (!r.ok) return toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
    setP(r.data!.poll as Poll);
  };
  return (
    <div className={className}>
      <div role="group" aria-label={label} className="flex flex-col gap-2">
        {p.options.map((o) => {
          const pct = results ? share(o.votes ?? 0, p.total) : 0;
          const mine = o.n === p.mine;
          return (
            <button
              key={o.n}
              type="button"
              disabled={still}
              aria-pressed={mine}
              onClick={() => void pick(o.n)}
              className={cn(
                "relative flex min-h-11 w-full items-center gap-2 overflow-hidden rounded-xl border px-3 py-2 text-left text-sm transition-colors",
                mine ? "border-forest" : "border-line-strong/50",
                !still && "hover:border-forest",
              )}
            >
              {results && <span aria-hidden className={cn("absolute inset-y-0 left-0 transition-[width] duration-500", mine ? "bg-forest-soft" : "bg-surface-2")} style={{ width: `${pct}%` }} />}
              <span className="relative min-w-0 flex-1 break-words font-medium">{(lang === "bn" && o.labelBn) || o.label}</span>
              {mine && <Check size={16} className="relative shrink-0 text-forest" aria-label={t("Your answer", "আপনার উত্তর")} />}
              {results && <span className="relative shrink-0 tabular-nums text-ink-soft">{num(pct)}%</span>}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-xs tabular-nums text-ink-soft">
        {t(`${p.total} ${p.total === 1 ? "vote" : "votes"}`, `${num(p.total)} ভোট`)}
        {p.closed ? ` · ${t("Closed", "শেষ")}` : p.closesAt ? ` · ${left(p.closesAt)}` : ""}
      </p>
    </div>
  );
}

/** A poll by Boi-O, with its question. */
export function BoioPoll({ poll, heading: H = "h3" }: { poll: Poll; heading?: "h2" | "h3" }) {
  const t = useT();
  const question = t(poll.question ?? "", poll.questionBn ?? "");
  return (
    <article className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
      <H className="mb-3 font-serif text-lg leading-snug">{question}</H>
      <PollView poll={poll} label={question} />
    </article>
  );
}
