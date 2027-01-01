"use client";

// Ask for a book the catalog lacks (D-088). One form for everyone: a reader's page (/request-book), an
// author's Books in Studio and a publisher's Manage. On those two pages their own name is filled in, and
// the ISBN (or "no ISBN": many older Bangla books have none) and the cover are needed; a reader may leave both out.

import { By } from "@/components/names";
import { BookPlus, ImagePlus, X } from "lucide-react";
import Link from "@/components/link";
import { useEffect, useId, useState } from "react";
import { useBookSearch } from "@/components/book-search";
import { useT } from "@/components/i18n";
import { ImageCropper, pickImage } from "@/components/image-cropper";
import { useToast } from "@/components/toast";
import { Badge, Button, Counter, Field, field, textareaField } from "@/components/ui";
import { BOOK_REQUEST_MAX, OWNER_REMOVE_WORK, isbn13 } from "@/lib/catalog-review";
import { REQUEST_COVER } from "@/lib/limits";
import { bookHref } from "@/lib/links";
import type { OwnerRequest } from "@/server/catalog/review";

/** A name typed freely, with the catalog's names offered. */
function NameInput({ type, value, onChange, ...a }: { type: "person" | "publisher"; value: string; onChange: (v: string) => void; id: string }) {
  const list = useId();
  const [names, setNames] = useState<string[]>([]);
  const q = value.trim();
  useEffect(() => {
    if (q.length < 2) return;
    const ctl = new AbortController();
    const id = setTimeout(() => {
      fetch(`/api/catalog/pick?type=${type}&q=${encodeURIComponent(q)}`, { signal: ctl.signal })
        .then((r) => r.json())
        .then((r: { hits?: { label: string }[] }) => setNames([...new Set((r.hits ?? []).map((h) => h.label))].slice(0, 6)))
        .catch(() => {});
    }, 250);
    return () => {
      clearTimeout(id);
      ctl.abort();
    };
  }, [q, type]);
  return (
    <>
      <input {...a} value={value} onChange={(e) => onChange(e.target.value)} maxLength={BOOK_REQUEST_MAX.name} list={list} autoComplete="off" required className={field} />
      <datalist id={list}>
        {names.map((x) => (
          <option key={x} value={x} />
        ))}
      </datalist>
    </>
  );
}

