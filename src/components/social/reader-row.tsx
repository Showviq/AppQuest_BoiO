"use client";

// How a reader is introduced in lists (D-079): a full-width row (sheets, search) and a small card (rails).
// Both carry the Demo label and Follow; `why` says what brought them here.

import { Lock } from "lucide-react";
import Link from "next/link";
import { useNum, useT } from "@/components/i18n";
import { FollowButton } from "@/components/social/follow-button";
import { Avatar, Badge } from "@/components/ui";
import { groupNum } from "@/lib/dates";
import type { ReaderCard } from "@/lib/reader-match";

function Name({ r }: { r: ReaderCard }) {
  const t = useT();
  return (
    <>
      <span className="truncate">{r.name}</span>
      {r.private && (
        <>
          <Lock size={13} className="shrink-0 text-ink-soft" aria-hidden />
          <span className="sr-only">{t("Private account", "প্রাইভেট অ্যাকাউন্ট")}</span>
        </>
      )}
    </>
  );
}

/** `extra` sits beside the text, outside the profile link, so it can hold its own link. `self`: this is me, nobody to follow. */
export function ReaderRow({ r, why, extra, onOpen, self }: { r: ReaderCard; why?: React.ReactNode; extra?: React.ReactNode; onOpen?: () => void; self?: boolean }) {
  const t = useT();
  const num = useNum();
  return (
    <div className="flex items-center gap-2 py-1.5">
      <Link href={`/u/${r.handle}`} onClick={onOpen} className="-mx-2 flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-2 py-1 transition-colors hover:bg-surface-2">
        <Avatar name={r.name} src={r.avatar} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 font-medium">
            <Name r={r} />
          </span>
          <span className="flex items-center gap-1.5 text-sm tabular-nums text-ink-soft">
            <span className="min-w-0 truncate">{why ?? (r.books === undefined ? `@${r.handle}` : t(`${num(groupNum(r.books))} read`, `${num(groupNum(r.books))}টি পড়া`))}</span>
            {r.demo && <Badge className="h-5 px-2 text-2xs">{t("Demo", "ডেমো")}</Badge>}
          </span>
        </span>
      </Link>
      {extra}
      {!self && <FollowButton handle={r.handle} />}
    </div>
  );
}

export function ReaderTile({ r, why }: { r: ReaderCard; why: React.ReactNode }) {
  const t = useT();
  return (
    // relative: keeps the screen-reader text inside the rail, or it widens the page on phones
    <div className="relative flex h-full w-40 flex-col items-center gap-2 rounded-2xl border border-line bg-surface p-3 text-center shadow-xs">
      <Link href={`/u/${r.handle}`} className="flex w-full min-w-0 flex-1 flex-col items-center gap-1.5 rounded-xl">
        <Avatar name={r.name} src={r.avatar} />
        <span className="flex max-w-full items-center gap-1 text-sm font-semibold">
          <Name r={r} />
        </span>
        <span className="flex w-full flex-1 flex-col items-center justify-center text-xs tabular-nums text-ink-soft">{why}</span>
      </Link>
      {r.demo && <Badge className="h-5 px-2 text-2xs">{t("Demo", "ডেমো")}</Badge>}
      <FollowButton handle={r.handle} size="xs" />
    </div>
  );
}
