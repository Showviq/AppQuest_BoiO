"use client";

// The right rail's "Readers to follow" (D-111): a few readers with the reason each is there, from the same
// matching as Community › Readers (lib/reader-match.ts), so privacy, blocks and the Settings switch apply.

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useNum, useT } from "@/components/i18n";
import { FollowButton } from "@/components/social/follow-button";
import { useSocial } from "@/components/social/social-store";
import { useRead } from "@/components/social/use-read";
import { Avatar } from "@/components/ui";
import type { ReaderCard, ReaderMatches } from "@/lib/reader-match";

const SHOWN = 3;
/** Tailwind's xl, where the rail appears: on narrower screens it is only hidden, and must not ask the server. */
const RAIL_SHOWN = "(min-width: 80rem)";

function useRailShown() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(RAIL_SHOWN);
    const update = () => setShown(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return shown;
}

type Suggestion = { r: ReaderCard; en: string; bn: string };

/** One from each reason in turn, so three rows give three different reasons; each reader once. */
function mix(m: ReaderMatches, n: (v: number) => string): Suggestion[] {
  const lists: Suggestion[][] = [
    m.similar.map((r) => ({ r, en: `${n(r.common)} books in common`, bn: `${n(r.common)}টি বই মিলেছে` })),
    m.reading.map((r) => ({ r, en: "Reading the same book", bn: "একই বই পড়ছেন" })),
    m.favourites.map((r) => ({ r, en: `Read ${n(r.bookIds.length)} of your favourites`, bn: `আপনার ${n(r.bookIds.length)}টি প্রিয় বই পড়েছেন` })),
    m.popular.map((r) => ({ r, en: `${n(r.reviews)} ${r.reviews === 1 ? "review" : "reviews"}`, bn: `${n(r.reviews)}টি রিভিউ` })),
  ];
  const seen = new Set<string>();
  const out: Suggestion[] = [];
  for (let i = 0; i < Math.max(...lists.map((l) => l.length)); i++)
    for (const l of lists) {
      const s = l[i];
      if (!s || seen.has(s.r.handle)) continue;
      seen.add(s.r.handle);
      out.push(s);
    }
  return out;
}

export function SuggestedReaders() {
  const t = useT();
  const num = useNum();
  const { ready, stateOf } = useSocial();
  const { data } = useRead<ReaderMatches>(useRailShown() ? "/api/readers/match" : null);
  // Someone followed from here stays, as Following, so the row doesn't change under the finger and can be undone.
  const [tapped, setTapped] = useState<ReadonlySet<string>>(new Set());
  const all = useMemo(() => (data ? mix(data, num) : []), [data, num]);
  const list = ready ? all.filter(({ r }) => tapped.has(r.handle) || stateOf(r.handle) === "none").slice(0, SHOWN) : [];
  if (!list.length) return null;
  return (
    <section aria-labelledby="rail-follow" className="rounded-2xl border border-line bg-surface p-2 shadow-xs">
      <div className="flex items-center justify-between gap-2 px-3 pb-1 pt-2">
        <h2 id="rail-follow" className="font-display text-xs font-semibold uppercase tracking-wider text-ink-soft">
          {t("Readers to follow", "ফলো করতে পারেন")}
        </h2>
        <Link href="/community?tab=readers" aria-label={t("All readers", "সব পাঠক")} className="text-xs font-medium text-forest hover:underline">
          {t("All", "সব")}
        </Link>
      </div>
      <ul>
        {list.map(({ r, en, bn }) => (
          <li key={r.handle} className="flex items-center gap-2 rounded-xl pr-1 hover:bg-surface-2">
            <Link href={`/u/${r.handle}`} className="flex min-h-14 min-w-0 flex-1 items-center gap-2.5 rounded-xl py-1.5 pl-2">
              <span className="relative shrink-0">
                <Avatar name={r.name} src={r.avatar} size="sm" />
                {r.demo && (
                  <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 rounded-full border border-line bg-surface px-1 text-[0.5625rem] font-semibold leading-3.5 text-ink-soft">
                    {t("Demo", "ডেমো")}
                  </span>
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{r.name}</span>
                <span className="line-clamp-2 text-xs leading-tight tabular-nums text-ink-soft">{t(en, bn)}</span>
              </span>
            </Link>
            <span className="shrink-0" onClickCapture={() => setTapped((s) => new Set(s).add(r.handle))}>
              <FollowButton handle={r.handle} size="xs" className="[&>svg]:hidden" />
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
