"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ExternalImg } from "@/components/external-media";
import { useNum, useT } from "@/components/i18n";
import { Button, cn } from "@/components/ui";
import { clothFor } from "@/lib/cloth";
import { coverSrc } from "@/lib/cover-src";
import { missingVolumes, volumeLabel, volumeOrder } from "@/lib/editions";
import type { Edition, Work } from "@/server/catalog/db";

/** Volumes shown before "Show all": a tafsir may have thirty. */
const FIRST = 6;
/** Publishers shown before "+4": Beheshti Zewar has ten. */
const FIRST_HOUSES = 6;

/** ed null: a volume the book has and the catalog does not. */
type Tile = { volume: string | null; ed: Edition | null; n: number };
/** One publisher's volumes. id null: volumes of publishers we hold only one of. */
type Cut = { id: string | null; name: string | null; tiles: Tile[] };

/**
 * The complete book and each volume, with the edition that stands for it. Publishers cut a long book differently (volume 4 of one is
 * not volume 4 of another), so volumes are laid out publisher by publisher, the one on show first, then who has most.
 */
export function volumeCuts(work: Work, current: Edition): Cut[] {
  const vols = work.editions.filter((e) => e.volume);
  if (!work.one_book || !vols.length) return [];
  const best = (eds: Edition[]) => [...eds].sort((a, b) => Number(b.id === current.id) - Number(a.id === current.id) || a.level - b.level)[0];
  const tiles = (eds: Edition[]): Tile[] => {
    const by = new Map<string | null, Edition[]>();
    for (const e of eds) by.set(e.volume, [...(by.get(e.volume) ?? []), e]);
    return [...by].sort(([a], [b]) => volumeOrder(a) - volumeOrder(b)).map(([volume, x]) => ({ volume, ed: best(x), n: x.length }));
  };
  const last = (eds: Edition[]) => Math.max(0, ...eds.map((e) => Number(e.volume?.split("/")[0].split("-").pop() ?? 0)));
  /** With an empty place for each volume missing up to `total`. */
  const filled = (eds: Edition[], total: number) =>
    [...tiles(eds), ...missingVolumes(eds.map((e) => e.volume), total).map((volume) => ({ volume, ed: null, n: 0 }))].sort((a, b) => volumeOrder(a.volume) - volumeOrder(b.volume));
  const whole = tiles(work.editions.filter((e) => !e.volume));
  const houses = new Map<string, Edition[]>();
  for (const e of vols) if (e.publisher_id) houses.set(e.publisher_id, [...(houses.get(e.publisher_id) ?? []), e]);
  const sets = [...houses].filter(([, eds]) => new Set(eds.map((e) => e.volume)).size > 1);
  const all: Cut[] = [{ id: null, name: null, tiles: [...whole, ...filled(vols, Math.max(work.one_book.volumes, last(vols)))] }];
  if (sets.length < 2) return all;
  const rest = vols.filter((e) => !sets.some(([id]) => id === e.publisher_id));
  const cuts: Cut[] = sets.map(([id, eds]) => ({ id, name: eds[0].publisher, tiles: [...whole, ...filled(eds, last(eds))] }));
  cuts.sort((a, b) => Number(b.id === current.publisher_id) - Number(a.id === current.publisher_id) || b.tiles.length - a.tiles.length);
  if (rest.length) cuts.push({ id: null, name: null, tiles: [...whole, ...tiles(rest)] });
  // the volume on show may be one of the rest
  return cuts.sort((a, b) => Number(b.tiles.some((x) => x.ed?.id === current.id && x.volume)) - Number(a.tiles.some((x) => x.ed?.id === current.id && x.volume)));
}

/**
 * One book printed in volumes (D-122): the complete book and each volume, one tile each. A volume opens as an edition of this page,
 * so its readers, ratings and reviews are the book's.
 */
