"use client";

import { Check } from "lucide-react";
import { useState } from "react";
import { useT } from "@/components/i18n";
import { type CustomShelf, shelfColors } from "@/components/library/shelves-store";
import { Button, Field, Switch, field, textareaField, Counter } from "@/components/ui";
import { books } from "@/lib/mock-data";
import { SHELF_DESCRIPTION_MAX, SHELF_NAME_MAX } from "@/lib/limits";

type Draft = Omit<CustomShelf, "id">;

/** Create / edit form for a shelf (a Letterboxd-style list), used inside a Sheet. */
export function ShelfForm({ initial, onSave }: { initial?: Draft; onSave: (d: Draft) => void }) {
  const t = useT();
  const [d, setD] = useState<Draft>(
    initial ?? { name: "", description: "", isPublic: true, color: shelfColors[0], bookIds: [] }
  );
  const desc = d.description ?? "";

  return (
    <>
      <Field
        label={t("Name", "নাম")}
        aside={<Counter value={d.name} max={SHELF_NAME_MAX} />}
      >
        {(a) => (
          <input
            {...a}
            value={d.name}
            onChange={(e) => setD({ ...d, name: e.target.value })}
            placeholder={t("Shelf name", "শেলফের নাম")}
            maxLength={SHELF_NAME_MAX}
            autoComplete="off"
            className={field}
          />
        )}
      </Field>

      <Field
        className="mt-4"
        label={t("Description", "বিবরণ")}
        aside={<Counter value={desc} max={SHELF_DESCRIPTION_MAX} />}
      >
        {(a) => (
          <textarea
            {...a}
            value={desc}
            onChange={(e) => setD({ ...d, description: e.target.value })}
            maxLength={SHELF_DESCRIPTION_MAX}
            rows={3}
            className={textareaField}
          />
        )}
      </Field>

      <div className="mt-2">
        <Switch
          checked={d.isPublic}
          onChange={(v) => setD({ ...d, isPublic: v })}
          label={
            <span className="text-sm">
              {d.isPublic ? t("Public: anyone can find it", "পাবলিক: যে কেউ খুঁজে পাবে") : t("Private: only you", "প্রাইভেট: শুধু আপনি")}
            </span>
          }
        />
      </div>

      <p id="shelf-cover-label" className="mb-2 mt-3 text-sm font-medium">
        {t("Colour", "রং")}
      </p>
      <div role="group" aria-labelledby="shelf-cover-label" className="flex flex-wrap gap-2">
        {shelfColors.map((c) => (
          <button
            key={c}
            onClick={() => setD({ ...d, color: c })}
            aria-label={`${t("Colour", "রং")} ${c}`}
            aria-pressed={d.color === c}
            type="button"
            className={`grid size-10 place-items-center rounded-full ring-offset-2 ring-offset-surface transition-shadow hover:ring-2 hover:ring-line-strong ${
              d.color === c ? "ring-2 ring-ink" : ""
            }`}
            style={{ background: c }}
          >
            {d.color === c && <Check size={16} className="text-white" aria-hidden />}
          </button>
        ))}
      </div>
      <select
        value={d.coverBookId ?? ""}
        onChange={(e) => setD({ ...d, coverBookId: e.target.value || undefined })}
        className={`${field} mt-3`}
        aria-label={t("Cover book", "কভারের বই")}
      >
        <option value="">{t("Cover: first books", "কভার: প্রথম বইগুলো")}</option>
        {books.map((b) => (
          <option key={b.id} value={b.id}>
            {b.title}
          </option>
        ))}
      </select>

      <Button
        className="mt-5 w-full"
        disabled={!d.name.trim()}
        onClick={() => onSave({ ...d, name: d.name.trim(), description: desc.trim() || undefined })}
      >
        {t("Save", "সেভ")}
      </Button>
    </>
  );
}
