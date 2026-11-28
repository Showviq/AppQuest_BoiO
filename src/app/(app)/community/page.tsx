"use client";

import { Check, Clock, Lock, MessageSquare, Search, SearchX, UsersRound } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useNum, useT } from "@/components/i18n";
import { Kalka } from "@/components/kantha/motifs";
import { FollowButton } from "@/components/social/follow-button";
import { useToast } from "@/components/toast";
import { Avatar, Badge, Button, Chip, EmptyState, PageTitle, Rail, Tabs, field } from "@/components/ui";
import { getPerson } from "@/lib/mock/people";
import { type Room, myGroupIds, readerFilters, rooms, topics } from "@/lib/mock/social";

type Tab = "groups" | "readers";
type Filter = keyof typeof readerFilters;

const fmt = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
const types = ["All", ...Array.from(new Set(rooms.map((r) => r.type)))];
/** Which group each demo topic lives in (mock). */
const topicRoom: Record<string, string> = { t1: "c1", t2: "c2", t3: "c1" };
const label = "mb-2 font-display text-xs font-semibold uppercase tracking-wider text-ink-soft";

function GroupIcon({ room, size = "size-12 text-xl" }: { room: Room; size?: string }) {
  return (
    <div aria-hidden className={`grid shrink-0 place-items-center rounded-2xl bg-forest-soft font-serif text-forest ${size}`}>
      {room.name.charAt(0)}
    </div>
  );
}

