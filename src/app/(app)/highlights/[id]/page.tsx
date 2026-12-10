"use client";

// One highlight (D-027): the passage as a book page, the book, the reader, page, note, date,
// Share as card, and for the owner Edit / Public-Private / Delete. Someone else's private
// highlight (or a private account's, unless I follow them) is not found.

import { BookOpen, ImageDown, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { notFound, useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import { buttonClass } from "@/components/button-class";
import { HighlightCard, HighlightForm, VisibilityToggle, cardHref } from "@/components/highlights/highlight-ui";
import { useHighlight, useHighlights, useVisibleHighlights } from "@/components/highlights/highlights-store";
import { useFmt, useNum, useT } from "@/components/i18n";
import { Sheet } from "@/components/sheet";
import { useToast } from "@/components/toast";
import { Avatar, BackButton, Button, SkeletonList } from "@/components/ui";
import { bookHref } from "@/lib/links";
import { getBook } from "@/lib/mock-data";
import { getPerson } from "@/lib/mock/people";

export default function HighlightPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const t = useT();
  const num = useNum();
  const fmt = useFmt();
  const toast = useToast();
  const { h, ready } = useHighlight(decodeURIComponent(id));
  const { mine, others } = useVisibleHighlights();
  const { remove, setVisibility } = useHighlights();
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [deleted, setDeleted] = useState(false);

  // My highlights load from this device after mount; wait before deciding "not found".
  if ((!h && !ready && decodeURIComponent(id).startsWith("my-")) || deleted) return <SkeletonList rows={3} />;
  if (!h) notFound();

  const book = getBook(h.bookId);
  const isMine = h.handle === "me";
  const person = getPerson(h.handle);
  const name = isMine ? t("You", "আপনি") : person?.name ?? h.handle;
  const fromBook = [...mine, ...others].filter((x) => x.bookId === h.bookId && x.visibility === "public").length;

  return (
    <>
      <BackButton />
      <h1 className="sr-only">{t("Highlight", "হাইলাইট")}</h1>

      <Link href={isMine ? "/profile" : `/u/${h.handle}`} className="mb-3 flex items-center gap-3 rounded-2xl py-1 hover:opacity-90">
        <Avatar name={person?.name ?? name} size="sm" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{name}</span>
          <span className="block text-xs text-ink-soft">
            {t("highlighted", "হাইলাইট করেছেন")} · {fmt.date(h.created)}
          </span>
        </span>
      </Link>

      <HighlightCard h={h} showWho={false} showBook={false} link={false} actions={false} />

      {book && (
        <Link href={bookHref(book.id)} className="mt-4 flex items-center gap-3 rounded-2xl border border-line bg-surface p-3 shadow-xs hover:border-line-strong">
          <span className="w-11 shrink-0">
            <BookCover book={book} size="sm" fill />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-serif text-lg leading-tight">{book.title}</span>
            <span className="block truncate text-sm text-ink-soft">
              {book.author}
              {h.page ? ` · ${t("p.", "পৃ.")} ${num(h.page)}` : ""}
            </span>
          </span>
          <BookOpen size={18} className="shrink-0 text-ink-soft" aria-hidden />
        </Link>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Link href={cardHref(h)} className={buttonClass("primary", "sm")}>
          <ImageDown size={16} aria-hidden /> {t("Share as card", "কার্ড হিসেবে শেয়ার")}
        </Link>
        {fromBook > 1 && (
          <Link href={`/highlights/browse?book=${encodeURIComponent(h.bookId)}`} className={buttonClass("outline", "sm")}>
            {t(`All highlights of this book · ${fromBook}`, `এই বইয়ের সব হাইলাইট · ${num(fromBook)}`)}
          </Link>
        )}
      </div>

      {isMine && (
        <section aria-label={t("Manage", "পরিচালনা")} className="mt-6 flex flex-col gap-4 rounded-2xl border border-line bg-surface p-4">
          <VisibilityToggle
            value={h.visibility}
            onChange={(v) => {
              setVisibility(h.id, v);
              toast(v === "public" ? t("Highlight is public", "হাইলাইট এখন পাবলিক") : t("Highlight is private", "হাইলাইট এখন প্রাইভেট"), "success");
            }}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
              <Pencil size={15} aria-hidden /> {t("Edit", "সম্পাদনা")}
            </Button>
            {confirm ? (
              <>
                <span className="text-sm">{t("Delete this highlight?", "হাইলাইটটি মুছবেন?")}</span>
                <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>
                  {t("Cancel", "বাতিল")}
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => {
                    setDeleted(true);
                    remove(h.id);
                    toast(t("Highlight deleted", "হাইলাইট মুছে ফেলা হয়েছে"));
                    router.replace("/highlights");
                  }}
                >
                  {t("Delete", "মুছুন")}
                </Button>
              </>
            ) : (
              <Button size="sm" variant="ghost" className="text-danger" onClick={() => setConfirm(true)}>
                <Trash2 size={15} aria-hidden /> {t("Delete", "মুছুন")}
              </Button>
            )}
          </div>
        </section>
      )}

      <Sheet open={editing} onClose={() => setEditing(false)} title={t("Edit highlight", "হাইলাইট সম্পাদনা")}>
        {editing && <HighlightForm editing={h} onDone={() => setEditing(false)} />}
      </Sheet>
    </>
  );
}