export function WorkVolumes({ work, current, href }: { work: Work; current: Edition; href: (e: Edition) => string }) {
  const t = useT();
  const num = useNum();
  const [all, setAll] = useState(false);
  const cuts = useMemo(() => volumeCuts(work, current), [work, current]);
  const [picked, setPicked] = useState<{ id: string | null; at: string }>();
  const [allHouses, setAllHouses] = useState(false);
  if (!work.one_book || !cuts.length) return null;
  // The publisher chosen here, until an edition of another one is opened elsewhere on the page.
  const cut = cuts.find((c) => picked && c.id === picked.id && (picked.at === current.id || c.tiles.some((x) => x.ed?.id === current.id))) ?? cuts[0];
  const tiles = cut.tiles;
  const count = cuts.length > 1 ? tiles.filter((x) => x.volume && x.ed).length : work.one_book.volumes;
  const shown = all ? tiles : tiles.filter((x, i) => i < FIRST || x.ed?.id === current.id);
  return (
    <section aria-labelledby="w-volumes" className="mt-6">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 id="w-volumes" className="font-display text-lg font-semibold tracking-tight">
          {t("Volumes", "খণ্ড")}
        </h2>
        {count > 1 && <span className="text-sm tabular-nums text-ink-soft">{num(count)}</span>}
      </div>
      {cuts.length > 1 && (
        <div role="group" aria-label={t("Publisher", "প্রকাশক")} className="mb-3 flex flex-wrap gap-2">
          {cuts.filter((c, i) => allHouses || i < FIRST_HOUSES || c === cut).map((c) => (
            <button
              key={c.id ?? "rest"}
              type="button"
              aria-pressed={c === cut}
              onClick={() => (setPicked({ id: c.id, at: current.id }), setAll(false))}
              className={cn("min-h-9 max-w-full truncate rounded-full border px-3 text-sm font-medium", c === cut ? "border-forest bg-forest-soft text-forest" : "border-line text-ink-soft hover:bg-surface-2")}
            >
              {c.name ?? t("Others", "অন্যান্য")}
            </button>
          ))}
          {!allHouses && cuts.length > FIRST_HOUSES && (
            <button
              type="button"
              onClick={() => setAllHouses(true)}
              aria-label={t(`${cuts.length - FIRST_HOUSES} more publishers`, `আরও ${num(cuts.length - FIRST_HOUSES)} প্রকাশক`)}
              className="min-h-9 rounded-full px-3 text-sm font-medium text-forest hover:bg-surface-2"
            >
              +{num(cuts.length - FIRST_HOUSES)}
            </button>
          )}
        </div>
      )}
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {shown.map(({ volume, ed, n }) => {
          if (!ed)
            return (
              <li key={volume} className="min-w-0 p-1.5 text-center text-xs text-ink-soft">
                <span className="block aspect-[2/3] w-full rounded border-2 border-dashed border-line bg-surface-2/40" aria-hidden />
                <span className="mt-1.5 block font-medium">{volumeLabel(volume, t, num)}</span>
                <span className="block">{t("Not in the catalog", "ক্যাটালগে নেই")}</span>
              </li>
            );
          const on = ed.id === current.id;
          const cloth = <span className="block aspect-[2/3] w-full rounded shadow-xs" style={{ background: clothFor(work.id).bg }} />;
          return (
            <li key={volume ?? "all"} className="min-w-0">
              <Link
                href={href(ed)}
                replace
                scroll={false}
                prefetch={false}
                aria-current={on ? "true" : undefined}
                className={cn("block rounded-lg p-1.5 text-center text-xs text-ink-soft", on ? "bg-forest-soft" : "hover:bg-surface-2")}
              >
                {ed.cover_url ? (
                  <ExternalImg
                    src={coverSrc(ed.cover_url, 128)}
                    kind="cover"
                    entity={{ type: "work", id: work.id }}
                    fallback={cloth}
                    alt=""
                    width={128}
                    height={192}
                    loading="lazy"
                    decoding="async"
                    className="aspect-[2/3] w-full rounded object-cover shadow-xs"
                  />
                ) : (
                  cloth
                )}
                <span className="mt-1.5 block font-medium text-ink">{volumeLabel(volume, t, num)}</span>
                {ed.publisher && <span className="line-clamp-2">{ed.publisher}</span>}
                {ed.pages && <span className="block tabular-nums">{`${num(ed.pages)} ${t("pages", "পৃষ্ঠা")}`}</span>}
                {n > 1 && <span className="block">{t(`${n} editions`, `${num(n)}টি সংস্করণ`)}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
      {tiles.length > FIRST && (
        <Button variant="ghost" size="sm" className="mt-2 w-full" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? t("Show fewer", "কম দেখুন") : t(`Show all ${num(tiles.length)}`, `সব ${num(tiles.length)}টি দেখুন`)}
        </Button>
      )}
    </section>
  );
}
