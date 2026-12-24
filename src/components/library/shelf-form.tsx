"use client";

import { useState } from "react";
import { useT } from "@/components/i18n";
import { type CustomShelf, shelfColors } from "@/components/library/shelves-store";
import { ViewSwitch } from "@/components/shelf/shelf-books";
import { Button, Counter, Field, Switch, field, textareaField } from "@/components/ui";
import { SHELF_DESCRIPTION_MAX, SHELF_NAME_MAX } from "@/lib/limits";

type Draft = Omit<CustomShelf, "id">;

/** Create / edit form for a shelf (a Letterboxd-style list), used inside a Sheet. Its cover has its own sheet. */
export function ShelfForm({ initial, onSave }: { initial?: Draft; onSave: (d: Draft) => void }) {
  const t = useT();
  const [d, setD] = useState<Draft>(initial ?? { name: "", description: "", isPublic: true, color: shelfColors[0], bookIds: [] });
  const desc = d.description ?? "";

  return (
    <>
      <Field label={t("Name", "নাম")} aside={<Counter value={d.name} max={SHELF_NAME_MAX} />}>
        {(a) => (
          <input
            {...a}
            value={d.name}
            onChange={(e) => setD({ ...d, name: e.target.value })}
            placeholder={t("Name", "শেলফের নাম")}
            maxLength={SHELF_NAME_MAX}
            autoComplete="off"
            className={field}
          />
        )}
      </Field>

      <Field className="mt-4" label={t("Description", "বিবরণ")} aside={<Counter value={desc} max={SHELF_DESCRIPTION_MAX} />}>
        {(a) => (
          <textarea {...a} value={desc} onChange={(e) => setD({ ...d, description: e.target.value })} maxLength={SHELF_DESCRIPTION_MAX} rows={3} className={textareaField} />
        )}
      </Field>

      <div className="mt-2">
        <Switch
          checked={d.isPublic}
          onChange={(v) => setD({ ...d, isPublic: v })}
          label={<span className="text-sm">{d.isPublic ? t("Public: anyone can find it", "পাবলিক: যে কেউ খুঁজে পাবে") : t("Private: only you", "প্রাইভেট: শুধু আপনি")}</span>}
        />
        <Switch checked={Boolean(d.numbered)} onChange={(v) => setD({ ...d, numbered: v })} label={<span className="text-sm">{t("Number the books", "বইয়ে ক্রম দেখান")}</span>} />
      </div>

      <div className="mt-2 flex items-center justify-between gap-3">
        <span className="text-sm font-medium">{t("Show as", "যেভাবে দেখাবে")}</span>
        <ViewSwitch value={d.view ?? "covers"} onChange={(view) => setD({ ...d, view })} />
      </div>

      <Button className="mt-5 w-full" disabled={!d.name.trim()} onClick={() => onSave({ ...d, name: d.name.trim(), description: desc.trim() || undefined })}>
        {t("Save", "সেভ")}
      </Button>
    </>
  );
}
