"use client";

// Choosing one of my own books: the works of the author or publisher page I manage (/api/studio/works).

import { useEffect, useState } from "react";
import { CatalogCover } from "@/components/catalog/catalog-cover";
import { useT } from "@/components/i18n";
import { Sheet } from "@/components/sheet";
import { SkeletonList, field } from "@/components/ui";
import type { WorkHit } from "@/server/catalog/db";

const fetchBooks = (page: string, q = "") =>
  fetch(`/api/studio/works?entity=${page}&q=${encodeURIComponent(q)}`, { cache: "no-store" })
    .then((r) => (r.ok ? (r.json() as Promise<{ hits: WorkHit[]; entity?: { id: string } }>) : null))
    .catch(() => null)
    .then((r) => (r?.entity?.id === page ? r.hits : []));

/** Does the page have a book to link? A writer without books is not offered the button. */
export function useHasBooks(page: string | null) {
  const [has, setHas] = useState(false);
  useEffect(() => {
    if (!page) return setHas(false);
    let live = true;
    void fetchBooks(page).then((h) => live && setHas(h.length > 0));
    return () => {
      live = false;
    };
  }, [page]);
  return has;
}

export function OwnBookSheet({ page, open, onClose, onPick }: { page: string | null; open: boolean; onClose: () => void; onPick: (b: { id: string; title: string }) => void }) {
  const t = useT();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<WorkHit[] | null>(null);
  useEffect(() => {
    if (!open || !page) return;
    let live = true;
    const timer = setTimeout(() => void fetchBooks(page, q.trim()).then((h) => live && setHits(h)), q ? 300 : 0);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [open, page, q]);
  return (
    <Sheet open={open} onClose={onClose} title={t("Choose a book", "বই বাছুন")}>
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Search", "খুঁজুন")} aria-label={t("Search", "খুঁজুন")} className={field} />
      {!hits ? (
        <SkeletonList rows={3} />
      ) : hits.length === 0 ? (
        <p className="py-6 text-center text-sm text-ink-soft">{t("No books", "কোনো বই নেই")}</p>
      ) : (
        <ul className="mt-3 divide-y divide-line">
          {hits.map((w) => (
            <li key={w.work_id}>
              <button type="button" onClick={() => onPick({ id: w.work_id, title: w.title })} className="flex min-h-14 w-full items-center gap-3 py-2 text-left hover:text-forest">
                <span className="w-9 shrink-0">
                  <CatalogCover id={w.work_id} title={w.title} author={w.authors ?? ""} authorEn={w.authors_en} url={w.cover_url} size="sm" fill />
                </span>
                <span className="min-w-0 truncate font-serif">{w.title}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}
