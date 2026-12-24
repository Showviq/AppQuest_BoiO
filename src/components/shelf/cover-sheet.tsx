"use client";

// Choose a shelf's cover (D-079): one of four made from its books, or the reader's own photo.

import { Check, ImagePlus, Trash2 } from "lucide-react";
import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import { useT } from "@/components/i18n";
import { ImageCropper, pickImage } from "@/components/image-cropper";
import { shelfColors } from "@/components/library/shelves-store";
import { Sheet } from "@/components/sheet";
import { Button, Rail } from "@/components/ui";
import { SHELF_PHOTO } from "@/lib/limits";
import { type Book, getBook } from "@/lib/mock-data";
import type { CustomShelf, ShelfCoverStyle } from "@/lib/reader-data";
import { ShelfCover } from "./shelf-cover";

export function CoverSheet({
  shelf,
  open,
  onClose,
  onChange,
  setPhoto,
}: {
  shelf: CustomShelf;
  open: boolean;
  onClose: () => void;
  onChange: (patch: Partial<CustomShelf>) => void;
  /** Absent signed out: a photo needs an account to be stored in. */
  setPhoto?: (blob: Blob | null) => Promise<boolean>;
}) {
  const t = useT();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const now = shelf.coverStyle ?? "collage";
  const styles: { id: ShelfCoverStyle; name: string }[] = [
    { id: "collage", name: t("Wall", "দেয়াল") },
    { id: "spotlight", name: t("Spotlight", "স্পটলাইট") },
    { id: "gallery", name: t("Bookshop", "বইয়ের দোকান") },
    { id: "arches", name: t("Arches", "খিলান") },
    { id: "spines", name: t("Shelves", "তাক") },
    { id: "stack", name: t("Stack", "স্তূপ") },
    { id: "fan", name: t("Fan", "পাখা") },
    { id: "stripes", name: t("Colours", "রং") },
    { id: "plain", name: t("Name", "নাম") },
    ...(shelf.photo ? [{ id: "photo" as const, name: t("Photo", "ছবি") }] : []),
  ];
  const books = shelf.bookIds.map(getBook).filter((b): b is Book => Boolean(b));

  return (
    <>
      <Sheet open={open && !file} onClose={onClose} title={t("Cover", "কভার")}>
        <div role="radiogroup" aria-label={t("Cover style", "কভারের ধরন")} className="grid grid-cols-2 gap-3">
          {styles.map((s) => (
            <button key={s.id} type="button" role="radio" aria-checked={now === s.id} onClick={() => onChange({ coverStyle: s.id })} className="group rounded-2xl text-left">
              <span className={`block rounded-2xl ring-offset-2 ring-offset-surface ${now === s.id ? "ring-2 ring-forest" : "group-hover:ring-2 group-hover:ring-line-strong"}`}>
                <ShelfCover shelf={{ ...shelf, coverStyle: s.id }} />
              </span>
              <span className={`mt-1.5 flex items-center gap-1 text-sm ${now === s.id ? "font-semibold text-forest" : "text-ink-soft"}`}>
                {now === s.id && <Check size={14} aria-hidden />} {s.name}
              </span>
            </button>
          ))}
        </div>

        {setPhoto && (
          <div className="mt-4 flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => void pickImage().then(setFile)}>
              <ImagePlus size={18} aria-hidden /> {shelf.photo ? t("Change photo", "ছবি বদলান") : t("Use my photo", "নিজের ছবি দিন")}
            </Button>
            {shelf.photo && (
              <Button variant="outline" loading={busy} aria-label={t("Remove photo", "ছবি সরান")} title={t("Remove photo", "ছবি সরান")} onClick={() => {
                setBusy(true);
                void setPhoto(null).finally(() => setBusy(false));
              }}>
                <Trash2 size={18} aria-hidden />
              </Button>
            )}
          </div>
        )}

        {now !== "photo" && (
          <>
            <p id="shelf-colour" className="mb-2 mt-5 text-sm font-medium">{t("Colour", "রং")}</p>
            <div role="group" aria-labelledby="shelf-colour" className="flex flex-wrap gap-2">
              {shelfColors.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => onChange({ color: c })}
                  aria-label={`${t("Colour", "রং")} ${c}`}
                  aria-pressed={shelf.color === c}
                  className={`grid size-10 place-items-center rounded-full ring-offset-2 ring-offset-surface hover:ring-2 hover:ring-line-strong ${shelf.color === c ? "ring-2 ring-ink" : ""}`}
                  style={{ background: c }}
                >
                  {shelf.color === c && <Check size={16} className="text-white" aria-hidden />}
                </button>
              ))}
            </div>
          </>
        )}

        {now !== "photo" && now !== "plain" && books.length > 1 && (
          <>
            <p id="shelf-first" className="mb-2 mt-5 text-sm font-medium">{t("First book", "প্রথম বই")}</p>
            <Rail className="gap-3 pb-1 pt-1" aria-labelledby="shelf-first">
              {books.slice(0, 40).map((b, i) => {
                const on = shelf.coverBookId ? shelf.coverBookId === b.id : i === 0;
                return (
                  <li key={b.id} className="w-14 shrink-0">
                    <button type="button" aria-pressed={on} aria-label={b.title} title={b.title} onClick={() => onChange({ coverBookId: b.id })} className={`block w-full rounded-md ring-offset-2 ring-offset-surface ${on ? "ring-2 ring-forest" : ""}`}>
                      <BookCover book={b} size="sm" fill />
                    </button>
                  </li>
                );
              })}
            </Rail>
          </>
        )}
        <Button className="mt-5 w-full" onClick={onClose}>{t("Done", "হয়েছে")}</Button>
      </Sheet>
      {setPhoto && (
        <ImageCropper
          file={open ? file : null}
          onCancel={() => setFile(null)}
          size={SHELF_PHOTO.w}
          ratio={SHELF_PHOTO.w / SHELF_PHOTO.h}
          round={false}
          title={t("Cover photo", "শেলফের ছবি")}
          busy={busy}
          onDone={async ({ blob }) => {
            setBusy(true);
            const ok = await setPhoto(blob).finally(() => setBusy(false));
            if (ok) setFile(null);
          }}
        />
      )}
    </>
  );
}
