"use client";

import { Check, Search } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useT } from "@/components/i18n";
import { Spinner, searchField } from "@/components/ui";
import type { Choice, NoteKind } from "@/lib/catalog-review";

/** Search-and-pick one book, author, publisher or series (/api/catalog/pick). */
export function EntityPicker({
  type,
  value,
  onChange,
  exclude,
  label,
}: {
  type: NoteKind;
  value: Choice | null;
  onChange: (c: Choice | null) => void;
  exclude?: string;
  label: string;
}) {
  const t = useT();
  const id = useId();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Choice[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const s = q.trim();
    if (s.length < 2) {
      setHits([]);
      return;
    }
    const ctl = new AbortController();
    const timer = setTimeout(async () => {
      setBusy(true);
      try {
        const r = await fetch(`/api/catalog/pick?type=${type}&q=${encodeURIComponent(s)}`, { signal: ctl.signal });
        const j = await r.json();
        setHits((j.hits ?? []).filter((h: Choice) => h.id !== exclude));
      } catch {
        /* aborted or offline: keep the last list */
      } finally {
        setBusy(false);
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
  }, [q, type, exclude]);

  return (
    <div>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <div className="relative">
        <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden />
        <input
          id={id}
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={label}
          autoComplete="off"
          className={searchField}
        />
        {busy && <Spinner size={16} className="absolute right-4 top-1/2 -translate-y-1/2 text-ink-soft" />}
      </div>
      {value && !hits.some((h) => h.id === value.id) && <PickRow c={value} on onClick={() => onChange(null)} />}
      {hits.length > 0 && (
        <ul className="mt-2 divide-y divide-line rounded-xl border border-line" aria-label={t("Results", "ফলাফল")}>
          {hits.map((h) => (
            <li key={h.id}>
              <PickRow c={h} on={value?.id === h.id} onClick={() => onChange(value?.id === h.id ? null : h)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function PickRow({ c, on, onClick }: { c: Choice; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left text-sm transition-colors hover:bg-surface-2 ${on ? "bg-forest-soft" : ""}`}
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{c.label}</span>
        {c.sub && <span className="block truncate text-xs text-ink-soft">{c.sub}</span>}
      </span>
      {on && <Check size={16} className="shrink-0 text-forest" aria-hidden />}
    </button>
  );
}
