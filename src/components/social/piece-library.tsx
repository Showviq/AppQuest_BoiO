"use client";

// Everything one writer posted, as a short searchable list (D-088): words, type, year and month, order.
// In Studio, on the author page and on a reader's profile. The server searches (posts.ts pieceLibrary).

import { ChevronRight, EyeOff, Pencil, Pin, Search, SearchX } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useFmt, useNum, useT } from "@/components/i18n";
import { useMe } from "@/components/me-store";
import { postHref, postLabel } from "@/components/social/author-posts";
import { usePostsVersion } from "@/components/social/posts-store";
import { Button, Chip, EmptyState, Rail, SkeletonList, field, searchField } from "@/components/ui";
import { dayKey } from "@/lib/dates";
import type { AuthorPost, PieceLibrary } from "@/lib/reader-data";

const TYPES: [string, string, string][] = [
  ["poem", "Poems", "কবিতা"],
  ["story", "Stories", "গল্প"],
  ["essay", "Essays", "প্রবন্ধ"],
  ["parts", "In parts", "পর্ব"],
  ["update", "Updates", "আপডেট"],
  ["note", "Notes", "নোট"],
  ["excerpt", "Excerpts", "অংশবিশেষ"],
];
const SORTS: [string, string, string][] = [
  ["newest", "Newest", "নতুন আগে"],
  ["oldest", "Oldest", "পুরোনো আগে"],
  ["title", "Title", "শিরোনাম"],
  ["liked", "Most liked", "বেশি পছন্দ"],
];
type Filters = { q: string; type: string; year: string; month: string; sort: string };
const NONE: Filters = { q: "", type: "", year: "", month: "", sort: "newest" };
/** Fewer than this need no search. */
const FEW = 4;
/** Filters last while the app is open, so Back from a piece returns to the same list. */
const kept = new Map<string, Filters>();

const pill = field.replace("h-12 w-full", "h-10 min-w-0").replace("rounded-xl", "rounded-full").replace("px-4", "px-3 text-sm");

