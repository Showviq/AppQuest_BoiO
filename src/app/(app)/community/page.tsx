"use client";

// Community = Readers · Groups · Book clubs.
// - Readers: find and follow people (Instagram-style follow).
// - Groups: ongoing talk around a topic, genre, author or place. No fixed book.
// - Book clubs: read one book together on a schedule, then pick the next.
// Deep links: /community#readers, #groups, #clubs (also ?tab=clubs).

import { Lock, MessageSquare, Plus, Search, SearchX, UsersRound, BookOpenText } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BookCover } from "@/components/book-cover";
import { useNum, useT } from "@/components/i18n";
import { Kalka } from "@/components/kantha/motifs";
import { useAgo, useCount } from "@/components/social/community-format";
import { type MemberState, useCommunity } from "@/components/social/community-store";
import { GroupIcon, JoinButton, OfficialBadge, RoleBadge, useKind } from "@/components/social/community-ui";
import { NewGroupSheet, StartClubSheet } from "@/components/social/create-sheets";
import { FollowButton } from "@/components/social/follow-button";
import { useToast } from "@/components/toast";
import { Avatar, Badge, Button, Chip, EmptyState, PageTitle, Rail, Tabs, field } from "@/components/ui";
import { useTerm } from "@/lib/i18n-terms";
import { useGenreName } from "@/components/catalog/genre-ui";
import { getBook } from "@/lib/mock-data";
import { type Club, currentSection, myClubIds } from "@/lib/mock/clubs";
import { allReaders, getPerson, useReaders } from "@/components/social/readers-store";
import { type Room, myGroupIds, nameOf, readerFilters, rooms as seedRooms, topics } from "@/lib/mock/social";
import { groupNum } from "@/lib/dates";

type Tab = "readers" | "groups" | "clubs";
type Filter = keyof typeof readerFilters;

const TABS: Tab[] = ["readers", "groups", "clubs"];
const isTab = (x: string | null): x is Tab => TABS.includes(x as Tab);
const types = ["All", ...Array.from(new Set(seedRooms.map((r) => r.type)))];
const label = "mb-2 font-display text-xs font-semibold uppercase tracking-wider text-ink-soft";
const isIn = (s: MemberState) => s === "member" || s === "mod" || s === "admin";

export default function Community() {
  const t = useT();
  const [tab, setTab] = useState<Tab>("readers");

  // Tab follows the URL hash (or ?tab=), including same-page hash links.
  useEffect(() => {
    const sync = () => {
      const h = location.hash.slice(1);
      const q = new URLSearchParams(location.search).get("tab");
      if (isTab(h)) setTab(h);
      else if (isTab(q)) {
        setTab(q);
        history.replaceState(history.state, "", `/community#${q}`);
      }
    };
    // Next's <Link> changes the hash with pushState (no hashchange event).
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a");
      if (a && a.pathname === "/community" && a.hash) setTimeout(sync, 0);
    };
    sync();
    window.addEventListener("hashchange", sync);
    window.addEventListener("popstate", sync);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("popstate", sync);
      document.removeEventListener("click", onClick, true);
    };
  }, []);

  const change = (v: Tab) => {
    setTab(v);
    history.replaceState(history.state, "", `#${v}`);
  };

  const purpose = {
    readers: t("Find readers and follow them", "পাঠক খুঁজুন, ফলো করুন"),
    groups: t("Talk about a topic, anytime", "যেকোনো সময় একটা বিষয় নিয়ে আলোচনা"),
    clubs: t("Read one book together, on a schedule", "সময়সূচি মেনে একসাথে একটা বই পড়া"),
  }[tab];

  return (
    <>
      <div className="relative">
        <Kalka className="pointer-events-none absolute -top-2 right-2 h-20 w-16 text-rose opacity-15" />
        <PageTitle>{t("Community", "কমিউনিটি")}</PageTitle>
      </div>

      <Tabs
        label={t("Community", "কমিউনিটি")}
        value={tab}
        onChange={change}
        tabs={[
          { id: "readers", label: t("Readers", "পাঠক") },
          { id: "groups", label: t("Groups", "গ্রুপ") },
          { id: "clubs", label: t("Book clubs", "বুক ক্লাব") },
        ]}
      />
      <p className="-mt-1 mb-5 text-sm text-ink-soft">{purpose}</p>

      {tab === "readers" && <Readers />}
      {tab === "groups" && <Groups />}
      {tab === "clubs" && <Clubs />}
    </>
  );
}

