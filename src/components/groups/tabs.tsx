"use client";

// The tabs of a group's page: Talk (or Posts), Books, Members (D-083).

import { By } from "@/components/names";
import { BookPlus, ChevronUp, MessagesSquare, Plus, Search, Trash2, UsersRound, Vote } from "lucide-react";
import Link from "@/components/link";
import { useDeferredValue, useEffect, useRef, useState } from "react";
import { BookCover } from "@/components/book-cover";
import { guestMay } from "@/components/guest-gate";
import { useNum, useT } from "@/components/i18n";
import { meApi } from "@/components/me-data";
import { Sheet } from "@/components/sheet";
import { ShelfBooks } from "@/components/shelf/shelf-books";
import { ReaderRow } from "@/components/social/reader-row";
import { useRead } from "@/components/social/use-read";
import { useToast } from "@/components/toast";
import { Badge, Button, EmptyState, ErrorState, IconButton, SkeletonList, buttonClass, field } from "@/components/ui";
import { type GroupBooks, type GroupMember, type GroupPage, type GroupPeople, type Thread, type ThreadList, isIn, runs } from "@/lib/groups";
import { bookHref } from "@/lib/links";
import { BookField } from "./book-field";
import { ThreadSheet } from "./forms";
import { ThreadCards, threadHref, useBooks } from "./parts";
import { StartReading } from "./reading";
import { useRouter } from "next/navigation";

const label = "mb-2 font-display text-xs font-semibold uppercase tracking-wider text-ink-soft";

