"use client";

// The one form for progress (docs/14-reading-model.md): page, note or both; minutes if the reader wants
// them. Used by the + sheet, the book page, My library, Home and the Diary.

import { NotebookPen, Timer } from "lucide-react";
import { useState } from "react";
import { useNum, useT } from "@/components/i18n";
import { useReading } from "@/components/library/use-reading";
import { CopyForm, CopyRow, useEditions } from "@/components/library/your-copy";
import { useLibrary } from "@/components/library-store";
import { Sheet } from "@/components/sheet";
import { Button, Counter, Field, field, textareaField } from "@/components/ui";
import { type EditionChoice, copyPages, moreAfter, volumeLabel } from "@/lib/editions";
import { DIARY_NOTE_MAX } from "@/lib/limits";
import type { Book } from "@/lib/mock-data";

type Props = {
  book: Book;
  onDone: () => void;
  /** The book is finished: offer the review. */
  onFinish?: () => void;
  /** The book's editions when the page has them; fetched otherwise. */
  editions?: EditionChoice[];
  /** Open on "Your copy". */
  atCopy?: boolean;
};

export function UpdateSheet({ open, onClose, ...rest }: Omit<Props, "onDone"> & { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title={rest.book.title}>
      <UpdateForm {...rest} onDone={onClose} />
    </Sheet>
  );
}

