"use client";

import { UsersRound } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useFmt, useNum, useT } from "@/components/i18n";
import { useCount } from "@/components/social/community-format";
import { useRead } from "@/components/social/use-read";
import { Badge } from "@/components/ui";
import { dayKey } from "@/lib/dates";
import { type BookReading, type MyPlace, isIn } from "@/lib/groups";
import { GroupIcon, GroupMarks, JoinButton, groupHref } from "./parts";

const FIRST = 3;

/** On a book page: groups reading it together, to join. None: nothing shown. */
export function BookGroups({ workId }: { workId: string }) {
  const t = useT();
  const { data } = useRead<{ readings: BookReading[] }>(`/api/books/${workId}/groups`);
  const [all, setAll] = useState(false);
  const list = data?.readings ?? [];
  if (!list.length) return null;
  return (
    <section className="mt-6" aria-labelledby="h-book-groups">
      <h2 id="h-book-groups" className="mb-3 font-display text-xl font-extrabold tracking-tight">
        {t("Reading together", "একসাথে পড়ছি")}
      </h2>
      <ul className="divide-y divide-line rounded-2xl border border-line bg-surface px-4 shadow-xs">
        {(all ? list : list.slice(0, FIRST)).map((r) => (
          <li key={`${r.group.id}:${r.group.me}`}>
            <Reading r={r} />
          </li>
        ))}
      </ul>
      {list.length > FIRST && !all && (
        <button type="button" onClick={() => setAll(true)} className="mt-1 min-h-11 text-sm font-medium text-forest hover:underline">
          {t("See all", "সব দেখুন")}
        </button>
      )}
    </section>
  );
}

function Reading({ r }: { r: BookReading }) {
  const t = useT();
  const num = useNum();
  const fmt = useFmt();
  const count = useCount();
  const [me, setMe] = useState<MyPlace>(r.group.me);
  const g = { ...r.group, me };
  const mine = isIn(me);
  const today = dayKey();
  // In my group: the part I am on. Otherwise: the part the group is on.
  const now = mine ? r.parts.find((p) => !p.done) : (r.parts.find((p) => p.due >= today) ?? r.parts.at(-1));
  const where =
    r.starts > today
      ? t(`Starts ${fmt.day(r.starts)}`, `শুরু ${fmt.day(r.starts)}`)
      : now
        ? t(`Part ${now.n} of ${r.parts.length}`, `${num(r.parts.length)} পর্বের ${num(now.n)} নম্বর`)
        : t("All parts done", "সব পর্ব শেষ");
  return (
    <div className="flex items-center gap-3 py-2">
      <Link href={groupHref(g.id)} className="-mx-2 flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-2 py-1.5 transition-colors hover:bg-surface-2">
        <GroupIcon g={g} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{g.name}</span>
          <span className="block text-sm tabular-nums text-ink-soft">{where}</span>
          <span className="mt-0.5 flex items-center gap-2 text-xs tabular-nums text-ink-soft">
            <span className="flex shrink-0 items-center gap-1" aria-label={t(`${g.members} members`, `${count(g.members)} সদস্য`)}>
              <UsersRound size={12} aria-hidden /> {count(g.members)}
            </span>
            <GroupMarks g={g} />
          </span>
        </span>
      </Link>
      {mine ? <Badge className="shrink-0">{t("Your group", "আপনার গ্রুপ")}</Badge> : <JoinButton g={g} onDone={setMe} />}
    </div>
  );
}
