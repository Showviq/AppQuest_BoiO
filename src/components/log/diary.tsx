"use client";

// The diary (docs/app/reading.md): every line can be opened, put right or deleted. One list for the
// Diary page and for one book, and the sheet with the days a book was read.

import { BookCheck, BookOpen, BookX, CalendarPlus, ChevronRight, FileText, NotebookPen, Plus, Star, Trash2 } from "lucide-react";
import Link from "@/components/link";
import { useMemo, useState } from "react";
import { useFmt, useNum, useT } from "@/components/i18n";
import { MyCover } from "@/components/library/my-cover";
import { useReading } from "@/components/library/use-reading";
import { useLibrary } from "@/components/library-store";
import { useFormatDate } from "@/components/log/review-card";
import { Sheet } from "@/components/sheet";
import { Accordion, Button, Counter, Field, IconButton, field, textareaField } from "@/components/ui";
import { dayKey, daysBetween } from "@/lib/dates";
import { bookHref } from "@/lib/links";
import { DIARY_NOTE_MAX } from "@/lib/limits";
import { type Book, getBook } from "@/lib/mock-data";
import { type DiaryLine, diaryLines, isFinish } from "@/lib/reading";

const icons = { started: BookOpen, pages: FileText, note: NotebookPen, finished: BookCheck, stopped: BookX };

function useLineText() {
  const t = useT();
  const num = useNum();
  return (l: DiaryLine) =>
    l.kind === "started"
      ? l.again ? t("Started again", "আবার পড়া শুরু") : t("Started", "পড়া শুরু")
      : l.kind === "finished"
        ? l.again ? t("Finished again", "আবার শেষ") : t("Finished", "শেষ")
        : l.kind === "stopped"
          ? `${t("Not finished", "অসমাপ্ত")}${l.page ? ` · ${t("p.", "পৃ.")} ${num(l.page)}` : ""}`
          : l.kind === "note"
            ? (l.text ?? "")
            : [l.pages ? `${num(l.pages)} ${l.pages === 1 ? t("page", "পৃষ্ঠা") : t("pages", "পৃষ্ঠা")}` : null, l.minutes ? `${num(l.minutes)} ${t("min", "মিনিট")}` : null].filter(Boolean).join(" · ");
}

export function useDayLabel() {
  const t = useT();
  const fmt = useFormatDate();
  const day = useFmt();
  const today = dayKey();
  return (d: string) => {
    const ago = daysBetween(d, today);
    return ago === 0 ? t("Today", "আজ") : ago === 1 ? t("Yesterday", "গতকাল") : d.slice(0, 4) === today.slice(0, 4) ? day.day(d) : fmt(d);
  };
}

