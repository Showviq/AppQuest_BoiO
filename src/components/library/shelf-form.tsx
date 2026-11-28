"use client";

import { Check, Globe, Lock } from "lucide-react";
import { useState } from "react";
import { type CustomShelf, shelfColors } from "@/components/library/shelves-store";
import { Button, Field, field } from "@/components/ui";
import { books } from "@/lib/mock-data";

type Draft = Omit<CustomShelf, "id">;

/** Create / edit form for a custom shelf (used inside a Sheet). */
export function ShelfForm({ initial, onSave }: { initial?: Draft; onSave: (d: Draft) => void }) {
  const [d, setD] = useState<Draft>(initial ?? { name: "", isPublic: true, color: shelfColors[0], bookIds: [] });

  return (
    <>
      <Field label="Name" aside={<span className="text-xs tabular-nums text-ink-soft">{d.name.length}/40</span>}>
        {(a) => (
          <input
            {...a}
            value={d.name}
            onChange={(e) => setD({ ...d, name: e.target.value })}
            placeholder="Shelf name"
            maxLength={40}
            autoComplete="off"
            className={field}
          />
        )}
      </Field>

      <div role="radiogroup" aria-label="Visibility" className="mt-4 grid grid-cols-2 gap-2">
        {[true, false].map((pub) => (
          <button
            key={String(pub)}
            role="radio"
            aria-checked={d.isPublic === pub}
            onClick={() => setD({ ...d, isPublic: pub })}
            type="button"
            className={`flex h-11 items-center justify-center gap-2 rounded-xl border text-sm transition-colors ${
              d.isPublic === pub
                ? "border-forest bg-forest-soft font-semibold text-forest"
                : "border-line-strong/50 hover:border-line-strong hover:bg-surface-2"
            }`}
          >
            {pub ? <Globe size={16} aria-hidden /> : <Lock size={16} aria-hidden />} {pub ? "Public" : "Private"}
          </button>
        ))}
      </div>

      <p id="shelf-cover-label" className="mb-2 mt-4 text-sm font-medium">
        Cover
      </p>
      <div role="group" aria-labelledby="shelf-cover-label" className="flex flex-wrap gap-2">
        {shelfColors.map((c) => (
          <button
            key={c}
            onClick={() => setD({ ...d, color: c, coverBookId: undefined })}
            aria-label={`Colour ${c}`}
            aria-pressed={d.color === c && !d.coverBookId}
            type="button"
            className={`grid size-10 place-items-center rounded-full ring-offset-2 ring-offset-surface transition-shadow hover:ring-2 hover:ring-line-strong ${
              d.color === c && !d.coverBookId ? "ring-2 ring-ink" : ""
            }`}
            style={{ background: c }}
          >
            {d.color === c && !d.coverBookId && <Check size={16} className="text-white" aria-hidden />}
          </button>
        ))}
      </div>
      <select
        value={d.coverBookId ?? ""}
        onChange={(e) => setD({ ...d, coverBookId: e.target.value || undefined })}
        className={`${field} mt-3`}
        aria-label="Use a book as cover"
      >
        <option value="">Plain colour</option>
        {books.map((b) => (
          <option key={b.id} value={b.id}>
            {b.title}
          </option>
        ))}
      </select>

      <Button className="mt-5 w-full" disabled={!d.name.trim()} onClick={() => onSave({ ...d, name: d.name.trim() })}>
        Save
      </Button>
    </>
  );
}