/* ── Readers ──────────────────────────────────────────────────────────── */

function Readers() {
  const t = useT();
  const num = useNum();
  const [filter, setFilter] = useState<Filter>("popular");
  useReaders();
  // Popular: most followers; Reviewers: most reviews; Near: the sample list until readers share a district.
  const readers =
    filter === "near"
      ? readerFilters.near.map((h) => getPerson(h)).filter((p) => p !== undefined)
      : [...allReaders()]
          .filter((p) => filter === "popular" || p.stats.reviews > 0)
          .sort((a, b) => (filter === "popular" ? b.followers.length - a.followers.length : b.stats.reviews - a.stats.reviews))
          .slice(0, 20);

  return (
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
                  {num(groupNum(p.stats.books))} {t("read", "পড়া")} · {num(p.stats.reviews)} {t("reviews", "রিভিউ")}
                </p>
              </div>
            </Link>
            <FollowButton handle={p.handle} />
          </li>
        ))}
      </ul>
    </>
  );
}

/* ── Groups ───────────────────────────────────────────────────────────── */

function Groups() {
  const t = useT();
  const num = useNum();
  const count = useCount();
  const ago = useAgo();
  const term = useTerm();
  const genreName = useGenreName();
  const kindLabel = useKind();
  const toast = useToast();
  const c = useCommunity();
  const [type, setType] = useState("All");
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);

  const members = (r: Room, s: MemberState) => r.members + (isIn(s) && s !== "admin" && !myGroupIds.includes(r.id) ? 1 : 0);
  const join = (r: Room) => {
    const before = c.groupState(r);
    const next = c.toggleGroup(r);
    toast(
      next === "member"
        ? `${t("Joined", "যোগ দিয়েছেন")} ${r.name}`
        : next === "requested"
          ? t("Request sent to the admin", "অ্যাডমিনের কাছে অনুরোধ গেছে")
          : before === "requested"
            ? t("Request cancelled", "অনুরোধ বাতিল")
            : `${t("Left", "ছেড়েছেন")} ${r.name}`,
      next === "none" ? "info" : "success"
    );
  };

  const mine = c.rooms.filter((r) => isIn(c.groupState(r)));
  const discover = c.rooms.filter(
    (r) =>
      !isIn(c.groupState(r)) &&
      (type === "All" || r.type === type) &&
      `${r.name} ${r.genre} ${genreName(r.genre)} ${r.blurb}`.toLowerCase().includes(q.trim().toLowerCase())
  );
  const hot = [...c.threads, ...topics].filter((d) => d.room).slice(0, 5);

  return (
    <div className="flex flex-col gap-8">
      <Button variant="secondary" className="w-full sm:w-auto sm:self-start" onClick={() => setCreating(true)}>
        <Plus size={18} aria-hidden /> {t("New group", "নতুন গ্রুপ")}
      </Button>

      <section>
        <h2 className={label}>{t("Yours", "আপনার")}</h2>
        {mine.length === 0 ? (
          <EmptyState compact icon={UsersRound} title={t("No groups yet", "এখনো কোনো গ্রুপ নেই")} />
        ) : (
          <Rail className="gap-3" label={t("Your groups", "আপনার গ্রুপ")}>
            {mine.map((r) => {
              const s = c.groupState(r);
              return (
                <li key={r.id} className="w-28 shrink-0">
                  <Link href={`/community/${r.id}`} className="flex flex-col items-center gap-1.5 rounded-2xl p-2 text-center hover:bg-surface-2">
                    <GroupIcon room={r} size="size-16 text-2xl" />
                    <span className="line-clamp-2 text-sm font-medium">{r.name}</span>
                    {(s === "admin" || s === "mod") && <RoleBadge role={s} />}
                  </Link>
                </li>
              );
            })}
          </Rail>
        )}
      </section>

      <section>
        <h2 className={label}>{t("Discover", "খুঁজে দেখুন")}</h2>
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
              {term(ty)}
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
            {discover.map((r) => {
              const s = c.groupState(r);
              return (
                <li key={r.id} className="flex items-center gap-3 py-3">
                  <Link
                    href={`/community/${r.id}`}
                    className="-mx-2 flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-2 py-1 transition-colors hover:bg-surface-2"
                  >
                    <GroupIcon room={r} />
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 font-medium">
                        <span className="truncate">{r.name}</span>
                        {r.private && (
                          <>
                            <Lock size={13} className="shrink-0 text-ink-soft" aria-hidden />
                            <span className="sr-only">{t("Private", "প্রাইভেট")}</span>
                          </>
                        )}
                      </p>
                      <p className="truncate text-sm text-ink-soft">
                        {count(members(r, s))} {t("members", "সদস্য")} · {kindLabel(r.kind)} · {genreName(r.genre)}
                      </p>
                    </div>
                  </Link>
                  <JoinButton state={s} request={r.private} onClick={() => join(r)} />
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section>
        <h2 className={label}>{t("Hot discussions", "জমজমাট আলোচনা")}</h2>
        <ul className="flex flex-col gap-2">
          {hot.map((d) => {
            const room = c.getRoom(d.room!);
            if (!room) return null;
            return (
              <li key={d.id}>
                <Link href={`/community/${room.id}`} className="card-hover block rounded-2xl border border-line bg-surface p-4 shadow-xs">
                  <p className="text-xs font-semibold text-forest">{room.name}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-2 font-medium">
                    <span className="min-w-0 break-words">{d.title}</span>
                    {d.spoiler && <Badge tone="danger">{t("Spoiler", "স্পয়লার")}</Badge>}
                  </p>
                  <p className="mt-1 flex items-center gap-1 text-sm text-ink-soft">
                    <MessageSquare size={14} aria-hidden /> {num(d.replies)} {t("replies", "উত্তর")} · {ago("at" in d ? (d.at as number) : d.ago)}
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <NewGroupSheet open={creating} onClose={() => setCreating(false)} />
    </div>
  );
}

/* ── Book clubs ───────────────────────────────────────────────────────── */

function Clubs() {
  const t = useT();
  const toast = useToast();
  const c = useCommunity();
  const [creating, setCreating] = useState(false);
  const [q, setQ] = useState("");

  const join = (club: Club) => {
    const before = c.clubState(club);
    const next = c.toggleClub(club);
    toast(
      next === "member"
        ? `${t("Joined", "যোগ দিয়েছেন")} ${club.name}`
        : next === "requested"
          ? t("Request sent to the host", "হোস্টের কাছে অনুরোধ গেছে")
          : before === "requested"
            ? t("Request cancelled", "অনুরোধ বাতিল")
            : `${t("Left", "ছেড়েছেন")} ${club.name}`,
      next === "none" ? "info" : "success"
    );
  };

  const mine = c.clubs.filter((x) => isIn(c.clubState(x)));
  // Find a club by its name, about text, or the book it is reading (title, author, aliases).
  const needle = q.trim().toLowerCase();
  const matches = (x: Club) => {
    if (!needle) return true;
    const b = getBook(x.bookId);
    return [x.name, x.about, x.official, b?.title, b?.titleAlt, b?.author, b?.authorAlt, ...(b?.aliases ?? [])]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
      .includes(needle);
  };
  const others = c.clubs.filter((x) => !isIn(c.clubState(x)) && matches(x));

  return (
    <div className="flex flex-col gap-8">
      <Button variant="secondary" className="w-full sm:w-auto sm:self-start" onClick={() => setCreating(true)}>
        <Plus size={18} aria-hidden /> {t("Start a club", "ক্লাব শুরু করুন")}
      </Button>

      <section>
        <h2 className={label}>{t("Yours", "আপনার")}</h2>
        {mine.length === 0 ? (
          <EmptyState compact icon={BookOpenText} title={t("No clubs yet", "এখনো কোনো ক্লাব নেই")} />
        ) : (
          <ul className="flex flex-col gap-3">
            {mine.map((x) => (
              <ClubCard key={x.id} club={x} state={c.clubState(x)} onJoin={() => join(x)} />
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className={label}>{t("Discover", "খুঁজে দেখুন")}</h2>
        <div className="relative mb-3">
          <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("Club or book", "ক্লাব বা বই")}
            aria-label={t("Find a club by name or book", "নাম বা বই দিয়ে ক্লাব খুঁজুন")}
            enterKeyHint="search"
            className={`${field} pl-11`}
          />
        </div>
        {others.length === 0 ? (
          <EmptyState compact icon={SearchX} title={t("No clubs found", "কোনো ক্লাব পাওয়া যায়নি")} />
        ) : (
          <ul className="flex flex-col gap-3">
            {others.map((x) => (
              <ClubCard key={x.id} club={x} state={c.clubState(x)} onJoin={() => join(x)} />
            ))}
          </ul>
        )}
      </section>

      <StartClubSheet open={creating} onClose={() => setCreating(false)} />
    </div>
  );
}

function ClubCard({ club, state, onJoin }: { club: Club; state: MemberState; onJoin: () => void }) {
  const t = useT();
  const num = useNum();
  const count = useCount();
  const book = getBook(club.bookId);
  const week = currentSection(club);
  const members = club.members + (isIn(state) && state !== "admin" && !myClubIds.includes(club.id) ? 1 : 0);
  const full = club.cap !== undefined && members >= club.cap;

  return (
    <li className="card-hover relative flex items-start gap-4 rounded-2xl border border-line bg-surface p-4 shadow-xs">
      <span className="shrink-0">{book && <BookCover book={book} size="sm" />}</span>
      <div className="min-w-0 flex-1">
        {/* Whole card opens the club; the join button sits above the stretched link. */}
        <Link href={`/clubs/${club.id}`} className="block break-words font-medium after:absolute after:inset-0 after:rounded-2xl hover:text-forest">
          {club.name}
        </Link>
        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-sm text-ink-soft">
          {club.official && <OfficialBadge by={club.official} />}
          <span>
            {club.official ? club.official : `${t("Host", "হোস্ট")}: ${club.host === "me" ? t("You", "আপনি") : nameOf(club.host)}`}
          </span>
        </p>
        {book && (
          <p className="mt-1 break-words text-sm">
            <span className="font-serif">{book.title}</span>
            <span className="text-ink-soft">
              {" "}
              · {t(`Week ${week + 1} of ${club.sections.length}`, `সপ্তাহ ${num(week + 1)}/${num(club.sections.length)}`)}
            </span>
          </p>
        )}
        <div className="mt-3 flex items-center justify-between gap-3">
          <span className="flex items-center gap-1 text-sm text-ink-soft">
            {club.privacy === "Request" ? (
              <>
                <Lock size={12} aria-hidden />
                <span className="sr-only">{t("Request to join", "অনুরোধে যোগ")}, </span>
              </>
            ) : (
              <UsersRound size={12} aria-hidden />
            )}
            {club.cap ? `${num(members)}/${num(club.cap)}` : count(members)} {t("members", "সদস্য")}
          </span>
          <JoinButton state={state} request={club.privacy === "Request"} full={full} club onClick={onJoin} className="relative z-10" />
        </div>
      </div>
    </li>
  );
}
