"use client";

import { BookOpen, Camera } from "lucide-react";
import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import { useNum, useT } from "@/components/i18n";
import { useLibrary } from "@/components/library-store";
import { Sheet } from "@/components/sheet";
import { Button, Chip, Field, Switch, field, textareaField, Counter } from "@/components/ui";
import { useTerm } from "@/lib/i18n-terms";
import { books, getBook } from "@/lib/mock-data";
import { type Area, type Condition, areas, conditions } from "@/lib/mock/market";
import { ME, type MyListing, useTaka } from "./my-listings";
import { LISTING_NOTE_MAX } from "@/lib/limits";

/** Book ids the reader owns (library store shape is in flux; read defensively). */
function useOwnedIds() {
  const ctx = useLibrary() as unknown as { lib?: Record<string, { owned?: boolean }>; library?: Record<string, { owned?: boolean }> };
  const lib = ctx.lib ?? ctx.library ?? {};
  return Object.keys(lib).filter((id) => lib[id]?.owned && getBook(id));
}

export function SellSheet({ open, onClose, onSubmit }: { open: boolean; onClose: () => void; onSubmit: (l: MyListing) => void }) {
  const t = useT();
  const term = useTerm();
  const num = useNum();
  const taka = useTaka();
  const owned = useOwnedIds();
  const others = books.filter((b) => !owned.includes(b.id));
  const [bookId, setBookId] = useState(owned[0] ?? books[0].id);
  const [condition, setCondition] = useState<Condition>("Good");
  const [price, setPrice] = useState(150);
  const [area, setArea] = useState<Area>("Dhanmondi");
  const [pickup, setPickup] = useState(true);
  const [delivery, setDelivery] = useState(false);
  const [photos, setPhotos] = useState(0);
  const [note, setNote] = useState("");
  const book = getBook(bookId) ?? books[0];
  const noMethod = !pickup && !delivery;

  return (
    <Sheet open={open} onClose={onClose} title={t("Sell a book", "বই বিক্রি করুন")}>
      <div className="flex items-end gap-3">
        <BookCover book={book} size="sm" />
        <Field label={t("Book", "বই")} className="min-w-0 flex-1">
          {(a) => (
            <select {...a} value={bookId} onChange={(e) => setBookId(e.target.value)} className={field}>
              {owned.length > 0 && (
                <optgroup label={t("Your books", "আপনার বই")}>
                  {owned.map((id) => (
                    <option key={id} value={id}>
                      {getBook(id)!.title}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label={t("All books", "সব বই")}>
                {others.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title}
                  </option>
                ))}
              </optgroup>
            </select>
          )}
        </Field>
      </div>

      <p className="mb-2 mt-6 text-sm font-medium">{t("Condition", "অবস্থা")}</p>
      <div className="flex flex-wrap gap-2">
        {conditions.map((c) => (
          <Chip key={c} active={condition === c} onClick={() => setCondition(c)}>
            {term(c)}
          </Chip>
        ))}
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3">
        <Field label={t("Price (৳)", "দাম (৳)")} error={!price ? t("Enter a price", "দাম লিখুন") : undefined}>
          {(a) => (
            <input
              {...a}
              type="number"
              inputMode="numeric"
              min={0}
              value={price || ""}
              onChange={(e) => setPrice(Math.max(0, Number(e.target.value) || 0))}
              className={field}
            />
          )}
        </Field>
        <Field label={t("Area", "এলাকা")}>
          {(a) => (
            <select {...a} value={area} onChange={(e) => setArea(e.target.value as Area)} className={field}>
              {areas.map((x) => (
                <option key={x} value={x}>
                  {term(x)}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>

      <div className="mt-3 divide-y divide-line">
        <Switch label={t("Pickup", "সরাসরি নেওয়া")} checked={pickup} onChange={setPickup} />
        <Switch label={t("Delivery", "ডেলিভারি")} checked={delivery} onChange={setDelivery} />
      </div>
      {noMethod && (
        <p role="alert" className="mt-1 text-xs text-danger">
          {t("Choose pickup or delivery", "সরাসরি নেওয়া বা ডেলিভারি বেছে নিন")}
        </p>
      )}

      <p className="mb-2 mt-6 text-sm font-medium">{t("Photos (optional)", "ছবি (ঐচ্ছিক)")}</p>
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: photos }).map((_, i) => (
          <div
            key={i}
            role="img"
            className="grid size-16 place-items-center rounded-xl"
            style={{ background: book.cover.bg, color: book.cover.fg }}
            aria-label={t(`Photo ${i + 1}`, `ছবি ${num(i + 1)}`)}
          >
            <BookOpen size={18} aria-hidden />
          </div>
        ))}
        {photos < 4 && (
          <button
            type="button"
            onClick={() => setPhotos((n) => n + 1)}
            aria-label={t("Add photo", "ছবি যোগ করুন")}
            className="grid size-16 place-items-center rounded-xl border border-dashed border-line-strong text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink"
          >
            <Camera size={20} aria-hidden />
          </button>
        )}
      </div>

      <Field label={t("Note (optional)", "নোট (ঐচ্ছিক)")} className="mt-6" aside={<Counter value={note} max={LISTING_NOTE_MAX} />}>
        {(a) => (
          <textarea
            {...a}
            rows={2}
            maxLength={LISTING_NOTE_MAX}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className={textareaField.replace("min-h-28", "min-h-20")}
          />
        )}
      </Field>

      <Button
        size="lg"
        className="mt-6 w-full"
        disabled={!price || noMethod}
        onClick={() =>
          onSubmit({
            id: `my${Date.now()}`,
            bookId,
            seller: ME,
            condition,
            price,
            area,
            pickup,
            delivery,
            note: note.trim() || undefined,
            photos,
            ago: "now",
            status: "active",
            at: Date.now(),
          })
        }
      >
        {t(`List for ${taka(price)}`, `${taka(price)}-এ তালিকাভুক্ত করুন`)}
      </Button>
    </Sheet>
  );
}
