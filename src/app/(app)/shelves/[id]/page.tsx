"use client";

import { ArrowDown, ArrowUp, BookHeart, Check, Globe, Lock, Pencil, Plus, Search, SearchX, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import { ShelfForm } from "@/components/library/shelf-form";
import { ShelfTile } from "@/components/library/shelf-tile";
import { useShelves } from "@/components/library/shelves-store";
import { Sheet } from "@/components/sheet";
import { useToast } from "@/components/toast";
import { BackButton, Button, buttonClass, EmptyState, IconButton, Skeleton } from "@/components/ui";
import { books, getBook, searchBooks } from "@/lib/mock-data";

export default function ShelfDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { shelves, ready, update, remove } = useShelves();
  const [sheet, setSheet] = useState<"edit" | "add" | "delete" | null>(null);
  const [q, setQ] = useState("");
  const shelf = shelves.find((s) => s.id === id);

  if (!shelf) {
    return ready ? (
      <>
        <BackButton href="/shelves" />
        <div className="mt-8">
          <EmptyState
            icon={BookHeart}
            title="Shelf not found"
            action={
              <Link href="/shelves" className={buttonClass("primary", "sm")}>
                All shelves
              </Link>
            }
          />
        </div>
      </>
    ) : (
      <div role="status" aria-label="Loading" className="pt-12">
        <Skeleton className="mx-auto aspect-[4/3] max-w-56 rounded-2xl" />
        <Skeleton className="mt-4 h-8 w-1/2" />
        <Skeleton className="mt-2 h-4 w-1/3" />
      </div>
    );
  }

  const move = (i: number, dir: -1 | 1) => {
    const ids = [...shelf.bookIds];
    [ids[i], ids[i + dir]] = [ids[i + dir], ids[i]];
    update(shelf.id, { bookIds: ids });
  };
  const toggleBook = (bookId: string) =>
    update(shelf.id, {
      bookIds: shelf.bookIds.includes(bookId) ? shelf.bookIds.filter((b) => b !== bookId) : [...shelf.bookIds, bookId],
    });

  const candidates = q.trim() ? searchBooks(q) : books;

  return (
    <>
      <BackButton href="/shelves" />
      <div className="mx-auto max-w-56">
        <ShelfTile shelf={shelf} />
      </div>
      <div className="mt-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="break-words font-serif text-3xl leading-tight">{shelf.name}</h1>
          <p className="mt-1 flex items-center gap-1.5 text-sm tabular-nums text-ink-soft">
            {shelf.isPublic ? <Globe size={14} aria-hidden /> : <Lock size={14} aria-hidden />}
            {shelf.isPublic ? "Public" : "Private"} · {shelf.bookIds.length} books
          </p>
        </div>
        <div className="flex shrink-0">
          <IconButton onClick={() => setSheet("edit")} label="Edit shelf">
            <Pencil size={18} aria-hidden />
          </IconButton>
          <IconButton onClick={() => setSheet("delete")} label="Delete shelf" className="text-danger hover:bg-danger-soft">
            <Trash2 size={18} aria-hidden />
          </IconButton>
        </div>
      </div>

      <Button variant="outline" className="mt-6 w-full" onClick={() => setSheet("add")}>
        <Plus size={18} aria-hidden /> Add books
      </Button>

      {shelf.bookIds.length === 0 && (
        <div className="mt-6">
          <EmptyState compact icon={BookHeart} title="Empty shelf" />
        </div>
      )}
      <ol className="mt-4 divide-y divide-line">
        {shelf.bookIds.map((bid, i) => {
          const b = getBook(bid);
          if (!b) return null;
          return (
            <li key={bid} className="flex items-center gap-3 py-3">
              <span className="w-5 shrink-0 text-center text-sm tabular-nums text-ink-soft">{i + 1}</span>
              <Link
                href={`/book/${b.id}`}
                className="group flex min-w-0 flex-1 items-center gap-3 rounded-xl"
              >
                <BookCover book={b} size="sm" />
                <span className="min-w-0">
                  <span className="block truncate font-serif underline-offset-4 group-hover:underline">{b.title}</span>
                  <span className="block truncate text-sm text-ink-soft">{b.author}</span>
                </span>
              </Link>
              <div className="flex shrink-0 flex-col">
                <IconButton
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                  label={`Move ${b.titleAlt} up`}
                  className="size-10 disabled:hover:bg-transparent"
                >
                  <ArrowUp size={16} aria-hidden />
                </IconButton>
                <IconButton
                  disabled={i === shelf.bookIds.length - 1}
                  onClick={() => move(i, 1)}
                  label={`Move ${b.titleAlt} down`}
                  className="size-10 disabled:hover:bg-transparent"
                >
                  <ArrowDown size={16} aria-hidden />
                </IconButton>
              </div>
              <IconButton
                onClick={() => toggleBook(bid)}
                label={`Remove ${b.titleAlt}`}
                className="text-ink-soft hover:text-danger"
              >
                <X size={16} aria-hidden />
              </IconButton>
            </li>
          );
        })}
      </ol>

      <Sheet open={sheet === "edit"} onClose={() => setSheet(null)} title="Edit shelf">
        <ShelfForm
          initial={shelf}
          onSave={(d) => {
            update(shelf.id, d);
            toast("Saved", "success");
            setSheet(null);
          }}
        />
      </Sheet>

      <Sheet open={sheet === "add"} onClose={() => setSheet(null)} title="Add books">
        <div className="relative">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search"
            aria-label="Search books"
            className="h-11 w-full rounded-full border border-line-strong/50 bg-surface pl-10 pr-4 outline-none transition-[border-color,box-shadow] placeholder:text-ink-soft/70 hover:border-line-strong"
          />
        </div>
        {candidates.length === 0 && (
          <div className="mt-3">
            <EmptyState compact icon={SearchX} title={`No books match “${q.trim()}”`} />
          </div>
        )}
        <ul className="mt-3 divide-y divide-line">
          {candidates.map((b) => {
            const inShelf = shelf.bookIds.includes(b.id);
            return (
              <li key={b.id} className="flex items-center gap-3 py-2">
                <BookCover book={b} size="sm" />
                <span className="min-w-0 flex-1 truncate font-serif">{b.title}</span>
                <button
                  onClick={() => toggleBook(b.id)}
                  aria-pressed={inShelf}
                  aria-label={`${inShelf ? "Added" : "Add"}: ${b.titleAlt}`}
                  className={buttonClass(inShelf ? "secondary" : "primary", "sm", "min-w-24 px-3")}
                >
                  {inShelf ? <Check size={16} aria-hidden /> : <Plus size={16} aria-hidden />}
                  {inShelf ? "Added" : "Add"}
                </button>
              </li>
            );
          })}
        </ul>
      </Sheet>

      <Sheet open={sheet === "delete"} onClose={() => setSheet(null)} title="Delete shelf?">
        <div className="grid grid-cols-2 gap-3">
          <Button variant="outline" onClick={() => setSheet(null)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              remove(shelf.id);
              toast("Shelf deleted", "success");
              router.push("/shelves");
            }}
          >
            Delete
          </Button>
        </div>
      </Sheet>
    </>
  );
}
