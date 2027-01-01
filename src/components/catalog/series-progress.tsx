"use client";

import { BookmarkPlus, Check, House } from "lucide-react";
import Link from "@/components/link";
import { useMemo } from "react";
import { workHref } from "@/components/catalog/parts";
import { wantIt } from "@/lib/reading";
import { guestMay } from "@/components/guest-gate";
import { useNum, useT } from "@/components/i18n";
import { isOwned, isRead, useLibrary } from "@/components/library-store";
import { useToast } from "@/components/toast";
import { Button, IconButton, Progress } from "@/components/ui";
import { bookTitleInSeries, volumeNo } from "@/lib/catalog-series";
import type { SeriesItem } from "@/server/catalog/db";

/** "Want all" adds one book per request, so it is offered up to this many. */
const WANT_MAX = 40;

/**
 * How far the reader is in this list: read (or, for a set, owned) out of the books here, the next one,
 * and "Want all". Entries with the same number (two translations of one book) count once.
 */
export function SeriesProgress({ items, series, set }: { items: SeriesItem[]; series: string; set: boolean }) {
  const t = useT();
  const num = useNum();
  const toast = useToast();
  const { library, act } = useLibrary();
  const units = useMemo(() => {
    const by = new Map<string, SeriesItem[]>();
    for (const h of items) {
      const n = volumeNo(h, set);
      const k = n != null ? `n${n}` : h.work_id;
      by.set(k, [...(by.get(k) ?? []), h]);
    }
    return [...by.values()];
  }, [items, set]);
  const read = units.filter((u) => u.some((h) => isRead(library[h.work_id]))).length;
  const owned = units.filter((u) => u.some((h) => isOwned(library[h.work_id]))).length;
  const next = read > 0 ? units.find((u) => !u.some((h) => isRead(library[h.work_id])))?.[0] : undefined;
  const fresh = units.filter((u) => !u.some((h) => library[h.work_id] && library[h.work_id].shelf !== "none"));
  if (units.length < 2) return null;
  const wantAll = () => {
    if (!guestMay("mine", wantAll)) return;
    fresh.forEach((u) => act(u[0].work_id, wantIt));
    toast(t(`${num(fresh.length)} added to your Reading list`, `${num(fresh.length)}টি বই পড়ার তালিকায় যোগ হয়েছে`), "success");
  };
  const showWant = fresh.length > 1 && fresh.length <= WANT_MAX;
  if (!read && !(set && owned) && !showWant) return null;
  return (
    <div className="mb-3 mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
      {read > 0 && (
        <div className="min-w-48 flex-1">
          <p>{t(`You've read ${num(read)} of ${num(units.length)}`, `${num(units.length)}টির মধ্যে ${num(read)}টি পড়েছেন`)}</p>
          <Progress value={(read / units.length) * 100} className="mt-1.5" />
          {next && (
            <Link href={workHref(next)} className="mt-1 block truncate text-forest underline-offset-4 hover:underline">
              {t("Next", "এরপর")}: {bookTitleInSeries(next.title, series)}
            </Link>
          )}
        </div>
      )}
      {set && owned > 0 && <p className="text-ink-soft">{t(`You own ${num(owned)} of ${num(units.length)}`, `${num(units.length)}টির মধ্যে ${num(owned)}টি আপনার আছে`)}</p>}
      {showWant && (
        <Button variant="secondary" size="sm" onClick={wantAll}>
          <BookmarkPlus size={16} aria-hidden /> {fresh.length === units.length ? t("Want all", "সব পড়তে চাই") : t(`Want the other ${num(fresh.length)}`, `বাকি ${num(fresh.length)}টি পড়তে চাই`)}
        </Button>
      )}
    </div>
  );
}

/** A tick on a book the reader has read. */
export function ReadTick({ id }: { id: string }) {
  const t = useT();
  const { library } = useLibrary();
  if (!isRead(library[id])) return null;
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-forest">
      <Check size={14} aria-hidden /> {t("Read", "পড়েছি")}
    </span>
  );
}

/** "I own this volume", one tap. */
export function OwnTick({ id, name }: { id: string; name: string }) {
  const t = useT();
  const { library, set } = useLibrary();
  const on = isOwned(library[id]);
  const flip = () => guestMay("mine", flip) && set(id, { owned: !on });
  return (
    <IconButton
      label={on ? t(`Owned: ${name}`, `আমার আছে: ${name}`) : t(`I own ${name}`, `${name} আমার আছে`)}
      aria-pressed={on}
      onClick={flip}
      className={on ? "text-forest" : "text-ink-soft"}
    >
      <House size={18} fill={on ? "currentColor" : "none"} aria-hidden />
    </IconButton>
  );
}
