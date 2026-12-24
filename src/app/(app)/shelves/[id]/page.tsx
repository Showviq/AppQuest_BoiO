"use client";

import { ArrowDownUp, BookHeart, Check, EyeOff, Globe, ImageIcon, Lock, Pencil, Plus, Share2, Trash2 } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { useNum, useT } from "@/components/i18n";
import { ShelfForm } from "@/components/library/shelf-form";
import { useShelves } from "@/components/library/shelves-store";
import { useMe } from "@/components/me-store";
import { AddBooksSheet } from "@/components/shelf/add-books";
import { ArrangeBooks } from "@/components/shelf/arrange-books";
import { CoverSheet } from "@/components/shelf/cover-sheet";
import { ShelfBooks, ViewSwitch } from "@/components/shelf/shelf-books";
import { ShelfCover } from "@/components/shelf/shelf-cover";
import { ShelfShare } from "@/components/shelf/shelf-share";
import { TalkComments, TalkHeart } from "@/components/shelf/shelf-talk";
import { Sheet } from "@/components/sheet";
import { useToast } from "@/components/toast";
import { BackButton, Badge, Button, EmptyState, IconButton, Skeleton, buttonClass } from "@/components/ui";
import type { ShelfView } from "@/lib/reader-data";

/** My shelf: how visitors see it, plus everything to edit it. */
export default function ShelfDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const me = useMe();
  const { shelves, ready, update, remove, setPhoto, stored } = useShelves();
  const [sheet, setSheet] = useState<"edit" | "add" | "delete" | "cover" | "share" | null>(null);
  const [arranging, setArranging] = useState(false);
  const [viewed, setViewed] = useState<ShelfView | null>(null);
  const t = useT();
  const num = useNum();
  const shelf = shelves.find((s) => s.id === id);

  if (!shelf) {
    return ready ? (
      <>
        <BackButton href="/shelves" />
        <div className="mt-8">
          <EmptyState
            icon={BookHeart}
            title={t("Shelves not found", "শেলফ পাওয়া যায়নি")}
            action={
              <Link href="/shelves" className={buttonClass("primary", "sm")}>
                {t("All shelves", "সব শেলফ")}
              </Link>
            }
          />
        </div>
      </>
    ) : (
      <div role="status" aria-label={t("Loading", "লোড হচ্ছে")} className="pt-12">
        <Skeleton className="aspect-video w-full rounded-2xl" />
        <Skeleton className="mt-4 h-8 w-1/2" />
        <Skeleton className="mt-2 h-4 w-1/3" />
      </div>
    );
  }

  const toggleBook = (bookId: string) =>
    update(shelf.id, { bookIds: shelf.bookIds.includes(bookId) ? shelf.bookIds.filter((b) => b !== bookId) : [...shelf.bookIds, bookId] });
  const setNote = (bookId: string, note: string) => {
    const notes = { ...shelf.notes };
    if (note) notes[bookId] = note;
    else delete notes[bookId];
    update(shelf.id, { notes });
  };
  const empty = shelf.bookIds.length === 0;

  return (
    <>
      <BackButton href="/shelves" />
      <div className="relative">
        <ShelfCover shelf={shelf} className="shadow-sm" />
        <button
          type="button"
          onClick={() => setSheet("cover")}
          className="absolute bottom-3 right-3 inline-flex h-10 items-center gap-1.5 rounded-full bg-black/65 px-4 text-sm font-semibold text-white transition-colors hover:bg-black/80"
        >
          <ImageIcon size={16} aria-hidden /> {t("Cover", "কভার")}
        </button>
      </div>

      <div className="mt-4 flex items-start justify-between gap-2">
        <h1 className="min-w-0 break-words font-serif text-3xl leading-tight">{shelf.name}</h1>
        <div className="-mr-2 flex shrink-0">
          <IconButton onClick={() => setSheet("edit")} label={t("Edit shelves", "শেলফ এডিট")}>
            <Pencil size={18} aria-hidden />
          </IconButton>
          <IconButton onClick={() => setSheet("delete")} label={t("Delete shelves", "শেলফ মুছুন")} className="text-danger hover:bg-danger-soft">
            <Trash2 size={18} aria-hidden />
          </IconButton>
        </div>
      </div>
      <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm tabular-nums text-ink-soft">
        <Badge tone={shelf.isPublic ? "forest" : "neutral"}>
          {shelf.isPublic ? <Globe size={12} aria-hidden /> : <Lock size={12} aria-hidden />}
          {shelf.isPublic ? t("Public", "পাবলিক") : t("Private", "প্রাইভেট")}
        </Badge>
        <span>
          {num(shelf.bookIds.length)} {t("books", "বই")}
        </span>
        {stored && shelf.isPublic && (
          <>
            <TalkHeart type="shelf" id={shelf.id} hearts={shelf.hearts ?? 0} hearted={false} own />
            <span>
              {num(shelf.saves ?? 0)} {t("saves", "সেভ")}
            </span>
          </>
        )}
      </p>
      {shelf.hidden && (
        <p role="status" className="mt-3 flex items-center gap-2 rounded-2xl bg-danger-soft px-4 py-3 text-sm">
          <EyeOff size={16} className="shrink-0" aria-hidden /> {t("Reported by readers: hidden until we review it", "পাঠকেরা রিপোর্ট করেছেন: যাচাই না হওয়া পর্যন্ত লুকানো")}
        </p>
      )}
      {shelf.description && <p className="mt-3 whitespace-pre-line break-words leading-relaxed text-ink-soft">{shelf.description}</p>}

      <div className="mt-5 grid grid-cols-2 gap-2">
        <Button onClick={() => setSheet("add")}>
          <Plus size={18} aria-hidden /> {t("Add books", "বই যোগ")}
        </Button>
        <Button variant="outline" disabled={empty} onClick={() => setSheet("share")}>
          <Share2 size={18} aria-hidden /> {t("Share", "শেয়ার")}
        </Button>
      </div>

      {empty ? (
        <div className="mt-6">
          <EmptyState compact icon={BookHeart} title={t("Empty shelves", "শেলফ খালি")} />
        </div>
      ) : (
        <>
          <div className="mb-5 mt-8 flex items-center justify-between gap-2">
            {arranging ? <span className="text-sm font-medium">{t("Order and notes", "ক্রম ও নোট")}</span> : <ViewSwitch value={viewed ?? shelf.view ?? "covers"} onChange={setViewed} />}
            <Button variant={arranging ? "primary" : "outline"} size="sm" onClick={() => setArranging(!arranging)}>
              {arranging ? <Check size={16} aria-hidden /> : <ArrowDownUp size={16} aria-hidden />}
              {arranging ? t("Done", "হয়েছে") : t("Arrange", "সাজান")}
            </Button>
          </div>
          {arranging ? (
            <ArrangeBooks bookIds={shelf.bookIds} notes={shelf.notes} onOrder={(bookIds) => update(shelf.id, { bookIds })} onNote={setNote} onRemove={toggleBook} />
          ) : (
            <ShelfBooks bookIds={shelf.bookIds} notes={shelf.notes} numbered={shelf.numbered} view={viewed ?? shelf.view ?? "covers"} />
          )}
        </>
      )}

      {stored && shelf.isPublic && !arranging && <TalkComments type="shelf" id={shelf.id} owner />}

      <Sheet open={sheet === "edit"} onClose={() => setSheet(null)} title={t("Edit shelves", "শেলফ এডিট")}>
        <ShelfForm
          initial={shelf}
          onSave={(d) => {
            update(shelf.id, d);
            setViewed(null);
            toast(t("Saved", "সেভ হয়েছে"), "success");
            setSheet(null);
          }}
        />
      </Sheet>
      <AddBooksSheet open={sheet === "add"} onClose={() => setSheet(null)} bookIds={shelf.bookIds} onToggle={toggleBook} />
      <CoverSheet
        shelf={shelf}
        open={sheet === "cover"}
        onClose={() => setSheet(null)}
        onChange={(patch) => update(shelf.id, patch)}
        setPhoto={stored ? (blob) => setPhoto(shelf.id, blob) : undefined}
      />
      <ShelfShare shelf={{ ...shelf, owner: me?.name ?? "" }} open={sheet === "share"} onClose={() => setSheet(null)} />

      <Sheet open={sheet === "delete"} onClose={() => setSheet(null)} title={t("Delete shelves?", "শেলফ মুছবেন?")}>
        <div className="grid grid-cols-2 gap-3">
          <Button variant="outline" onClick={() => setSheet(null)}>
            {t("Cancel", "বাতিল")}
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              remove(shelf.id);
              toast(t("Shelves deleted", "শেলফ মুছে ফেলা হয়েছে"), "success");
              router.push("/shelves");
            }}
          >
            {t("Delete", "মুছুন")}
          </Button>
        </div>
      </Sheet>
    </>
  );
}