/** `page`: the author's or publisher's page the request is for; none = a reader's request. */
export function BookRequestForm({ page, title: first = "", onSent }: { page?: { id: string; type: "person" | "publisher"; name: string }; title?: string; onSent: () => void }) {
  const t = useT();
  const toast = useToast();
  const [title, setTitle] = useState(first.slice(0, BOOK_REQUEST_MAX.title));
  const [author, setAuthor] = useState("");
  const [publisher, setPublisher] = useState("");
  const [isbn, setIsbn] = useState("");
  const [noIsbn, setNoIsbn] = useState(false);
  const [info, setInfo] = useState("");
  const [cover, setCover] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [exists, setExists] = useState<{ title: string; slug: string } | null>(null);
  const near = useBookSearch(title.trim().length > 2 ? title : "", 3).books.slice(0, 3);
  const optional = <span className="text-xs text-ink-soft">{t("Optional", "ঐচ্ছিক")}</span>;
  const badIsbn = !noIsbn && isbn.trim() !== "" && !isbn13(isbn);
  const ready = title.trim() && (page?.type === "person" || author.trim()) && (page?.type === "publisher" || publisher.trim()) && !badIsbn && (!page || ((noIsbn || isbn.trim()) && cover));

  const send = async () => {
    setBusy(true);
    setError("");
    setExists(null);
    const r = await fetch("/api/catalog/book-request", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ page: page?.id, title, author, publisher, isbn: noIsbn ? "" : isbn, noIsbn: noIsbn || undefined, info, cover }),
    }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { error?: string; exists?: { title: string; slug: string } } | null;
    setBusy(false);
    if (!r?.ok) return setError(j?.error ?? t("Could not send", "পাঠানো যায়নি"));
    if (j?.exists) return setExists(j.exists);
    toast(t("Sent for review", "যাচাইয়ের জন্য পাঠানো হয়েছে"), "success");
    onSent();
  };

  const fixed = (label: string, name: string) => <Field label={label}>{(a) => <input {...a} value={name} readOnly className={`${field} bg-surface-2 text-ink-soft`} />}</Field>;

  return (
    <>
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
      className="flex flex-col gap-4"
    >
      <div>
        <Field label={t("Title", "শিরোনাম")}>{(a) => <input {...a} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={BOOK_REQUEST_MAX.title} required autoComplete="off" className={field} />}</Field>
        {near.length > 0 && (
          <div className="mt-2 rounded-xl bg-surface-2 px-3 py-2 text-sm">
            <p className="text-xs text-ink-soft">{t("Already here?", "আগে থেকেই আছে?")}</p>
            <ul>
              {near.map((b) => (
                <li key={b.id}>
                  <Link href={bookHref(b.slug ?? b.id)} className="block truncate py-1 hover:underline">
                    <span className="font-serif">{b.title}</span> <span className="text-ink-soft">· <By b={b} /></span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      {page?.type === "person" ? fixed(t("Author", "লেখক"), page.name) : <Field label={t("Author", "লেখক")}>{(a) => <NameInput {...a} type="person" value={author} onChange={setAuthor} />}</Field>}
      {page?.type === "publisher" ? fixed(t("Publisher", "প্রকাশক"), page.name) : <Field label={t("Publisher", "প্রকাশক")}>{(a) => <NameInput {...a} type="publisher" value={publisher} onChange={setPublisher} />}</Field>}
      <div>
      <Field label={t("ISBN", "আইএসবিএন")} aside={!page && optional} error={badIsbn && isbn.trim().length >= 10 ? t("Check the digits", "সংখ্যাগুলো মিলিয়ে দেখুন") : undefined}>
        {(a) => <input {...a} value={isbn} onChange={(e) => setIsbn(e.target.value)} maxLength={25} inputMode="text" required={!!page && !noIsbn} disabled={noIsbn} autoComplete="off" className={`${field} tabular-nums`} />}
      </Field>
      {page && (
        <label className="mt-1 flex min-h-11 items-center gap-2.5 text-sm">
          <input type="checkbox" checked={noIsbn} onChange={(e) => setNoIsbn(e.target.checked)} className="size-5 accent-forest" />
          {t("This book has no ISBN", "এই বইয়ের আইএসবিএন নেই")}
        </label>
      )}
      </div>
      <div>
        <p className="mb-1.5 flex items-baseline justify-between text-sm font-medium">
          {t("Cover", "প্রচ্ছদ")} {!page && optional}
        </p>
        <div className="flex items-end gap-3">
          <button
            type="button"
            onClick={async () => setFile(await pickImage())}
            aria-label={cover ? t("Change the cover", "প্রচ্ছদ বদলান") : t("Add the cover", "প্রচ্ছদ দিন")}
            className="grid h-30 w-20 place-items-center overflow-hidden rounded-lg border-[1.5px] border-dashed border-line-strong text-ink-soft hover:bg-surface-2"
          >
            {cover ? (
              // eslint-disable-next-line @next/next/no-img-element -- a data URL
              <img src={cover} alt="" className="size-full object-cover" />
            ) : (
              <ImagePlus size={22} aria-hidden />
            )}
          </button>
          {cover && (
            <Button type="button" variant="ghost" size="sm" onClick={() => setCover(null)}>
              <X size={15} aria-hidden /> {t("Remove", "সরান")}
            </Button>
          )}
        </div>
      </div>
      <Field label={t("More information", "আরও তথ্য")} aside={info ? <Counter value={info} max={BOOK_REQUEST_MAX.info} /> : optional}>
        {(a) => <textarea {...a} value={info} onChange={(e) => setInfo(e.target.value)} maxLength={BOOK_REQUEST_MAX.info} rows={3} placeholder={t("Year, edition, translator, a link…", "সাল, সংস্করণ, অনুবাদক, লিংক…")} className={textareaField} />}
      </Field>
      {exists && (
        <p role="alert" className="text-sm">
          {t("This ISBN is already here:", "এই আইএসবিএন আগে থেকেই আছে:")}{" "}
          <Link href={bookHref(exists.slug)} className="font-medium text-forest underline">
            {exists.title}
          </Link>
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <Button type="submit" loading={busy} disabled={!ready}>
        {t("Send for review", "যাচাইয়ে পাঠান")}
      </Button>
    </form>
    {/* Outside the form: its buttons are not this form's. */}
      <ImageCropper
        file={file}
        onCancel={() => setFile(null)}
        onDone={(r) => {
          setCover(r.dataUrl);
          setFile(null);
        }}
        size={REQUEST_COVER.w}
        ratio={REQUEST_COVER.w / REQUEST_COVER.h}
        round={false}
        title={t("Cover", "প্রচ্ছদ")}
      />
    </>
  );
}

const STATUS: Record<string, [string, string, "gold" | "forest" | "danger"]> = {
  open: ["Pending", "অপেক্ষমাণ", "gold"],
  skipped: ["Pending", "অপেক্ষমাণ", "gold"],
  accepted: ["Approved", "অনুমোদিত", "forest"],
  rejected: ["Declined", "বাতিল", "danger"],
};

/** What I asked staff for, with their answers. */
export function RequestList({ requests }: { requests: OwnerRequest[] }) {
  const t = useT();
  return (
    <ul className="divide-y divide-line rounded-2xl border border-line bg-surface px-3">
      {requests.map((r) => {
        const [en, bn, tone] = STATUS[r.status] ?? [r.status, r.status, "gold"];
        return (
          <li key={r.id} className="flex items-start gap-3 py-2.5 text-sm">
            {r.reason === OWNER_REMOVE_WORK ? <X size={16} className="mt-0.5 shrink-0" aria-hidden /> : <BookPlus size={16} className="mt-0.5 shrink-0" aria-hidden />}
            <span className="min-w-0 flex-1">
              <span className="block font-medium">
                {r.reason === OWNER_REMOVE_WORK ? t("Remove", "সরান") : t("Add", "যোগ")}
                {r.title && <span className="font-serif font-normal"> · {r.title}</span>}
              </span>
              {r.note && <span className="block break-words text-ink-soft">{r.note}</span>}
              {r.decisionNote && <span className="block text-xs text-ink-soft">{r.decisionNote}</span>}
            </span>
            <Badge tone={tone} className="shrink-0">
              {t(en, bn)}
            </Badge>
          </li>
        );
      })}
    </ul>
  );
}

/** Where a search comes up empty: the way to ask, with what was typed as the title. */
export const requestBookHref = (title = "") => `/request-book${title.trim() ? `?title=${encodeURIComponent(title.trim().slice(0, BOOK_REQUEST_MAX.title))}` : ""}`;
export function RequestBookLink({ title, onClick, className = "" }: { title?: string; onClick?: () => void; className?: string }) {
  const t = useT();
  return (
    <Link href={requestBookHref(title)} onClick={onClick} className={`inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-forest hover:underline ${className}`}>
      <BookPlus size={16} aria-hidden /> {t("Request a book", "বই যোগের অনুরোধ")}
    </Link>
  );
}
