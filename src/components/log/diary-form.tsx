"use client";

// A diary entry for one of my books: a reading session (pages, minutes) or a private note. Used by the
// Diary page and the + sheet.

import { useEffect, useState } from "react";
import { useT } from "@/components/i18n";
import { useLibrary } from "@/components/library-store";
import { MyCover } from "@/components/library/my-cover";
import { BookPicker } from "@/components/log/log-sheet";
import { useToast } from "@/components/toast";
import { Button, Counter, Field, field, textareaField } from "@/components/ui";
import { copyPages } from "@/lib/editions";
import { DIARY_NOTE_MAX } from "@/lib/limits";
import { type Book, getBook } from "@/lib/mock-data";

export type DiaryKind = "session" | "note";

export function DiaryForm({ kind, bookId, onBook, onDone }: { kind: DiaryKind; bookId?: string; onBook?: (id?: string) => void; onDone: () => void }) {
  const t = useT();
  const toast = useToast();
  const { library, logSession, addNote, set } = useLibrary();
  // The one book I am reading needs no picking.
  const [book, setBook] = useState<Book | undefined>(() => {
    if (bookId) return getBook(bookId);
    const reading = Object.entries(library).filter(([, e]) => e.shelf === "reading");
    return reading.length === 1 ? getBook(reading[0][0]) : undefined;
  });
  const [pages, setPages] = useState("10");
  const [minutes, setMinutes] = useState("20");
  const [note, setNote] = useState("");
  const chosen = book?.id;
  useEffect(() => onBook?.(chosen), [chosen, onBook]);
  if (!book) return <BookPicker onPick={setBook} />;

  const whole = (s: string) => Math.trunc(Number(s));
  const ok = kind === "note" ? note.trim() !== "" : whole(pages) > 0 && whole(minutes) > 0;
  const save = () => {
    const e = library[book.id];
    if (kind === "session") {
      logSession(book.id, { date: Date.now(), pages: whole(pages), minutes: whole(minutes) });
      if (e) set(book.id, { page: Math.min(copyPages(e, book) || Infinity, e.page + whole(pages)) });
      toast(t("Session logged", "সেশন লগ হয়েছে"), "success");
    } else {
      addNote(book.id, { date: Date.now(), text: note.trim(), page: e?.page || undefined });
      toast(t("Note saved", "নোট সেভ হয়েছে"), "success");
    }
    onDone();
  };
  const number = (label: string, value: string, change: (v: string) => void) => (
    <Field label={label}>{(a) => <input {...a} type="number" inputMode="numeric" min={1} value={value} onChange={(e) => change(e.target.value)} className={field} />}</Field>
  );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <button type="button" onClick={() => setBook(undefined)} className="flex w-full items-center gap-3 rounded-2xl bg-surface-2 p-3 text-left">
        <MyCover book={book} size="sm" />
        <span className="min-w-0 flex-1 truncate font-serif text-lg">{book.title}</span>
        <span className="text-sm text-forest">{t("Change", "বদলান")}</span>
      </button>
      {kind === "session" ? (
        <div className="mt-4 grid grid-cols-2 gap-3">
          {number(t("Pages", "পৃষ্ঠা"), pages, setPages)}
          {number(t("Minutes", "মিনিট"), minutes, setMinutes)}
        </div>
      ) : (
        <Field label={t("Note", "নোট")} className="mt-4" aside={<Counter value={note} max={DIARY_NOTE_MAX} />} hint={t("Only you see it", "শুধু আপনি দেখবেন")}>
          {(a) => (
            <textarea {...a} value={note} maxLength={DIARY_NOTE_MAX} onChange={(e) => setNote(e.target.value)} rows={4} placeholder={t("Thought, line, page…", "ভাবনা, লাইন, পৃষ্ঠা…")} className={`${textareaField} resize-none`} />
          )}
        </Field>
      )}
      <Button type="submit" className="mt-5 w-full" disabled={!ok}>
        {t("Save", "সেভ করুন")}
      </Button>
    </form>
  );
}
