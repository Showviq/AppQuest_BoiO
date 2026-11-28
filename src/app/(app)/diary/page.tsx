"use client";

import { CalendarCheck, Flame, NotebookPen, Plus, Timer } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import { allSessions, readingStreak, useLibrary } from "@/components/library-store";
import { Sheet } from "@/components/sheet";
import { useToast } from "@/components/toast";
import { Accordion, BackButton, Button, Card, EmptyState, Field, PageTitle, Stat, Tabs, field, textareaField } from "@/components/ui";
import { getBook } from "@/lib/mock-data";

const DAY = 86_400_000;
const dayLabel = (t: number) => {
  const d = Math.floor(Date.now() / DAY) - Math.floor(t / DAY);
  if (d === 0) return "Today";
  if (d === 1) return "Yesterday";
  return new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
};

export default function Diary() {
  const { library, logSession, addNote, set } = useLibrary();
  const toast = useToast();
  const [tab, setTab] = useState<"log" | "notes">("log");
  const [sheet, setSheet] = useState<"session" | "note" | null>(null);

  const active = Object.entries(library).filter(([, e]) => ["reading", "rereading", "onhold"].includes(e.shelf));
  const [bookId, setBookId] = useState(active[0]?.[0] ?? "himu");
  const [pages, setPages] = useState(10);
  const [minutes, setMinutes] = useState(20);
  const [note, setNote] = useState("");

  const sessions = allSessions(library);
  const streak = readingStreak(library);
  const weekStart = Date.now() - 7 * DAY;
  const week = sessions.filter((s) => s.date >= weekStart);
  const notes = Object.entries(library)
    .flatMap(([id, e]) => (e.notes ?? []).map((n) => ({ bookId: id, ...n })))
    .sort((a, b) => b.date - a.date);

  // last 7 days dots
  const today = Math.floor(Date.now() / DAY);
  const days = new Set(sessions.map((s) => Math.floor(s.date / DAY)));
  const dots = Array.from({ length: 7 }, (_, i) => today - 6 + i);

  return (
    <>
      <BackButton href="/library" />
      <PageTitle
        action={
          <Button size="sm" className="min-h-10" onClick={() => setSheet(tab === "notes" ? "note" : "session")}>
            <Plus size={16} aria-hidden /> {tab === "notes" ? "Note" : "Log"}
          </Button>
        }
      >
        Diary
      </PageTitle>

      <div className="rounded-2xl bg-forest p-4 text-on-forest shadow-sm">
        <div className="flex items-center gap-3">
          <Flame size={32} className="text-gold" aria-hidden />
          <div>
            <p className="text-3xl font-semibold leading-none tabular-nums">{streak}</p>
            <p className="text-sm opacity-90">day streak</p>
          </div>
        </div>
        <ul className="mt-4 flex justify-between" aria-label="Last 7 days">
          {dots.map((d) => (
            <li key={d} className="flex flex-col items-center gap-1 text-2xs opacity-90">
              <span
                aria-hidden
                className={`grid size-7 place-items-center rounded-full ${days.has(d) ? "bg-gold text-forest" : "border border-on-forest/30"}`}
              >
                {days.has(d) && <Flame size={14} />}
              </span>
              <span aria-hidden>{new Date(d * DAY).toLocaleDateString("en-GB", { weekday: "narrow" })}</span>
              <span className="sr-only">
                {new Date(d * DAY).toLocaleDateString("en-GB", { weekday: "long" })}: {days.has(d) ? "read" : "no reading"}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <Card className="my-6 grid grid-cols-3 divide-x divide-line py-4">
        <Stat value={week.length} label="Sessions · 7d" />
        <Stat value={week.reduce((n, s) => n + s.pages, 0)} label="Pages · 7d" />
        <Stat value={`${Math.round(week.reduce((n, s) => n + s.minutes, 0) / 60 * 10) / 10}h`} label="Time · 7d" />
      </Card>

      <Tabs
        label="Diary"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "log", label: "Sessions" },
          { id: "notes", label: `Notes ${notes.length}` },
        ]}
      />

      {tab === "log" ? (
        sessions.length === 0 ? (
          <EmptyState
            compact
            icon={CalendarCheck}
            title="No sessions yet"
            action={
              <Button size="sm" onClick={() => setSheet("session")}>
                <Plus size={16} aria-hidden /> Log
              </Button>
            }
          />
        ) : (
          <ul className="divide-y divide-line">
            {sessions.map((s, i) => {
              const b = getBook(s.bookId);
              if (!b) return null;
              return (
                <li key={i} className="flex items-center gap-3 py-3">
                  <BookCover book={b} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-serif">{b.title}</p>
                    <p className="flex items-center gap-1 text-sm tabular-nums text-ink-soft">
                      {s.pages} pages · <Timer size={13} aria-hidden /> {s.minutes}m
                    </p>
                  </div>
                  <span className="shrink-0 text-xs text-ink-soft">{dayLabel(s.date)}</span>
                </li>
              );
            })}
          </ul>
        )
      ) : notes.length === 0 ? (
        <EmptyState
          compact
          icon={NotebookPen}
          title="No notes yet"
          action={
            <Button size="sm" onClick={() => setSheet("note")}>
              <Plus size={16} aria-hidden /> Note
            </Button>
          }
        />
      ) : (
        <Card className="px-4">
          {Object.entries(library)
            .filter(([, e]) => e.notes?.length)
            .map(([id, e]) => {
              const b = getBook(id);
              if (!b) return null;
              return (
                <Accordion key={id} title={b.title} meta={e.notes!.length} defaultOpen>
                  <ul className="flex flex-col gap-3">
                    {[...e.notes!].reverse().map((n, i) => (
                      <li key={i} className="border-l-2 border-gold pl-3">
                        <p className="font-serif text-ink">{n.text}</p>
                        <p className="text-xs">
                          {n.page ? `p. ${n.page} · ` : ""}
                          {dayLabel(n.date)}
                        </p>
                      </li>
                    ))}
                  </ul>
                  <Link
                    href={`/book/${id}`}
                    className="mt-2 inline-flex min-h-9 items-center text-sm font-medium text-forest underline-offset-4 hover:underline"
                  >
                    Open book
                  </Link>
                </Accordion>
              );
            })}
        </Card>
      )}

      <Sheet open={sheet !== null} onClose={() => setSheet(null)} title={sheet === "note" ? "New note" : "Log session"}>
        <Field label="Book">
          {(a) => (
            <select {...a} value={bookId} onChange={(e) => setBookId(e.target.value)} className={field}>
              {(active.length ? active : Object.entries(library)).map(([id]) => (
                <option key={id} value={id}>
                  {getBook(id)?.title ?? id}
                </option>
              ))}
            </select>
          )}
        </Field>

        {sheet === "session" ? (
          <div className="mt-4 grid grid-cols-2 gap-3">
            <Field label="Pages">
              {(a) => (
                <input
                  {...a}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={pages}
                  onChange={(e) => setPages(Math.max(1, Number(e.target.value) || 1))}
                  className={field}
                />
              )}
            </Field>
            <Field label="Minutes">
              {(a) => (
                <input
                  {...a}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={minutes}
                  onChange={(e) => setMinutes(Math.max(1, Number(e.target.value) || 1))}
                  className={field}
                />
              )}
            </Field>
          </div>
        ) : (
          <Field label="Note" className="mt-4">
            {(a) => (
              <textarea
                {...a}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={4}
                placeholder="Thought, line, page…"
                className={`${textareaField} resize-none`}
              />
            )}
          </Field>
        )}

        <Button
          className="mt-5 w-full"
          disabled={sheet === "note" && !note.trim()}
          onClick={() => {
            const b = getBook(bookId);
            const e = library[bookId];
            if (sheet === "session") {
              logSession(bookId, { date: Date.now(), pages, minutes });
              if (b && e) set(bookId, { page: Math.min(b.pages, e.page + pages) });
              toast("Session logged", "success");
            } else {
              addNote(bookId, { date: Date.now(), text: note.trim(), page: e?.page || undefined });
              setNote("");
              toast("Note saved", "success");
            }
            setSheet(null);
          }}
        >
          Save
        </Button>
      </Sheet>
    </>
  );
}
