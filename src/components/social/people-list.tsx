"use client";

// Followers, or whom someone follows, in a sheet: names a page at a time, more as I scroll.

import { UsersRound } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { AutoMore } from "@/components/auto-more";
import { useT } from "@/components/i18n";
import { FollowButton } from "@/components/social/follow-button";
import { rememberPeople } from "@/components/social/readers-store";
import { Avatar, EmptyState, SkeletonList } from "@/components/ui";
import type { PeoplePage, Who } from "@/lib/activity";

/** `onPick` closes the sheet it is in. Key it by list, so another one starts afresh. */
export function PeopleList({ handle, list, empty, onPick }: { handle: string; list: "followers" | "following"; empty: string; onPick: () => void }) {
  const t = useT();
  const [people, setPeople] = useState<Who[] | null>(null);
  const [state, setState] = useState<"idle" | "busy" | "failed">("busy");
  /** Where the next page starts; null = that was all. */
  const next = useRef<string | null>("");
  const load = useCallback(
    (stop?: AbortSignal) => {
      setState("busy");
      fetch(`/api/readers/${encodeURIComponent(handle)}/people?list=${list}&limit=40${next.current ? `&before=${next.current}` : ""}`, { cache: "no-store", signal: stop })
        .then((r) => (r.ok ? (r.json() as Promise<PeoplePage>) : Promise.reject(new Error(String(r.status)))))
        .then((page) => {
          if (stop?.aborted) return;
          next.current = page.next;
          rememberPeople(page.people);
          setPeople((had) => [...new Map([...(had ?? []), ...page.people].map((p) => [p.handle, p])).values()]);
          setState("idle");
        })
        .catch(() => stop?.aborted || setState("failed"));
    },
    [handle, list],
  );
  useEffect(() => {
    const stop = new AbortController();
    load(stop.signal);
    return () => stop.abort();
  }, [load]);

  if (!people) return state === "failed" ? <AutoMore onMore={() => load()} failed /> : <SkeletonList rows={4} />;
  const shown = people.filter((p) => p.handle !== "me");
  if (!shown.length && next.current === null) return <EmptyState compact icon={UsersRound} title={empty} />;
  return (
    <>
      <ul className="-mx-2 flex flex-col gap-1">
        {shown.map((p) => (
          <li key={p.handle} className="flex items-center gap-2 pr-2">
            <Link href={`/u/${p.handle}`} onClick={onPick} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl p-2 transition-colors hover:bg-surface-2">
              <Avatar name={p.name} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{p.name}</span>
                <span className="block truncate text-sm text-ink-soft">@{p.handle}</span>
              </span>
            </Link>
            <FollowButton handle={p.handle} />
          </li>
        ))}
      </ul>
      {next.current !== null && (
        <AutoMore onMore={() => load()} busy={state === "busy"} failed={state === "failed"}>
          <span className="sr-only">{t("Loading more", "আরও লোড হচ্ছে")}</span>
        </AutoMore>
      )}
    </>
  );
}
