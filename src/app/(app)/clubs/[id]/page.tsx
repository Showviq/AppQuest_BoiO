"use client";

// Book club: read ONE book together on a schedule. Weekly sections with
// check-ins, per-section discussion (hidden until you reach that section),
// meetings with RSVP, past reads and a poll for the next book.

import { Check, Eye, Lock, MapPin, MessageSquare, TriangleAlert, Video, Vote } from "lucide-react";
import Link from "next/link";
import { notFound, useParams } from "next/navigation";
import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import { useNum, useT } from "@/components/i18n";
import { Sheet } from "@/components/sheet";
import { Comments } from "@/components/social/comments";
import { useCount, useDate } from "@/components/social/community-format";
import { useCommunity } from "@/components/social/community-store";
import { JoinButton, OfficialBadge, RoleBadge, useSection } from "@/components/social/community-ui";
import { useToast } from "@/components/toast";
import { Avatar, BackButton, Badge, Button, EmptyState, Rail, Tabs } from "@/components/ui";
import { useTerm } from "@/lib/i18n-terms";
import { getBook } from "@/lib/mock-data";
import { currentSection, myClubIds } from "@/lib/mock/clubs";
import { nameOf } from "@/lib/mock/social";
import { bookHref } from "@/lib/links";

type Tab = "schedule" | "members" | "next";
const label = "mb-2 font-display text-xs font-semibold uppercase tracking-wider text-ink-soft";

