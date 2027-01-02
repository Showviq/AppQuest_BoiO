"use client";

import { By, Title } from "@/components/names";
import { Search, X } from "lucide-react";
import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import { useBookSearch } from "@/components/book-search";
import { useNum, useT } from "@/components/i18n";
import { useLibrary } from "@/components/library-store";
import { Field, IconButton, Spinner, field } from "@/components/ui";
import { capsOf } from "@/lib/book-types";
import { THREAD_BOOKS_MAX } from "@/lib/limits";
import { type Book, getBook, rememberBook } from "@/lib/mock-data";
import { useBooks } from "./parts";

/** Choose one book inside a form: search the catalog; before a search, what I am reading. */
export function BookField({ value, onChange, label, hide = [] }: { value?: string; onChange: (id?: string) => void; label?: string; /** Already chosen: not offered again. */ hide?: string[] }) {
  const t = useT();
  const [q, setQ] = useState("");
  const { library } = useLibrary();
  const found = useBookSearch(q, 5);
  const known = useBooks([value]);
  const picked = known(value);
  const reading = Object.entries(library)
    .filter(([, e]) => e.shelf === "reading")
    .map(([id]) => getBook(id))
    .filter((b): b is Book => Boolean(b))
    .slice(0, 3);
  const list = (q.trim() ? found.books : reading).filter((b) => !hide.includes(b.id));

  if (value)
    return (
      <div className="flex items-center gap-3 rounded-xl border border-line p-2">
        <span className="w-9 shrink-0">{picked && <BookCover book={picked} size="sm" fill />}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-serif">{picked?.title ?? t("Book", "বই")}</span>
          <span className="block truncate text-xs text-ink-soft"><By b={picked} /></span>
        </span>
        <IconButton label={t("Remove book", "বই সরান")} onClick={() => onChange(undefined)} className="text-ink-soft">
          <X size={18} aria-hidden />
        </IconButton>
      </div>
    );
  return (
    <div>
      <Field label={label ?? t("Book", "বই")}>
        {(a) => (
          <span className="relative block">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden />
            <input
              {...a}
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              // Enter must not send the form around it.
              onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
              autoComplete="off"
              placeholder={t("Title or author", "বই বা লেখকের নাম")}
              className={`${field} pl-10`}
            />
            {found.busy && <Spinner className="absolute right-3.5 top-3.5 text-ink-soft" />}
          </span>
        )}
      </Field>
      {list.length > 0 && (
        <ul className="mt-1 divide-y divide-line">
          {list.map((b) => (
            <li key={b.id}>
              <button
                type="button"
                disabled={!capsOf(b.type).shared}
                onClick={() => {
                  rememberBook(b);
                  setQ("");
                  onChange(b.id);
                }}
                className="flex min-h-12 w-full items-center gap-3 rounded-xl px-1 py-1.5 text-left enabled:hover:bg-surface-2 disabled:opacity-60"
              >
                <span className="w-8 shrink-0">
                  <BookCover book={b} size="sm" fill />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-serif"><Title b={b} /></span>
                  <span className="block truncate text-xs text-ink-soft">{capsOf(b.type).shared ? <By b={b} /> : t("Not for groups or threads", "গ্রুপ বা থ্রেডে যোগ করা যায় না")}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {q.trim().length > 1 && !found.busy && !list.length && <p className="mt-2 text-sm text-ink-soft">{t("No books match", "কোনো বই মেলেনি")}</p>}
    </div>
  );
}

/** Up to THREAD_BOOKS_MAX books for a thread, or none. */
export function BooksField({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const t = useT();
  const num = useNum();
  return (
    <div className="flex flex-col gap-2">
      {value.map((id) => (
        <BookField key={id} value={id} onChange={() => onChange(value.filter((x) => x !== id))} />
      ))}
      {value.length < THREAD_BOOKS_MAX && (
        <BookField
          hide={value}
          label={value.length ? t(`Add another (${value.length} of ${THREAD_BOOKS_MAX})`, `আরও বই (${num(THREAD_BOOKS_MAX)}টির মধ্যে ${num(value.length)})`) : t("Books (optional)", "বই (ঐচ্ছিক)")}
          onChange={(id) => id && onChange([...value, id])}
        />
      )}
    </div>
  );
}
