"use client";

import { CalendarDays, Check, MapPin, MessageSquare, SendHorizontal } from "lucide-react";
import Link from "next/link";
import { notFound, useParams } from "next/navigation";
import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import { useToast } from "@/components/toast";
import { Avatar, BackButton, Badge, Button, EmptyState, PageTitle, Progress, Tabs } from "@/components/ui";
import { getBook } from "@/lib/mock-data";
import { getClub } from "@/lib/mock/clubs";

type Tab = "schedule" | "board" | "members";

export default function ClubPage() {
  const { id } = useParams<{ id: string }>();
  const club = getClub(id);
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("schedule");
  const [done, setDone] = useState<Set<number>>(new Set([0]));
  const [rsvp, setRsvp] = useState(false);
  const [posts, setPosts] = useState(club?.posts ?? []);
  const [text, setText] = useState("");
  if (!club) notFound();

  const book = getBook(club.bookId);
  const pct = (done.size / club.schedule.length) * 100;

  return (
    <>
      <BackButton href="/clubs" />
      <PageTitle subtitle={`${club.members} members`}>{club.name}</PageTitle>

      <div className="flex gap-4 rounded-2xl bg-forest p-4 text-on-forest shadow-sm">
        {book && (
          <Link href={`/book/${book.id}`} aria-label={book.title} className="shrink-0 rounded-md">
            <BookCover book={book} size="sm" />
          </Link>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-xs text-on-forest/85">Now reading</p>
          <p className="break-words font-serif text-xl">{book?.title}</p>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-on-forest/25" aria-hidden>
            <div className="h-full rounded-full bg-gold transition-[width] duration-500" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-1 text-xs text-on-forest/85">{Math.round(pct)}% of schedule</p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface p-4 shadow-xs">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-forest-soft text-forest" aria-hidden>
          <CalendarDays size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-medium">{club.meeting.when}</p>
          <p className="flex items-center gap-1 text-sm text-ink-soft">
            <MapPin size={12} aria-hidden className="shrink-0" />
            <span className="min-w-0 truncate">
              {club.meeting.where} · {club.meeting.going + (rsvp ? 1 : 0)} going
            </span>
          </p>
        </div>
        <Button
          size="sm"
          variant={rsvp ? "outline" : "primary"}
          aria-pressed={rsvp}
          onClick={() => {
            setRsvp(!rsvp);
            toast(rsvp ? "RSVP removed" : "You're going", rsvp ? "info" : "success");
          }}
        >
          {rsvp ? (
            <>
              <Check size={16} aria-hidden /> Going
            </>
          ) : (
            "RSVP"
          )}
        </Button>
      </div>

      <div className="mt-6">
        <Tabs
          tabs={[
            { id: "schedule", label: "Schedule" },
            { id: "board", label: "Board" },
            { id: "members", label: "Members" },
          ]}
          value={tab}
          onChange={setTab}
          label="Club"
        />
      </div>

      {tab === "schedule" && (
        <>
          <ul className="flex flex-col gap-2">
            {club.schedule.map((s, n) => {
              const on = done.has(n);
              return (
                <li key={s.week}>
                  <button
                    onClick={() =>
                      setDone((d) => {
                        const x = new Set(d);
                        if (x.has(n)) x.delete(n);
                        else x.add(n);
                        return x;
                      })
                    }
                    aria-pressed={on}
                    className={`flex w-full items-center gap-3 rounded-2xl border p-4 text-left transition-colors ${
                      on ? "border-forest/40 bg-forest-soft/50" : "border-line bg-surface hover:border-line-strong hover:bg-surface-2"
                    }`}
                  >
                    <span
                      aria-hidden
                      className={`grid size-7 shrink-0 place-items-center rounded-full border-2 transition-colors ${
                        on ? "border-forest bg-forest text-on-forest" : "border-line-strong/60"
                      }`}
                    >
                      {on && <Check size={14} className="pop" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block font-medium ${on ? "text-ink-soft line-through decoration-ink-soft/50" : ""}`}>
                        {s.week} · {s.part}
                      </span>
                      <span className="text-sm text-ink-soft">Due {s.due}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <Progress value={pct} className="mt-4" />
        </>
      )}

      {tab === "board" && (
        <>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!text.trim()) return;
              setPosts((p) => [{ user: "You", handle: "me", text: text.trim(), ago: "now" }, ...p]);
              setText("");
              toast("Posted", "success");
            }}
          >
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Post to the club"
              aria-label="Post to the club"
              enterKeyHint="send"
              className="h-11 min-w-0 flex-1 rounded-full border border-line-strong/50 bg-surface px-4 text-ink outline-none transition-colors placeholder:text-ink-soft/70 hover:border-line-strong"
            />
            <button
              type="submit"
              aria-label="Send"
              title="Send"
              disabled={!text.trim()}
              className="grid size-11 shrink-0 place-items-center rounded-full bg-forest text-on-forest shadow-sm transition hover:brightness-110 disabled:opacity-40 disabled:shadow-none"
            >
              <SendHorizontal size={18} aria-hidden />
            </button>
          </form>
          {posts.length === 0 ? (
            <div className="mt-4">
              <EmptyState compact icon={MessageSquare} title="No posts yet" />
            </div>
          ) : (
            <ul className="mt-2 divide-y divide-line">
              {posts.map((p) => (
                <li key={p.user + p.text} className="flex gap-3 py-4">
                  <Avatar name={p.user} size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm">
                      {p.handle === "me" ? (
                        <b>{p.user}</b>
                      ) : (
                        <Link href={`/u/${p.handle}`} className="font-semibold underline-offset-4 hover:underline">
                          {p.user}
                        </Link>
                      )}{" "}
                      <span className="text-ink-soft">· {p.ago}</span>
                    </p>
                    <p className="break-words text-body">{p.text}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {tab === "members" && (
        <ul className="divide-y divide-line">
          {club.people.map((m) => (
            <li key={m.handle}>
              <Link
                href={`/u/${m.handle}`}
                className="-mx-2 flex min-h-14 items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-surface-2"
              >
                <Avatar name={m.name} size="sm" />
                <span className="min-w-0 flex-1 truncate font-medium">{m.name}</span>
                {m.role && <Badge tone="forest">{m.role}</Badge>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