/** Lines under their day. `book`: one book's own list, without covers and titles. */
export function DiaryDays({ lines, book = false }: { lines: DiaryLine[]; book?: boolean }) {
  const t = useT();
  const num = useNum();
  const label = useDayLabel();
  const text = useLineText();
  const [open, setOpen] = useState<DiaryLine | null>(null);
  const days = new Map<string, DiaryLine[]>();
  for (const l of lines) days.set(l.day, [...(days.get(l.day) ?? []), l]);
  return (
    <>
      <div className="flex flex-col gap-5">
        {[...days].map(([day, list]) => (
          <section key={day} aria-label={label(day)}>
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-soft">{label(day)}</h3>
            <ul className="divide-y divide-line">
              {list.map((l) => {
                const b = getBook(l.bookId);
                if (!b) return null;
                const Icon = icons[l.kind];
                return (
                  <li key={l.key} className="flex items-center gap-3">
                    {!book && (
                      <Link href={bookHref(b.id)} aria-label={b.title} className="shrink-0 py-2">
                        <MyCover book={b} size="sm" />
                      </Link>
                    )}
                    <button type="button" aria-haspopup="dialog" onClick={() => setOpen(l)} className="-mx-1 flex min-h-12 min-w-0 flex-1 items-center gap-2 rounded-xl px-1 py-2 text-left hover:bg-surface-2">
                      <span className="min-w-0 flex-1">
                        {!book && <span className="block truncate font-serif">{b.title}</span>}
                        <span className={`flex items-start gap-1.5 ${book ? "" : "text-sm"} ${l.kind === "note" ? "text-ink" : "text-ink-soft"}`}>
                          <Icon size={15} className={`mt-0.5 shrink-0 ${l.kind === "finished" ? "text-forest" : "text-ink-soft"}`} aria-hidden />
                          <span className={l.kind === "note" ? "line-clamp-3 whitespace-pre-line break-words font-serif" : "tabular-nums"}>{text(l)}</span>
                          {l.kind === "finished" && !!l.rating && (
                            <span className="inline-flex shrink-0 items-center gap-0.5 text-ink-soft">
                              <Star size={13} fill="currentColor" strokeWidth={0} className="text-gold" aria-hidden /> {num(l.rating)}
                            </span>
                          )}
                        </span>
                      </span>
                      <ChevronRight size={16} className="shrink-0 text-ink-soft" aria-label={t("Edit", "এডিট")} />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
      <Sheet open={open !== null} onClose={() => setOpen(null)} title={(open && getBook(open.bookId)?.title) || t("Diary", "ডায়েরি")}>
        {open && <EditLine key={open.key} line={open} onDone={() => setOpen(null)} />}
      </Sheet>
    </>
  );
}

function EditLine({ line, onDone }: { line: DiaryLine; onDone: () => void }) {
  const t = useT();
  const go = useReading();
  const [text, setText] = useState(line.text ?? "");
  const [pages, setPages] = useState(String(line.pages ?? 0));
  const [minutes, setMinutes] = useState(line.minutes ? String(line.minutes) : "");
  const [day, setDay] = useState(line.day);
  const n = (v: string, max: number) => Math.min(max, Math.max(0, Math.floor(Number(v) || 0)));
  const save = (gone: boolean) => {
    if (line.kind === "note") go.editNote(line.bookId, line.id, gone ? "" : text);
    else if (line.kind === "pages") go.editPages(line.bookId, line.id, gone ? { pages: 0, minutes: 0 } : { pages: n(pages, 100_000), minutes: n(minutes, 1440) });
    else if (line.kind === "started") go.setStarted(line.bookId, line.id, gone ? "" : day);
    else go.setDate(line.bookId, line.id, gone ? "" : day);
    onDone();
  };
  const dated = line.kind !== "note" && line.kind !== "pages";
  const empty = line.kind === "note" ? !text.trim() : line.kind === "pages" ? !n(pages, 1) && !n(minutes, 1) : !day;
  const box = (label: string, value: string, change: (v: string) => void, max: number) => (
    <Field label={label}>{(a) => <input {...a} type="number" inputMode="numeric" min={0} max={max} value={value} onChange={(e) => change(e.target.value)} className={field} />}</Field>
  );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!empty) save(false);
      }}
    >
      {line.kind === "note" && (
        <Field label={t("Note", "নোট")} aside={<Counter value={text} max={DIARY_NOTE_MAX} />} hint={t("Only you see it", "শুধু আপনি দেখবেন")}>
          {(a) => <textarea {...a} value={text} maxLength={DIARY_NOTE_MAX} rows={5} onChange={(e) => setText(e.target.value)} className={`${textareaField} resize-y`} />}
        </Field>
      )}
      {line.kind === "pages" && (
        <div className="grid grid-cols-2 gap-3">
          {box(t("Pages", "পৃষ্ঠা"), pages, setPages, 100_000)}
          {box(t("Minutes", "মিনিট"), minutes, setMinutes, 1440)}
        </div>
      )}
      {dated && (
        <Field label={line.kind === "started" ? t("Started on", "শুরু করেছি") : line.kind === "stopped" ? t("Stopped on", "থেমেছি") : t("Finished on", "শেষ করেছি")}>
          {(a) => <input {...a} type="date" value={day} max={dayKey()} onChange={(e) => setDay(e.target.value)} className={field} />}
        </Field>
      )}
      <div className="mt-5 flex gap-2">
        <Button type="button" variant="outline" className="text-danger" onClick={() => save(true)}>
          <Trash2 size={16} aria-hidden /> {dated ? t("Remove date", "তারিখ সরান") : t("Delete", "মুছুন")}
        </Button>
        <Button type="submit" className="flex-1" disabled={empty}>
          {t("Save", "সংরক্ষণ")}
        </Button>
      </div>
    </form>
  );
}

/** One book's diary, closed until asked for. */
export function BookDiary({ book, onAdd }: { book: Book; onAdd: () => void }) {
  const t = useT();
  const num = useNum();
  const { library, logs } = useLibrary();
  const entry = library[book.id];
  const lines = useMemo(() => diaryLines(entry ? { [book.id]: entry } : {}, logs.filter((l) => l.bookId === book.id)), [entry, logs, book.id]);
  if (!lines.length && (!entry || entry.shelf === "none" || entry.shelf === "want")) return null;
  return (
    <div className="mt-3 border-t border-line px-1">
      <Accordion title={t("Your diary", "আপনার ডায়েরি")} meta={lines.length ? num(lines.length) : undefined}>
        <DiaryDays lines={lines} book />
        <Button variant="ghost" size="sm" className="mt-2 text-forest" onClick={onAdd}>
          <Plus size={16} aria-hidden /> {entry?.shelf === "read" ? t("Note", "নোট") : t("Page or note", "পৃষ্ঠা বা নোট")}
        </Button>
      </Accordion>
    </div>
  );
}

/** The days this book was finished: put one right, take one off, add another time. */
export function DatesSheet({ book, open, onClose }: { book: Book; open: boolean; onClose: () => void }) {
  const t = useT();
  const { logs } = useLibrary();
  const go = useReading();
  const done = logs.filter((l) => l.bookId === book.id && isFinish(l) && l.date).sort((a, b) => b.date.localeCompare(a.date));
  const [day, setDay] = useState("");
  const box = field.replace("w-full", "min-w-0 flex-1");
  return (
    <Sheet open={open} onClose={onClose} title={t("When I read it", "কবে পড়েছি")}>
      <ul className="flex flex-col gap-2">
        {done.map((l) => (
          <li key={`${l.id}-${l.date}`} className="flex items-center gap-2">
            <input type="date" defaultValue={l.date} max={dayKey()} aria-label={t("Finished on", "শেষ করেছি")} onBlur={(e) => e.target.value && e.target.value <= dayKey() && e.target.value !== l.date && go.setDate(book.id, l.id, e.target.value)} className={box} />
            <IconButton label={t("Remove date", "তারিখ সরান")} onClick={() => go.setDate(book.id, l.id, "")} className="size-11 text-ink-soft">
              <Trash2 size={18} aria-hidden />
            </IconButton>
          </li>
        ))}
      </ul>
      <form
        className={`flex items-end gap-2 ${done.length ? "mt-4 border-t border-line pt-4" : ""}`}
        onSubmit={(e) => {
          e.preventDefault();
          if (!day) return;
          go.addDate(book.id, day);
          setDay("");
          if (!done.length) onClose();
        }}
      >
        <Field className="min-w-0 flex-1" label={done.length ? t("Another time", "আরেকবার") : t("Finished on", "শেষ করেছি")}>
          {(a) => <input {...a} type="date" value={day} max={dayKey()} onChange={(e) => setDay(e.target.value)} className={field} />}
        </Field>
        <Button type="submit" className="h-12" disabled={!day}>
          <CalendarPlus size={16} aria-hidden /> {t("Add", "যোগ করুন")}
        </Button>
      </form>
    </Sheet>
  );
}