export function TalkTab({ g }: { g: GroupPage }) {
  const t = useT();
  const router = useRouter();
  const [writing, setWriting] = useState(false);
  const { data, failed, retry } = useRead<ThreadList>(`/api/groups/${g.id}/threads`);
  const [older, setOlder] = useState<{ list: Thread[]; page: number; more: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const mayWrite = !g.readOnly && !g.mutedUntil && (g.channel ? runs(g.me) : isIn(g.me));
  const more = older?.more ?? data?.more;
  const next = async () => {
    setBusy(true);
    const page = (older?.page ?? 0) + 1;
    const r = await fetch(`/api/groups/${g.id}/threads?page=${page}`, { cache: "no-store" }).catch(() => null);
    setBusy(false);
    if (!r?.ok) return;
    const d = (await r.json()) as ThreadList;
    // A reply since the first page can move a thread down into this one.
    setOlder((o) => ({ list: [...(o?.list ?? []), ...d.threads], page, more: d.more }));
  };
  const seen = new Set<string>();
  const list = [...(data?.threads ?? []), ...(older?.list ?? [])].filter((x) => !seen.has(x.id) && seen.add(x.id));
  return (
    <>
      {mayWrite && (
        <Button className="mb-4 w-full sm:w-auto" onClick={() => setWriting(true)}>
          <Plus size={18} aria-hidden /> {g.channel ? t("New post", "নতুন পোস্ট") : t("New thread", "নতুন আলোচনা")}
        </Button>
      )}
      {!data ? (
        failed ? <ErrorState onRetry={retry} /> : <SkeletonList rows={3} />
      ) : list.length ? (
        <ThreadCards list={list} />
      ) : (
        <EmptyState compact icon={MessagesSquare} title={g.channel ? t("No posts yet", "এখনো কোনো পোস্ট নেই") : t("No threads yet", "এখনো কোনো আলোচনা নেই")} />
      )}
      {more && (
        <Button variant="outline" className="mt-4 w-full" loading={busy} onClick={next}>
          {t("Older", "আরও পুরোনো")}
        </Button>
      )}
      <ThreadSheet group={g} open={writing} onClose={() => setWriting(false)} onDone={(id) => router.push(threadHref(id))} />
    </>
  );
}

export function BooksTab({ g, onChange }: { g: GroupPage; onChange: () => void }) {
  const t = useT();
  const num = useNum();
  const toast = useToast();
  const { data, failed, retry } = useRead<GroupBooks>(`/api/groups/${g.id}/books`);
  const [seen, setSeen] = useState<GroupBooks | null>(null);
  if (data && data !== seen) setSeen(data);
  const list = data ?? seen;
  const [sheet, setSheet] = useState<"suggest" | { start?: string } | null>(null);
  const book = useBooks([...(list?.suggested ?? []).map((s) => s.book.id), ...(list?.past ?? []).map((p) => p.book.id)]);
  const mine = isIn(g.me) && !g.readOnly && !g.mutedUntil;
  const act = async (action: string, workId: string) => {
    const r = await meApi("POST", `/api/me/groups/${g.id}/suggestions`, { action, workId });
    if (!r.ok) toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
    retry();
    return r.ok;
  };
  if (!list) return failed ? <ErrorState onRetry={retry} /> : <SkeletonList rows={3} />;
  const last = list.past[0];
  return (
    <div className="flex flex-col gap-8">
      <section>
        <h2 className={label}>{t("What should we read next?", "এরপর কোন বই?")}</h2>
        {list.suggested.length ? (
          <ul className="divide-y divide-line">
            {list.suggested.map((s) => {
              const b = book(s.book.id);
              return (
                <li key={s.book.id} className="flex items-center gap-3 py-2">
                  <Link href={bookHref(s.book.id)} className="-mx-1 flex min-w-0 flex-1 items-center gap-3 rounded-xl p-1 hover:bg-surface-2">
                    <span className="w-10 shrink-0">{b && <BookCover book={b} size="sm" fill />}</span>
                    <span className="min-w-0">
                      <span className="line-clamp-2 break-words font-serif leading-snug">{b?.title ?? s.book.title}</span>
                      <span className="block truncate text-xs text-ink-soft"><By b={b} /></span>
                    </span>
                  </Link>
                  {mine && (s.mine || runs(g.me)) && (
                    <IconButton label={t("Remove suggestion", "প্রস্তাব সরান")} onClick={() => void act("remove", s.book.id)} className="text-ink-soft">
                      <Trash2 size={16} aria-hidden />
                    </IconButton>
                  )}
                  {runs(g.me) && mine && !g.read && (
                    <Button size="sm" variant="outline" className="shrink-0" onClick={() => setSheet({ start: s.book.id })}>
                      {t("Read", "পড়ি")}
                    </Button>
                  )}
                  <button
                    type="button"
                    aria-pressed={s.voted}
                    disabled={!mine}
                    aria-label={t(`Vote (${s.votes})`, `ভোট (${num(s.votes)})`)}
                    onClick={() => void act(s.voted ? "unvote" : "vote", s.book.id)}
                    className={buttonClass(s.voted ? "primary" : "outline", "sm", "shrink-0 gap-1 px-3 tabular-nums disabled:opacity-100")}
                  >
                    <ChevronUp size={16} aria-hidden /> {num(s.votes)}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState compact icon={Vote} title={t("No suggestions yet", "এখনো কোনো প্রস্তাব নেই")} />
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          {mine && (
            <Button variant="secondary" size="sm" onClick={() => setSheet("suggest")}>
              <Plus size={15} aria-hidden /> {t("Suggest a book", "বই প্রস্তাব করুন")}
            </Button>
          )}
          {mine && runs(g.me) && !g.read && (
            <Button variant="outline" size="sm" onClick={() => setSheet({})}>
              <BookPlus size={15} aria-hidden /> {t("Read a book together", "একসাথে বই পড়ুন")}
            </Button>
          )}
        </div>
      </section>

      {list.past.length > 0 && (
        <section>
          <h2 className={label}>
            {t("Read together", "একসাথে পড়া")} · <span className="tabular-nums">{num(list.past.length)}</span>
          </h2>
          {last && mine && (
            <Link href={bookHref(last.book.id)} className="mb-3 inline-flex min-h-9 max-w-full items-center text-sm font-medium text-forest hover:underline">
              <span className="truncate">{t(`Rate ${book(last.book.id)?.title ?? last.book.title}`, `${book(last.book.id)?.title ?? last.book.title}: রেটিং দিন`)}</span>
            </Link>
          )}
          <ShelfBooks bookIds={list.past.map((p) => p.book.id)} view="covers" />
        </section>
      )}

      <Sheet open={sheet === "suggest"} onClose={() => setSheet(null)} title={t("Suggest a book", "বই প্রস্তাব করুন")}>
        {sheet === "suggest" && (
          <BookField
            onChange={(id) => {
              if (!id) return;
              void act("suggest", id).then((ok) => ok && toast(t("Suggested, with your vote", "প্রস্তাব করা হয়েছে, আপনার ভোটসহ"), "success"));
              setSheet(null);
            }}
          />
        )}
      </Sheet>
      <Sheet open={typeof sheet === "object" && sheet !== null} onClose={() => setSheet(null)} title={t("Read a book together", "একসাথে বই পড়ুন")}>
        {typeof sheet === "object" && sheet && (
          <StartReading
            g={g}
            first={sheet.start}
            onDone={() => {
              setSheet(null);
              onChange();
              retry();
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

export function MembersTab({ g, onAct }: { g: GroupPage; onAct?: (m: GroupMember) => void }) {
  const t = useT();
  const num = useNum();
  const [q, setQ] = useState("");
  const asked = useDeferredValue(q.trim());
  const { data, failed, retry } = useRead<GroupPeople>(`/api/groups/${g.id}/members?q=${encodeURIComponent(asked)}`);
  const [seen, setSeen] = useState<GroupPeople | null>(null);
  if (data && data !== seen) setSeen(data);
  const list = data ?? seen;
  // Someone was made a moderator, muted or removed: the page asked again, so does this list.
  const page = useRef(g);
  useEffect(() => {
    if (page.current === g) return;
    page.current = g;
    retry();
  }, [g, retry]);
  if (!list) return failed ? <ErrorState onRetry={retry} /> : <SkeletonList rows={4} />;
  const role = { owner: t("Owner", "মালিক"), mod: t("Moderator", "মডারেটর"), member: null };
  const why = (m: GroupMember) =>
    m.why?.same ? t(`Also reading ${m.why.same.title}`, `${m.why.same.title} পড়ছেন`) : m.why?.common ? t(`${m.why.common} books in common`, `${num(m.why.common)}টি বই মিলেছে`) : undefined;
  return (
    <>
      {list.total > 8 && (
        <div className="relative mb-3">
          <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Find a member", "সদস্য খুঁজুন")} aria-label={t("Find a member", "সদস্য খুঁজুন")} className={`${field} pl-11`} />
        </div>
      )}
      {!list.members.length && <EmptyState compact icon={UsersRound} title={t("Nobody found", "কাউকে পাওয়া যায়নি")} />}
      <ul className="divide-y divide-line">
        {list.members.map((m) => (
          <li key={m.handle}>
            <ReaderRow
              r={m}
              self={m.me}
              why={why(m)}
              extra={
                <>
                  {role[m.role] && <Badge tone="forest">{role[m.role]}</Badge>}
                  {m.muted && <Badge>{t("Muted", "মিউট")}</Badge>}
                  {onAct && !m.me && m.role !== "owner" && (g.me === "owner" || m.role === "member") && (
                    <Button size="sm" variant="outline" onClick={() => guestMay("social") && onAct(m)}>
                      {t("Manage", "ব্যবস্থাপনা")}
                    </Button>
                  )}
                </>
              }
            />
          </li>
        ))}
      </ul>
    </>
  );
}
