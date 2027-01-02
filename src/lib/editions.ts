// A book's editions as the reader picks "Your copy" (D-072) and "Edition you read" (D-034): the few
// facts that tell copies apart. Shared by the book page, the log sheet and /api/catalog/works/<id>/editions.

import type { Entry } from "@/lib/reader-data";
import type { Edition, Work } from "@/server/catalog/db";

export type EditionChoice = {
  id: string;
  title: string;
  publisher: string | null;
  year: number | null;
  format: string | null;
  translators: string | null;
  pages: number | null;
  cover: string | null;
  /** One volume of a book printed in volumes ("2", "1-2"); null: the whole book. */
  volume: string | null;
  /** How many volumes the book has, held here or not; null: not a book in volumes. */
  volumes?: number | null;
};

export const FORMAT: Record<string, [string, string]> = {
  hardcover: ["Hardcover", "হার্ডকভার"],
  paperback: ["Paperback", "পেপারব্যাক"],
  ebook: ["eBook", "ই-বুক"],
  audiobook: ["Audiobook", "অডিওবুক"],
};

const BANGLA = /[\u0980-\u09FF]/;

/**
 * An edition's title as readers see it: the one printed on it. Libraries write Bangla titles in their own English letters
 * ("Pūrba Bāṅalāra sāmaẏikapatra"), which stands on no cover: there the book's Bangla title is shown.
 */
export function editionTitle(work: Pick<Work, "title">, ed: Pick<Edition, "title" | "lang">): string {
  const transliterated = (!ed.lang || ed.lang === "bn") && !BANGLA.test(ed.title) && BANGLA.test(work.title);
  return transliterated ? work.title : ed.title;
}

export function editionChoices(work: Work): EditionChoice[] {
  const translators = new Map(work.translations.flatMap((g) => g.edition_ids.map((id) => [id, g.translators] as const)));
  const eds = work.one_book ? [...work.editions].sort((a, b) => volumeOrder(a.volume) - volumeOrder(b.volume)) : work.editions;
  return eds.map((e) => ({
    id: e.id,
    title: editionTitle(work, e),
    publisher: e.publisher,
    year: e.pub_year,
    format: e.format,
    translators: translators.get(e.id) || null,
    pages: e.pages,
    cover: e.cover_url,
    volume: e.volume,
    volumes: work.one_book?.volumes ?? null,
  }));
}

type T = (en: string, bn: string) => string;
type Num = (n: number | string) => string;

const BN_NTH: Record<string, string> = { 1: "ম", 2: "য়", 3: "য়", 4: "র্থ", 5: "ম", 6: "ষ্ঠ", 7: "ম", 8: "ম", 9: "ম", 10: "ম" };

/** "Volume 2" / "২য় খণ্ড", "Volumes 1–2" / "১ম–২য় খণ্ড", "Volume 1, part 3" / "১ম খণ্ড, ৩য় ভাগ"; "Complete" / "অখণ্ড" for the whole book. */
export function volumeLabel(volume: string | null, t: T, num: Num) {
  if (!volume) return t("Complete", "অখণ্ড");
  const nth = (n: string) => num(n) + (BN_NTH[n] ?? "তম");
  const [v, part] = volume.split("/");
  if (part) return t(`Volume ${v}, part ${part}`, `${nth(v)} খণ্ড, ${nth(part)} ভাগ`);
  const [a, b] = volume.split("-");
  return t(b ? `Volumes ${a}–${b}` : `Volume ${a}`, `${nth(a)}${b ? `–${nth(b)}` : ""} খণ্ড`);
}

/** Where a volume starts ("3-4" → 3, "1/10" → 1.1) and ends ("3-4" → 4.99, "1/10" → 1.1), in reading order; 0 for the whole book. */
export const volumeOrder = (volume: string | null) => {
  if (!volume) return 0;
  const [v, part] = volume.split("/");
  return parseInt(v, 10) + (part ? parseInt(part, 10) / 100 : 0);
};
const volumeEnd = (volume: string | null) => (!volume ? 0 : volume.includes("/") ? volumeOrder(volume) : parseInt(volume.split("-").pop()!, 10) + 0.99);

/** Is there more of the book after this volume? A later volume counts when the catalog only knows of it, too. */
export const moreAfter = (volume: string, editions: Pick<EditionChoice, "volume" | "volumes">[]) =>
  editions.some((e) => volumeEnd(e.volume) > volumeEnd(volume) || (e.volumes ?? 0) > Math.floor(volumeEnd(volume)));

/** The edition to read after `mine`: the nearest later volume we hold, of the same publisher when there is one. Undefined: none, or one between is missing. */
export function nextVolume(mine: EditionChoice, editions: EditionChoice[]): EditionChoice | undefined {
  const end = volumeEnd(mine.volume);
  const next = editions
    .filter((e) => e.volume && volumeOrder(e.volume) > volumeOrder(mine.volume) && volumeEnd(e.volume) > end && Math.floor(volumeOrder(e.volume)) <= Math.floor(end) + 1)
    .sort((a, b) => volumeOrder(a.volume) - volumeOrder(b.volume));
  return next.find((e) => e.publisher === mine.publisher) ?? next[0];
}

/** The volumes not held, 1 to `total`: ["2", "5"]. More than three in a row are one entry: ["2-9"]. */
export function missingVolumes(held: (string | null)[], total: number): string[] {
  const has = (n: number) => held.some((v) => v && Math.floor(volumeOrder(v)) <= n && n <= Math.floor(volumeEnd(v)));
  const out: string[] = [];
  for (let n = 1; n <= total; n++) {
    if (has(n)) continue;
    let end = n;
    while (end < total && !has(end + 1)) end++;
    if (end - n >= 3) out.push(`${n}-${end}`);
    else for (let i = n; i <= end; i++) out.push(String(i));
    n = end;
  }
  return out;
}

/** "Volume 2 · Hardcover · 2019 · Anyaprokash"; the title when nothing else is known. */
export const editionLabel = (e: EditionChoice, t: T, num: Num) =>
  [e.volume && volumeLabel(e.volume, t, num), e.format && FORMAT[e.format] ? t(...FORMAT[e.format]) : null, e.year ? num(e.year) : null, e.publisher].filter(Boolean).join(" · ") || e.title;

/** How many pages the reader's copy has; 0 = not known. The book's own count stands in until they pick a copy. */
export const copyPages = (e: Pick<Entry, "pages" | "editionId"> | undefined, book: { pages: number }) =>
  e?.pages ?? (e?.editionId ? 0 : book.pages);