export default function ClubPage() {
  const { id } = useParams<{ id: string }>();
  const t = useT();
  const num = useNum();
  const count = useCount();
  const date = useDate();
  const term = useTerm();
  const section = useSection();
  const toast = useToast();
  const c = useCommunity();
  const [tab, setTab] = useState<Tab>("schedule");
  const [open, setOpen] = useState<number | null>(null);
  const [peek, setPeek] = useState<Set<number>>(new Set());

  const club = c.getClub(id);
  if (!club) {
    if (c.ready) notFound();
    return null;
  }

  const me = c.clubState(club);
  const inClub = me === "member" || me === "mod" || me === "admin";
  const done = c.checkedIn(club.id);
  const now = currentSection(club);
  const book = getBook(club.bookId);
  const total = club.sections.length;
  const pct = inClub ? (done.size / total) * 100 : 0;
  const members = club.members + ((me === "member" || me === "mod") && !myClubIds.includes(club.id) ? 1 : 0);
  const full = club.cap !== undefined && members >= club.cap;
  const going = c.rsvp.includes(club.id);
  const nextUp = club.sections.findIndex((_, i) => !done.has(i));
  const myVote = c.votes[club.id];
  const votes = club.poll.map((o) => ({ ...o, votes: o.votes + (myVote === o.bookId ? 1 : 0) }));
  const maxVotes = Math.max(1, ...votes.map((o) => o.votes));
  const people = [club.host, ...(club.mods ?? []), ...club.people].filter((h) => h !== "me");

  const join = () => {
    const before = me;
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
  const checkIn = (i: number) => {
    const on = !done.has(i);
    c.setCheckIn(club.id, i, on);
    if (on) toast(t(`Done with Week ${i + 1}`, `সপ্তাহ ${num(i + 1)} শেষ`), "success");
  };

  return (
    <>
      <BackButton href="/community?tab=clubs" />
      <div className="mb-4 pt-2">
        <h1 className="break-words font-serif text-3xl leading-tight tracking-tight lg:text-4xl">{club.name}</h1>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-soft">
          {club.official && <OfficialBadge by={club.official} />}
          {club.official && <span>{club.official} ·</span>}
          <span>
            {t("Host", "হোস্ট")}:{" "}
            {club.host === "me" ? (
              t("You", "আপনি")
            ) : (
              <Link href={`/u/${club.host}`} className="font-medium text-ink underline-offset-4 hover:underline">
                {nameOf(club.host)}
              </Link>
            )}
          </span>
          <span>
            · {club.cap ? `${num(members)}/${num(club.cap)}` : count(members)} {t("members", "সদস্য")}
          </span>
          {club.privacy === "Request" && (
            <span className="flex items-center gap-1">
              · <Lock size={12} aria-hidden /> {t("Request to join", "অনুরোধে যোগ")}
            </span>
          )}
        </div>
        {club.about && <p className="mt-2 break-words text-body text-ink-soft">{club.about}</p>}
        <div className="mt-3 flex items-center gap-2">
          {me === "admin" ? (
            <RoleBadge role="admin" club />
          ) : (
            <JoinButton state={me} request={club.privacy === "Request"} full={full} club onClick={join} />
          )}
          {me === "mod" && <RoleBadge role="mod" />}
        </div>
      </div>

      <div className="flex gap-4 rounded-2xl bg-forest p-4 text-on-forest shadow-sm">
        {book && (
          <Link href={bookHref(book.id)} aria-label={book.title} className="shrink-0 rounded-md">
            <BookCover book={book} size="sm" />
          </Link>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-xs text-on-forest/85">{t("Now reading", "এখন পড়ছে")}</p>
          <p className="break-words font-serif text-xl">{book?.title}</p>
          <p className="mt-1 text-xs text-on-forest/85">
            {t(`Club is on Week ${now + 1} of ${total}`, `ক্লাব এখন সপ্তাহ ${num(now + 1)}/${num(total)}`)}
          </p>
          {inClub && (
            <>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-on-forest/25" aria-hidden>
                <div className="h-full rounded-full bg-gold transition-[width] duration-500" style={{ width: `${pct}%` }} />
              </div>
              <p className="mt-1 text-xs text-on-forest/85">
                {t(`You: ${done.size} of ${total} done`, `আপনি: ${num(done.size)}/${num(total)} শেষ`)}
              </p>
            </>
          )}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface p-4 shadow-xs">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-forest-soft text-forest" aria-hidden>
          {club.meeting.mode === "online" ? <Video size={20} /> : <MapPin size={20} />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-medium">{date(club.meeting.at, true)}</p>
          <p className="truncate text-sm text-ink-soft">
            {club.meeting.mode === "online" ? term("Online") : `${t("In person", "সরাসরি")} · ${term(club.meeting.place ?? "")}`} ·{" "}
            {num(club.meeting.going + (going ? 1 : 0))} {t("going", "যাচ্ছেন")}
          </p>
        </div>
        {inClub && (
          <Button
            size="sm"
            variant={going ? "outline" : "primary"}
            aria-pressed={going}
            onClick={() => {
              c.toggleRsvp(club.id);
              toast(going ? t("Removed", "বাতিল হলো") : t("You're going", "আপনি যাচ্ছেন"), going ? "info" : "success");
            }}
          >
            {going ? (
              <>
                <Check size={16} aria-hidden /> {t("Going", "যাচ্ছি")}
              </>
            ) : (
              t("I'm going", "যাব")
            )}
          </Button>
        )}
      </div>

      <div className="mt-6">
        <Tabs
          label={t("Club", "ক্লাব")}
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "schedule", label: t("Schedule", "সময়সূচি") },
            { id: "members", label: t("Members", "সদস্য") },
            { id: "next", label: t("Next book", "পরের বই") },
          ]}
        />
      </div>

      {tab === "schedule" && (
        <>
          {inClub && nextUp !== -1 && (
            <Button className="mb-3 w-full" onClick={() => checkIn(nextUp)}>
              <Check size={18} aria-hidden /> {t(`I'm done with Week ${nextUp + 1}`, `সপ্তাহ ${num(nextUp + 1)} শেষ করেছি`)}
            </Button>
          )}
          <ul className="flex flex-col gap-2">
            {club.sections.map((s, i) => {
              const on = done.has(i);
              const { week, part } = section(s, i);
              const posts = club.discussion[i]?.length ?? 0;
              return (
                <li
                  key={i}
                  className={`flex items-center gap-3 rounded-2xl border p-3 transition-colors ${
                    on ? "border-forest/40 bg-forest-soft/50" : "border-line bg-surface"
                  }`}
                >
                  {inClub ? (
                    <button
                      type="button"
                      onClick={() => checkIn(i)}
                      aria-pressed={on}
                      aria-label={`${week}: ${on ? t("done", "শেষ") : t("mark done", "শেষ চিহ্নিত করুন")}`}
                      className="grid size-11 shrink-0 place-items-center rounded-full"
                    >
                      <span
                        aria-hidden
                        className={`grid size-7 place-items-center rounded-full border-2 transition-colors ${
                          on ? "border-forest bg-forest text-on-forest" : "border-line-strong/60"
                        }`}
                      >
                        {on && <Check size={14} className="pop" />}
                      </span>
                    </button>
                  ) : (
                    <span aria-hidden className="w-1" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2 font-medium">
                      {week} · {part}
                      {i === now && <Badge tone="gold">{t("This week", "এই সপ্তাহ")}</Badge>}
                    </span>
                    <span className="text-sm text-ink-soft">
                      {t("Due", "শেষ তারিখ")} {date(s.due)}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setOpen(i)}
                    className="flex h-11 shrink-0 items-center gap-1 rounded-full px-3 text-sm text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink"
                    aria-label={`${week}: ${t("discussion", "আলোচনা")}, ${num(posts)}`}
                  >
                    {!on && posts > 0 && <Lock size={13} aria-hidden />}
                    <MessageSquare size={15} aria-hidden /> {num(posts)}
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {tab === "members" && (
        <ul className="divide-y divide-line">
          {inClub && (
            <li className="flex min-h-14 items-center gap-3 py-2">
              <Avatar name={t("You", "আপনি")} size="sm" />
              <span className="min-w-0 flex-1 truncate font-medium">{t("You", "আপনি")}</span>
              {(me === "admin" || me === "mod") && <RoleBadge role={me} club />}
            </li>
          )}
          {people.map((h) => (
            <li key={h}>
              <Link href={`/u/${h}`} className="-mx-2 flex min-h-14 items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-surface-2">
                <Avatar name={nameOf(h)} size="sm" />
                <span className="min-w-0 flex-1 truncate font-medium">{nameOf(h)}</span>
                {h === club.host ? <RoleBadge role="admin" club /> : (club.mods ?? []).includes(h) && <RoleBadge role="mod" club />}
              </Link>
            </li>
          ))}
        </ul>
      )}

      {tab === "next" && (
        <div className="flex flex-col gap-8">
          <section>
            <h2 className={label}>{t("Vote for the next book", "পরের বইয়ের ভোট")}</h2>
            {votes.length === 0 ? (
              <EmptyState compact icon={Vote} title={t("No poll yet", "এখনো ভোট শুরু হয়নি")} />
            ) : (
              <ul className="flex flex-col gap-2">
                {votes.map((o) => {
                  const b = getBook(o.bookId);
                  if (!b) return null;
                  const mine = myVote === o.bookId;
                  return (
                    <li key={o.bookId}>
                      <button
                        type="button"
                        disabled={!inClub}
                        aria-pressed={mine}
                        onClick={() => {
                          c.vote(club.id, o.bookId);
                          toast(t("Vote saved", "ভোট দেওয়া হয়েছে"), "success");
                        }}
                        className={`relative flex w-full items-center gap-3 overflow-hidden rounded-2xl border p-3 text-left transition-colors disabled:cursor-default ${
                          mine ? "border-forest" : "border-line hover:border-line-strong"
                        }`}
                      >
                        {myVote && (
                          <span aria-hidden className="absolute inset-y-0 left-0 bg-forest-soft/70" style={{ width: `${(o.votes / maxVotes) * 100}%` }} />
                        )}
                        <span className="relative w-10 shrink-0">
                          <BookCover book={b} size="sm" fill />
                        </span>
                        <span className="relative min-w-0 flex-1">
                          <span className="block break-words font-serif">{b.title}</span>
                          <span className="text-sm text-ink-soft">{b.author}</span>
                        </span>
                        {myVote && (
                          <span className="relative shrink-0 text-sm tabular-nums text-ink-soft">
                            {num(o.votes)} {t("votes", "ভোট")}
                          </span>
                        )}
                        {mine && <Check size={16} className="relative shrink-0 text-forest" aria-hidden />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {!inClub && votes.length > 0 && <p className="mt-2 text-xs text-ink-soft">{t("Members vote", "সদস্যরা ভোট দেন")}</p>}
          </section>

          <section>
            <h2 className={label}>{t("Past reads", "আগে পড়া")}</h2>
            {club.past.length === 0 ? (
              <EmptyState compact title={t("First book in progress", "প্রথম বই চলছে")} />
            ) : (
              <Rail className="gap-3" label={t("Past reads", "আগে পড়া")}>
                {club.past.map((bid) => {
                  const b = getBook(bid);
                  return (
                    b && (
                      <li key={bid} className="w-14 shrink-0">
                        <Link href={bookHref(bid)} aria-label={b.title} className="block rounded-md">
                          <BookCover book={b} size="sm" />
                        </Link>
                      </li>
                    )
                  );
                })}
              </Rail>
            )}
          </section>
        </div>
      )}

      <Sheet
        open={open !== null}
        onClose={() => setOpen(null)}
        title={open !== null ? `${section(club.sections[open], open).week} · ${t("Discussion", "আলোচনা")}` : ""}
      >
        {open !== null &&
          (done.has(open) || peek.has(open) ? (
            <Comments
              key={open}
              initial={(club.discussion[open] ?? []).map((p, k) => ({
                id: `${open}-${k}`,
                user: p.handle === "me" ? t("You", "আপনি") : nameOf(p.handle),
                handle: p.handle,
                text: p.text,
                ago: p.ago,
              }))}
              sticky={false}
            />
          ) : (
            <div className="flex flex-col items-center gap-3 py-6 text-center">
              <span className="grid size-12 place-items-center rounded-full bg-danger-soft text-danger">
                <TriangleAlert size={22} aria-hidden />
              </span>
              <p className="font-medium">
                {t(`Spoilers for Week ${open + 1}`, `সপ্তাহ ${num(open + 1)}-এর স্পয়লার`)}
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                {inClub && (
                  <Button onClick={() => checkIn(open)}>
                    <Check size={16} aria-hidden /> {t("I'm done with it", "শেষ করেছি")}
                  </Button>
                )}
                <Button variant="outline" onClick={() => setPeek((p) => new Set(p).add(open))}>
                  <Eye size={16} aria-hidden /> {t("Show anyway", "তবুও দেখুন")}
                </Button>
              </div>
            </div>
          ))}
      </Sheet>
    </>
  );
}