export default function Community() {
  const t = useT();
  const num = useNum();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("groups");
  const [joined, setJoined] = useState<Set<string>>(new Set(myGroupIds));
  const [pending, setPending] = useState<Set<string>>(new Set());
  const [type, setType] = useState("All");
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("popular");

  // /community#readers opens the Readers tab (linked from Activity).
  useEffect(() => {
    if (location.hash === "#readers") setTab("readers");
  }, []);

  const toggle = (id: string, name: string, isPrivate?: boolean) => {
    // Side effects (toast) stay outside state updaters: React may run updaters during render.
    if (isPrivate && !joined.has(id)) {
      const cancel = pending.has(id);
      setPending((s) => {
        const next = new Set(s);
        if (cancel) next.delete(id);
        else next.add(id);
        return next;
      });
      toast(cancel ? t("Request cancelled", "অনুরোধ বাতিল") : t("Request sent", "অনুরোধ পাঠানো হয়েছে"), cancel ? "info" : "success");
      return;
    }
    const leaving = joined.has(id);
    setJoined((s) => {
      const next = new Set(s);
      if (leaving) next.delete(id);
      else next.add(id);
      return next;
    });
    toast(`${leaving ? t("Left", "ছেড়েছেন") : t("Joined", "যোগ দিয়েছেন")} ${name}`, leaving ? "info" : "success");
  };

  const mine = rooms.filter((r) => joined.has(r.id));
  const discover = rooms.filter(
    (r) =>
      !myGroupIds.includes(r.id) &&
      (type === "All" || r.type === type) &&
      `${r.name} ${r.genre} ${r.blurb}`.toLowerCase().includes(q.trim().toLowerCase())
  );
  const readers = readerFilters[filter].map((h) => getPerson(h)).filter((p) => p !== undefined);

  return (
    <>
      <div className="relative">
        <Kalka className="pointer-events-none absolute -top-2 right-2 h-20 w-16 text-rose opacity-15" />
        <PageTitle>{t("Community", "কমিউনিটি")}</PageTitle>
      </div>

      <Tabs
        label={t("Community", "কমিউনিটি")}
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "groups", label: t("Groups", "গ্রুপ") },
          { id: "readers", label: t("Readers", "পাঠক") },
        ]}
      />

      {tab === "groups" && (
        <div className="flex flex-col gap-8">
          <section>
            <h2 className={label}>{t("Your groups", "আপনার গ্রুপ")}</h2>
            {mine.length === 0 ? (
              <EmptyState compact icon={UsersRound} title={t("No groups yet", "এখনো কোনো গ্রুপ নেই")} />
            ) : (
              <Rail className="gap-3" label={t("Your groups", "আপনার গ্রুপ")}>
                {mine.map((r) => (
                  <li key={r.id} className="w-28 shrink-0">
                    <Link href={`/community/${r.id}`} className="flex flex-col items-center gap-2 rounded-2xl p-2 text-center hover:bg-surface-2">
                      <GroupIcon room={r} size="size-16 text-2xl" />
                      <span className="line-clamp-2 text-sm font-medium">{r.name}</span>
                    </Link>
                  </li>
                ))}
              </Rail>
            )}
          </section>

          <section>
            <h2 className={label}>{t("Discover groups", "গ্রুপ খুঁজুন")}</h2>
            <div className="relative">
              <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden />
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t("Find a group", "গ্রুপ খুঁজুন")}
                aria-label={t("Find a group", "গ্রুপ খুঁজুন")}
                enterKeyHint="search"
                className={`${field} pl-11`}
              />
            </div>
            <Rail as="div" className="mt-3 gap-2" role="group" label={t("Literature type", "সাহিত্যের ধরন")}>
              {types.map((ty) => (
                <Chip key={ty} active={type === ty} onClick={() => setType(ty)}>
                  {ty === "All" ? t("All", "সব") : ty}
                </Chip>
              ))}
            </Rail>

            {discover.length === 0 ? (
              <div className="mt-6">
                <EmptyState
                  icon={SearchX}
                  title={t("No groups found", "কোনো গ্রুপ পাওয়া যায়নি")}
                  action={
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setQ("");
                        setType("All");
                      }}
                    >
                      {t("Clear filters", "ফিল্টার মুছুন")}
                    </Button>
                  }
                />
              </div>
            ) : (
              <ul className="mt-2 divide-y divide-line">
                {discover.map((c) => {
                  const isIn = joined.has(c.id);
                  const isPending = pending.has(c.id);
                  return (
                    <li key={c.id} className="flex items-center gap-3 py-3">
                      <Link
                        href={`/community/${c.id}`}
                        className="-mx-2 flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-2 py-1 transition-colors hover:bg-surface-2"
                      >
                        <GroupIcon room={c} />
                        <div className="min-w-0">
                          <p className="flex items-center gap-1.5 font-medium">
                            <span className="truncate">{c.name}</span>
                            {c.private && (
                              <>
                                <Lock size={13} className="shrink-0 text-ink-soft" aria-hidden />
                                <span className="sr-only">{t("Private", "প্রাইভেট")}</span>
                              </>
                            )}
                          </p>
                          <div className="truncate text-sm text-ink-soft">
                            {fmt(c.members + (isIn ? 1 : 0))} {t("members", "সদস্য")} · {c.genre}
                          </div>
                        </div>
                      </Link>
                      <Button
                        size="sm"
                        variant={isIn || isPending ? "outline" : "primary"}
                        onClick={() => toggle(c.id, c.name, c.private)}
                        aria-pressed={isIn || isPending}
                        className="shrink-0 px-3.5"
                      >
                        {isIn ? (
                          <>
                            <Check size={15} aria-hidden /> {t("Joined", "যুক্ত")}
                          </>
                        ) : isPending ? (
                          <>
                            <Clock size={15} aria-hidden /> {t("Requested", "অনুরোধ")}
                          </>
                        ) : c.private ? (
                          t("Request", "অনুরোধ")
                        ) : (
                          t("Join", "যোগ দিন")
                        )}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section>
            <h2 className={label}>{t("Hot discussions", "জমজমাট আলোচনা")}</h2>
            <ul className="flex flex-col gap-2">
              {topics.map((d) => {
                const room = rooms.find((r) => r.id === topicRoom[d.id]) ?? rooms[0];
                return (
                  <li key={d.id}>
                    <Link
                      href={`/community/${room.id}`}
                      className="card-hover block rounded-2xl border border-line bg-surface p-4 shadow-xs"
                    >
                      <p className="text-xs font-semibold text-forest">{room.name}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-2 font-medium">
                        <span className="min-w-0 break-words">{d.title}</span>
                        {d.spoiler && <Badge tone="danger">{t("Spoiler", "স্পয়লার")}</Badge>}
                      </p>
                      <p className="mt-1 flex items-center gap-1 text-sm text-ink-soft">
                        <MessageSquare size={14} aria-hidden /> {num(d.replies)} {t("replies", "উত্তর")} · {d.ago}
                      </p>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      )}

      {tab === "readers" && (
        <>
          <Rail as="div" className="gap-2" role="group" label={t("Filter readers", "পাঠক ফিল্টার")}>
            <Chip active={filter === "popular"} onClick={() => setFilter("popular")}>
              {t("Popular this week", "এই সপ্তাহে জনপ্রিয়")}
            </Chip>
            <Chip active={filter === "reviewers"} onClick={() => setFilter("reviewers")}>
              {t("Reviewers", "রিভিউয়ার")}
            </Chip>
            <Chip active={filter === "near"} onClick={() => setFilter("near")}>
              {t("Near you", "কাছাকাছি")}
            </Chip>
          </Rail>

          <ul className="mt-3 divide-y divide-line">
            {readers.map((p) => (
              <li key={p.handle} className="flex items-center gap-3 py-3">
                <Link
                  href={`/u/${p.handle}`}
                  className="-mx-2 flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-2 py-1 transition-colors hover:bg-surface-2"
                >
                  <Avatar name={p.name} />
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 font-medium">
                      <span className="truncate">{p.name}</span>
                      {p.private && (
                        <>
                          <Lock size={13} className="shrink-0 text-ink-soft" aria-hidden />
                          <span className="sr-only">{t("Private account", "প্রাইভেট অ্যাকাউন্ট")}</span>
                        </>
                      )}
                    </p>
                    <p className="truncate text-sm tabular-nums text-ink-soft">
                      {num(p.stats.books.toLocaleString("en-US"))} {t("read", "পড়া")} · {num(p.stats.reviews)} {t("reviews", "রিভিউ")}
                    </p>
                  </div>
                </Link>
                <FollowButton handle={p.handle} />
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