export function UpdateForm({ book, onDone, onFinish, editions: given, atCopy = false }: Props) {
  const t = useT();
  const num = useNum();
  const { library } = useLibrary();
  const reading = useReading();
  const editions = useEditions(book.id, given);
  const [copyOpen, setCopyOpen] = useState<boolean | "next">(atCopy);
  const entry = library[book.id];
  const total = copyPages(entry, book);
  // My copy is one volume of the book, with more to come (D-122): its last page ends the volume, not the book.
  const mine = editions?.find((e) => e.id === entry?.editionId)?.volume ?? null;
  const volume = mine && editions && moreAfter(mine, editions) ? mine : null;
  // A copy that is not in the list, of a book in volumes: perhaps one volume, so only "Finished" ends the book.
  const unlisted = !entry?.editionId && !!entry?.pages && entry.pages !== book.pages && !!editions?.some((e) => e.volume);
  const goesOn = !!volume || unlisted;
  const start = entry?.page ?? 0;
  // Kept as typed, so the box can be emptied while typing a new number.
  const [typed, setTyped] = useState(String(start));
  // The saved page changed under the form (the next volume starts at 0): show that one.
  const [shown, setShown] = useState(start);
  if (shown !== start) {
    setShown(start);
    setTyped(String(start));
  }
  const [minutes, setMinutes] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const page = Math.max(0, Math.floor(Number(typed) || 0));
  const known = total > 0;
  const last = known ? total : 100_000;
  // More pages than the copy has: a slip, or the reader moved to a shorter copy.
  const past = page > last;
  // A finished book takes notes; its page number is done with.
  const noteOnly = entry?.shelf === "read";
  const ends = known && !goesOn && page === total && page !== start;
  const volumeDone = known && goesOn && page === total;
  const dirty = note.trim() !== "" || (!noteOnly && (page !== start || Number(minutes) > 0));

  const save = (finished = false, stay = false) => {
    const mins = Math.min(1440, Math.max(0, Math.floor(Number(minutes) || 0)));
    const done = reading.update(book.id, noteOnly ? { note } : { page: finished && known ? total : page, minutes: mins, note, finished }, goesOn && !finished ? 0 : total);
    if (stay) return;
    if (done && onFinish) onFinish();
    else onDone();
  };

  /** What I read of this volume is kept before the next one starts at its own first page. */
  const nextVolume = () => {
    if (dirty) save(false, true);
    setNote("");
    setMinutes(null);
    setCopyOpen("next");
  };

  if (copyOpen) return <CopyForm book={book} editions={editions} next={copyOpen === "next"} onDone={() => (atCopy ? onDone() : setCopyOpen(false))} />;

  const step = (n: number) => setTyped(String(Math.min(last, page + n)));
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (dirty && !past) save();
      }}
    >
      {!noteOnly && (
        <>
          <div className="mb-4">
            <CopyRow book={book} editions={editions} onChange={() => setCopyOpen(true)} />
          </div>
          <div className="flex items-center gap-2">
            <label className="flex min-w-0 items-baseline gap-2">
              <span className="text-ink-soft">{t("Page", "পৃষ্ঠা")}</span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                value={typed}
                aria-invalid={past || undefined}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setTyped(e.target.value)}
                className={`${field.replace("w-full", "w-24")} px-3 text-2xl font-semibold`}
              />
              {known && <span className="shrink-0 text-ink-soft">/ {num(total)}</span>}
            </label>
            <span className="ml-auto flex shrink-0 gap-1.5">
              {[1, 10].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => step(n)}
                  disabled={page >= last}
                  aria-label={t(`Add ${n} ${n === 1 ? "page" : "pages"}`, `আরও ${num(n)} পৃষ্ঠা`)}
                  className="inline-flex h-11 min-w-11 items-center justify-center rounded-full border border-line bg-surface px-2.5 text-sm font-semibold tabular-nums text-forest transition hover:bg-surface-2 active:scale-95 disabled:opacity-40 motion-reduce:active:scale-100"
                >
                  +{num(n)}
                </button>
              ))}
            </span>
          </div>
          {past && (
            <p role="alert" className="mt-2 text-sm text-danger">
              {t(`Your copy has ${total} pages. Which page are you on?`, `আপনার কপিতে ${num(total)} পৃষ্ঠা। এখন কোন পৃষ্ঠায়?`)}
            </p>
          )}
          {volumeDone && !past && (
            <p role="status" className="mt-2 flex flex-wrap items-center justify-between gap-x-3 text-sm text-ink-soft">
              {volume ? t(`End of ${volumeLabel(volume, t, num).toLowerCase()}`, `${volumeLabel(volume, t, num)} শেষ`) : t("End of your copy", "আপনার কপি শেষ")}
              <button type="button" onClick={nextVolume} className="inline-flex min-h-9 items-center font-semibold text-forest underline-offset-4 hover:underline">
                {t("Next volume", "পরের খণ্ড")}
              </button>
            </p>
          )}
          {known && (
            <input type="range" min={0} max={total} value={Math.min(page, total)} onChange={(e) => setTyped(e.target.value)} className="mt-4 w-full accent-[var(--forest)]" aria-label={t("Progress", "অগ্রগতি")} />
          )}
        </>
      )}

      <Field
        label={
          <span className="inline-flex items-center gap-1.5">
            <NotebookPen size={15} className="text-ink-soft" aria-hidden /> {t("Note", "নোট")}
          </span>
        }
        className={noteOnly ? "" : "mt-4"}
        aside={note.length > DIARY_NOTE_MAX * 0.8 ? <Counter value={note} max={DIARY_NOTE_MAX} /> : undefined}
        hint={t("Only you see it", "শুধু আপনি দেখবেন")}
      >
        {(a) => <textarea {...a} value={note} maxLength={DIARY_NOTE_MAX} onChange={(e) => setNote(e.target.value)} rows={noteOnly ? 4 : 2} className={`${textareaField.replace("min-h-28", noteOnly ? "min-h-28" : "min-h-18")} resize-y`} />}
      </Field>

      {!noteOnly &&
        (minutes === null ? (
          <button type="button" onClick={() => setMinutes("")} className="mt-1 inline-flex min-h-11 items-center gap-1.5 rounded-full pr-3 text-sm font-medium text-ink-soft hover:text-ink">
            <Timer size={15} aria-hidden /> {t("Add minutes", "কত মিনিট পড়লেন")}
          </button>
        ) : (
          <label className="mt-3 flex items-center justify-between gap-3 text-sm">
            <span className="inline-flex items-center gap-1.5 text-ink-soft">
              <Timer size={15} aria-hidden /> {t("Minutes", "মিনিট")}
            </span>
            <input autoFocus type="number" inputMode="numeric" min={0} max={1440} value={minutes} onChange={(e) => setMinutes(e.target.value)} className={`${field.replace("w-full", "w-24")} text-right`} />
          </label>
        ))}

      <div className="mt-5 flex gap-2">
        <Button type="submit" className="flex-1" disabled={!dirty || past}>
          {ends ? t("Finish book", "বই শেষ") : t("Save", "সংরক্ষণ")}
        </Button>
        {!noteOnly && !ends && (
          <Button type="button" variant="secondary" onClick={() => save(true)}>
            {t("Finished", "শেষ করেছি")}
          </Button>
        )}
      </div>
    </form>
  );
}