/** `pieces`: poems, stories and essays only. `edit`: where a row's pencil goes, for the writer. */
export function PieceList({ by, pieces, edit, empty }: { by: string; pieces?: boolean; edit?: (p: AuthorPost) => string; empty?: React.ReactNode }) {
  const t = useT();
  const n = useNum();
  const fmt = useFmt();
  const me = useMe();
  const version = usePostsVersion();
  const key = `${by}|${pieces ? 1 : 0}`;
  const [f, setF] = useState<Filters>(() => kept.get(key) ?? NONE);
  const [data, setData] = useState<PieceLibrary | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const asked = useRef(0);

  const url = useCallback(
    (offset: number) => {
      const sp = new URLSearchParams({ by, ...(pieces ? { pieces: "1" } : {}), ...(offset ? { offset: String(offset) } : {}) });
      for (const [k, v] of Object.entries(f)) if (v.trim()) sp.set(k, v.trim());
      return `/api/posts/library?${sp}`;
    },
    [by, pieces, f],
  );
  const load = useCallback(
    async (offset: number) => {
      const id = ++asked.current;
      setBusy(true);
      const r = await fetch(url(offset), { cache: "no-store" }).then((x) => (x.ok ? (x.json() as Promise<PieceLibrary>) : null)).catch(() => null);
      if (id !== asked.current) return;
      setBusy(false);
      setFailed(!r);
      if (r) setData((d) => (offset && d ? { ...r, posts: [...d.posts, ...r.posts.filter((p) => !d.posts.some((x) => x.id === p.id))] } : r));
    },
    [url],
  );
  // Typing waits a moment; a chip or a menu asks at once.
  const typed = useRef(f.q);
  useEffect(() => {
    const wait = typed.current === f.q ? 0 : 250;
    typed.current = f.q;
    const id = setTimeout(() => void load(0), wait);
    return () => clearTimeout(id);
  }, [load, f.q, me?.id, version]);

  const set = (patch: Partial<Filters>) => {
    const next = { ...f, ...patch };
    kept.set(key, next);
    setF(next);
  };

  if (!data)
    return failed ? (
      <EmptyState compact icon={SearchX} title={t("Could not load", "লোড করা যায়নি")} action={<Button size="sm" variant="outline" onClick={() => void load(0)}>{t("Try again", "আবার চেষ্টা করুন")}</Button>} />
    ) : (
      <SkeletonList rows={3} />
    );
  if (!data.all) return <>{empty}</>;

  const types = TYPES.filter(([id]) => data.types[id]);
  const filtered = Boolean(f.q.trim() || f.type || f.year || f.month);
  const byYear = f.sort === "newest" || f.sort === "oldest";
  const day = (p: AuthorPost) => p.written ?? dayKey(p.created);
  const groups: { year: string; posts: AuthorPost[] }[] = [];
  for (const p of data.posts) {
    const year = byYear ? day(p).slice(0, 4) : "";
    if (groups.at(-1)?.year === year) groups.at(-1)!.posts.push(p);
    else groups.push({ year, posts: [p] });
  }

  return (
    <div>
      {(data.all > FEW || filtered) && (
        <div className="mb-4 flex flex-col gap-2.5">
          <label className="relative block">
            <span className="sr-only">{t("Search the writing", "লেখা খুঁজুন")}</span>
            <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden />
            <input type="search" value={f.q} onChange={(e) => set({ q: e.target.value })} maxLength={100} placeholder={t("Title or words", "শিরোনাম বা শব্দ")} className={searchField} autoComplete="off" />
          </label>
          {types.length > 1 && (
            <Rail as="div" className="gap-2" role="group" label={t("Type", "ধরন")}>
              <Chip active={!f.type} onClick={() => set({ type: "" })}>
                {t("All", "সব")} <span className="tabular-nums opacity-75">{n(data.all)}</span>
              </Chip>
              {types.map(([id, en, bn]) => (
                <Chip key={id} active={f.type === id} onClick={() => set({ type: f.type === id ? "" : id })}>
                  {t(en, bn)} <span className="tabular-nums opacity-75">{n(data.types[id])}</span>
                </Chip>
              ))}
            </Rail>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label={t("Year", "সাল")} value={f.year} onChange={(e) => set({ year: e.target.value })} className={pill}>
              <option value="">{t("Any year", "সব সাল")}</option>
              {data.years.map((y) => (
                <option key={y} value={y}>
                  {n(y)}
                </option>
              ))}
            </select>
            <select aria-label={t("Month", "মাস")} value={f.month} onChange={(e) => set({ month: e.target.value })} className={pill}>
              <option value="">{t("Any month", "সব মাস")}</option>
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i} value={i + 1}>
                  {fmt.month(`2026-${String(i + 1).padStart(2, "0")}-15`)}
                </option>
              ))}
            </select>
            <select aria-label={t("Order", "ক্রম")} value={f.sort} onChange={(e) => set({ sort: e.target.value })} className={pill}>
              {SORTS.map(([id, en, bn]) => (
                <option key={id} value={id}>
                  {t(en, bn)}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}
      {filtered && (
        <p className="mb-2 flex items-center justify-between text-sm text-ink-soft" aria-live="polite">
          <span>{t(`${data.total} found`, `${n(data.total)}টি পাওয়া গেছে`)}</span>
          <button type="button" onClick={() => set({ ...NONE, sort: f.sort })} className="min-h-9 font-medium text-forest hover:underline">
            {t("Clear", "মুছুন")}
          </button>
        </p>
      )}
      {data.posts.length === 0 ? (
        <EmptyState compact icon={SearchX} title={t("No matches here", "এখানে কিছু মেলেনি")} />
      ) : (
        <div className={`flex flex-col gap-4 transition-opacity ${busy ? "opacity-60" : ""}`}>
          {groups.map((g, i) => (
            <section key={`${g.year}-${i}`} aria-label={g.year ? n(Number(g.year)) : undefined}>
              {g.year && data.years.length > 1 && <h3 className="mb-1.5 text-xs font-semibold tabular-nums tracking-wide text-ink-soft">{n(Number(g.year))}</h3>}
              <ul className="divide-y divide-line rounded-2xl border border-line bg-surface pl-4 pr-2 shadow-xs">
                {g.posts.map((p) => (
                  <Row key={p.id} p={p} date={fmt.date(day(p))} edit={p.mine ? edit?.(p) : undefined} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      {data.more && (
        <Button variant="outline" className="mt-4 w-full" loading={busy} onClick={() => void load(data.posts.length)}>
          {t("More", "আরও")}
        </Button>
      )}
    </div>
  );
}

function Row({ p, date, edit }: { p: AuthorPost; date: string; edit?: string }) {
  const t = useT();
  const n = useNum();
  const title = p.title || (p.story && t(`${p.story.title}, part ${p.story.part}`, `${p.story.title}, পর্ব ${n(p.story.part)}`)) || p.body.split("\n")[0];
  return (
    <li className="flex items-center gap-1">
      <Link href={postHref(p)} className="group flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2">
        <span className="min-w-0 flex-1">
          <span className="block truncate font-serif leading-snug group-hover:text-forest">{title}</span>
          <span className="flex items-center gap-1 text-xs text-ink-soft">
            {p.pinned && <Pin size={11} className="shrink-0" role="img" aria-label={t("Pinned", "পিন করা")} />}
            {p.hidden && <EyeOff size={11} className="shrink-0" role="img" aria-label={t("Hidden", "লুকানো")} />}
            <span className="truncate">
              {t(...postLabel(p))}
              {p.story && p.title && ` · ${p.story.title}, ${n(p.story.part)}`} · {date}
            </span>
          </span>
        </span>
        {!edit && <ChevronRight size={18} className="mr-1 shrink-0 text-ink-soft" aria-hidden />}
      </Link>
      {edit && (
        <Link href={edit} aria-label={t(`Edit ${title}`, `${title} সম্পাদনা`)} className="grid size-11 shrink-0 place-items-center rounded-full text-ink-soft hover:bg-surface-2 hover:text-ink">
          <Pencil size={16} aria-hidden />
        </Link>
      )}
    </li>
  );
}
