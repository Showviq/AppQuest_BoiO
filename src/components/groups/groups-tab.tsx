"use client";

// Community › Groups (D-083): mine, what is lively, and groups and channels to find. Works signed out.

import { Plus, Search, SearchX, UsersRound } from "lucide-react";
import Link from "next/link";
import { useDeferredValue, useState } from "react";
import { guestMay } from "@/components/guest-gate";
import { useT } from "@/components/i18n";
import { useRead } from "@/components/social/use-read";
import { Button, Chip, EmptyState, ErrorState, Rail, SkeletonList, field } from "@/components/ui";
import type { GroupList, MyPlace, ThreadList } from "@/lib/groups";
import { useMe } from "@/components/me-store";
import { NewGroupSheet } from "./forms";
import { GroupIcon, GroupRow, ThreadCards, groupHref, useBooks } from "./parts";

const label = "mb-2 font-display text-xs font-semibold uppercase tracking-wider text-ink-soft";
type Kind = "" | "group" | "channel";

export function GroupsTab() {
  const t = useT();
  const me = useMe();
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<Kind>("");
  const [creating, setCreating] = useState(false);
  const [mineNow, setMineNow] = useState<Record<string, MyPlace>>({});
  const asked = useDeferredValue(q.trim());
  const { data, failed, retry } = useRead<GroupList>(`/api/groups?q=${encodeURIComponent(asked)}&kind=${kind}`);
  const { data: lively } = useRead<ThreadList>("/api/threads");
  const [seen, setSeen] = useState<GroupList | null>(null);
  // Typing keeps the last list on screen instead of flashing a skeleton.
  if (data && data !== seen) setSeen(data);
  const list = data ?? seen;
  const book = useBooks((list?.others ?? []).map((g) => g.bookId));

  if (!list) return failed ? <ErrorState onRetry={retry} /> : <SkeletonList rows={5} />;
  const canStart = list.canGroup || list.canChannel;
  return (
    <div className="flex flex-col gap-8">
      {(canStart || me === null) && (
        <Button variant="secondary" className="w-full sm:w-auto sm:self-start" onClick={() => guestMay("social") && setCreating(true)}>
          <Plus size={18} aria-hidden /> {t("New group", "নতুন গ্রুপ")}
        </Button>
      )}

      {list.mine.length > 0 && (
        <section>
          <h2 className={label}>{t("Yours", "আপনার")}</h2>
          <Rail className="gap-2" label={t("Your groups", "আপনার গ্রুপ")}>
            {list.mine.map((g) => (
              <li key={g.id} className="w-24 shrink-0">
                <Link href={groupHref(g.id)} className="flex flex-col items-center gap-1.5 rounded-2xl p-2 text-center hover:bg-surface-2">
                  <GroupIcon g={g} size="size-16 text-2xl" />
                  <span className="line-clamp-2 text-sm font-medium leading-tight">{g.name}</span>
                  {g.me === "pending" && <span className="text-xs text-ink-soft">{t("Requested", "অনুরোধ গেছে")}</span>}
                </Link>
              </li>
            ))}
          </Rail>
        </section>
      )}

      {lively && lively.threads.length > 0 && !asked && (
        <section>
          <h2 className={label}>{t("Talking now", "এখন আলোচনায়")}</h2>
          <ThreadCards list={lively.threads.slice(0, 3)} where />
        </section>
      )}

      <section>
        <h2 className={label}>{t("Find", "খুঁজুন")}</h2>
        <div className="relative">
          <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Find a group", "গ্রুপ খুঁজুন")} aria-label={t("Find a group", "গ্রুপ খুঁজুন")} enterKeyHint="search" className={`${field} pl-11`} />
        </div>
        <Rail as="div" className="mt-3 gap-2" role="group" label={t("Show", "দেখান")}>
          {(
            [
              ["", t("All", "সব")],
              ["group", t("Discussion", "আলোচনা")],
              ["channel", t("Channels", "চ্যানেল")],
            ] as [Kind, string][]
          ).map(([k, name]) => (
            <Chip key={k} active={kind === k} onClick={() => setKind(k)}>
              {name}
            </Chip>
          ))}
        </Rail>
        {list.others.length ? (
          <ul className="mt-2 divide-y divide-line">
            {list.others.map((g) => (
              <li key={g.id}>
                <GroupRow g={{ ...g, me: mineNow[g.id] ?? g.me }} book={book(g.bookId)} onDone={(p) => setMineNow((m) => ({ ...m, [g.id]: p }))} />
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-4">
            <EmptyState compact icon={asked ? SearchX : UsersRound} title={asked ? t("No groups found", "কোনো গ্রুপ পাওয়া যায়নি") : t("No more groups", "আর কোনো গ্রুপ নেই")} />
          </div>
        )}
      </section>

      {creating && <NewGroupSheet open onClose={() => setCreating(false)} canGroup={list.canGroup} canChannel={list.canChannel} />}
    </div>
  );
}
