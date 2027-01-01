"use client";

import { useEffect, useState } from "react";
import { BookCover } from "@/components/book-cover";
import { VisibilityToggle } from "@/components/highlights/highlight-ui";
import { type Highlight, type HighlightVisibility, useHighlights } from "@/components/highlights/highlights-store";
import { ScanPage } from "@/components/highlights/scan-page";
import { useNum, useT } from "@/components/i18n";
import { BookPicker } from "@/components/log/book-picker";
import { By } from "@/components/names";
import { useToast } from "@/components/toast";
import { Button, Counter, Field, Switch, field, textareaField } from "@/components/ui";
import { HIGHLIGHT_MAX_CHARS, HIGHLIGHT_MAX_WORDS, HIGHLIGHT_NOTE_MAX, fits, highlightTextOk } from "@/lib/limits";
import { type Book, getBook } from "@/lib/mock-data";

/** New highlight (pick a book unless given) or edit one: page, passage (typed or scanned), note, spoiler, visibility. */
export function HighlightForm({ initialBookId, editing, onBook, onDone }: { initialBookId?: string; editing?: Highlight; onBook?: (id?: string) => void; onDone: () => void }) {
  const start = editing?.bookId ?? initialBookId;
  const [book, setBook] = useState<Book | undefined>(start ? getBook(start) : undefined);
  const chosen = book?.id;
  useEffect(() => onBook?.(chosen), [chosen, onBook]);
  if (!book) return <BookPicker onPick={setBook} can="highlight" />;
  return <HighlightDetails book={book} editing={editing} onChange={start ? undefined : () => setBook(undefined)} onDone={onDone} />;
}

function HighlightDetails({ book, editing, onChange, onDone }: { book: Book; editing?: Highlight; onChange?: () => void; onDone: () => void }) {
  const t = useT();
  const num = useNum();
  const toast = useToast();
  const { add, update, lastVisibility } = useHighlights();
  const [page, setPage] = useState(editing?.page ? String(editing.page) : "");
  const [text, setText] = useState(editing?.text ?? "");
  const [note, setNote] = useState(editing?.note ?? "");
  const [spoiler, setSpoiler] = useState(editing?.spoiler ?? false);
  const [visibility, setVisibility] = useState<HighlightVisibility>(editing?.visibility ?? lastVisibility);
  const [scanned, setScanned] = useState(editing?.source === "scan");
  const [error, setError] = useState<[string, string] | null>(null);
  const ok = highlightTextOk(text) && fits(note, HIGHLIGHT_NOTE_MAX);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const data = {
          bookId: book.id,
          page: page ? Number(page) : undefined,
          text,
          note: note || undefined,
          spoiler,
          source: scanned ? ("scan" as const) : ("typed" as const),
          visibility,
        };
        const r = editing ? update(editing.id, data) : add(data);
        if (Array.isArray(r)) {
          setError(r);
          return;
        }
        toast(editing ? t("Highlight updated", "হাইলাইট হালনাগাদ হয়েছে") : t("Highlight saved", "হাইলাইট সংরক্ষিত"), "success");
        onDone();
      }}
    >
      <div className="flex items-center gap-3 rounded-2xl bg-surface-2 p-3">
        <BookCover book={book} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-serif text-lg leading-tight">{book.title}</p>
          <p className="truncate text-sm text-ink-soft"><By b={book} /></p>
        </div>
        {onChange && (
          <Button type="button" variant="ghost" size="sm" onClick={onChange}>
            {t("Change", "বদলান")}
          </Button>
        )}
      </div>

      <ScanPage
        onUse={(s) => {
          setText(s);
          setScanned(true);
        }}
      />

      <Field
        label={t("Passage", "অংশ")}
        aside={<Counter value={text} max={HIGHLIGHT_MAX_CHARS} maxWords={HIGHLIGHT_MAX_WORDS} />}
        hint={t("A short quote, not whole pages.", "ছোট উদ্ধৃতি, পুরো পৃষ্ঠা নয়।")}
      >
        {(a) => (
          <textarea
            {...a}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setError(null);
            }}
            rows={4}
            required
            className={`${textareaField} font-serif text-base`}
          />
        )}
      </Field>

      <div className="grid grid-cols-[7rem_1fr] items-end gap-3">
        <Field label={t("Page", "পৃষ্ঠা")}>
          {(a) => (
            <input
              {...a}
              type="number"
              inputMode="numeric"
              min={1}
              max={book.pages || undefined}
              value={page}
              onChange={(e) => setPage(e.target.value)}
              placeholder={book.pages ? `1–${num(book.pages)}` : ""}
              className={field}
            />
          )}
        </Field>
        <Switch label={t("Spoiler", "স্পয়লার")} checked={spoiler} onChange={setSpoiler} />
      </div>

      <Field label={t("Note", "নোট")} hint={t("Optional", "ঐচ্ছিক")} aside={<Counter value={note} max={HIGHLIGHT_NOTE_MAX} />}>
        {(a) => <textarea {...a} value={note} onChange={(e) => setNote(e.target.value)} maxLength={HIGHLIGHT_NOTE_MAX} rows={2} className={textareaField} />}
      </Field>

      <VisibilityToggle value={visibility} onChange={setVisibility} />

      {error && (
        <p role="alert" className="text-sm text-danger">
          {t(...error)}
        </p>
      )}
      <Button type="submit" className="w-full" disabled={!ok}>
        {editing ? t("Save changes", "পরিবর্তন সংরক্ষণ") : t("Save highlight", "হাইলাইট সংরক্ষণ")}
      </Button>
    </form>
  );
}
