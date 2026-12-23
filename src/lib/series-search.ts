// Search inside one series page, in the browser: the whole series is already there (মাসুদ রানা, 500+ books).

/** What the search reads of an entry; the slug carries the title's Latin spelling. */
export type Searchable = {
  title: string;
  title_rom: string | null;
  authors: string | null;
  slug: string | null;
  position: string | null;
  contents?: { title: string; key: string | null }[];
};

const latinDigits = (s: string) => s.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));

/** Bangla spelling variants as one, spaces and signs dropped. */
const foldBn = (s: string) =>
  latinDigits(s)
    .normalize("NFD")
    .toLowerCase()
    .replace(/[়ঁঃ্‌‍]/g, "")
    .replace(/ী/g, "ি")
    .replace(/ূ/g, "ু")
    .replace(/ঈ/g, "ই")
    .replace(/ঊ/g, "উ")
    .replace(/ণ/g, "ন")
    .replace(/[ষস]/g, "শ")
    .replace(/ঙ/g, "ং")
    .replace(/ৎ/g, "ত")
    .replace(/[^\p{L}\p{M}\p{N}]/gu, "");

/** Consonants of a Latin word, so "shongket" and "sangket", "dip" and "dwip" meet. */
const bones = (w: string) =>
  w.replace(/x/g, "ks").replace(/ph|f/g, "p").replace(/v/g, "b").replace(/w/g, "").replace(/ng/g, "n").replace(/z/g, "j").replace(/q/g, "k").replace(/[aeiouhy]/g, "").replace(/(.)\1+/g, "$1");

const latinWords = (s: string) => s.toLowerCase().match(/[a-z]+/g) ?? [];

/** The numbers an entry stands at: "২/১" → 2/1 and 2; "১০১–১০৩" → 101, 102, 103. */
function numbersOf(h: Searchable): Set<string> {
  const s = latinDigits(h.position ?? h.title);
  const out = new Set(s.match(/\d+\/\d+|\d+/g) ?? []);
  for (const n of [...out]) if (n.includes("/")) out.add(n.split("/")[0]);
  const run = /(\d+)\D{0,3}\s*[–-]\s*(\d+)/.exec(s);
  if (run && Number(run[2]) - Number(run[1]) < 50) for (let i = Number(run[1]); i < Number(run[2]); i++) out.add(String(i));
  return out;
}

/** Entries every word of the query fits, in the order given. An empty query fits all. */
export function searchSeries<T extends Searchable>(items: T[], query: string): T[] {
  const words = latinDigits(query).toLowerCase().split(/[\s,:]+/).map((w) => w.replace(/^#/, "")).filter((w) => /[\p{L}\p{N}]/u.test(w));
  if (!words.length) return items;
  return items.filter((h) => {
    const inside = h.contents ?? [];
    const bn = foldBn([h.title, h.authors, ...inside.map((c) => c.title)].filter(Boolean).join(" "));
    const latin = latinWords([h.title, h.title_rom, h.slug, ...inside.map((c) => c.key)].filter(Boolean).join(" "));
    const numbers = numbersOf(h);
    return words.every((w) => {
      if (/^\d+(\/\d+)?$/.test(w)) return numbers.has(w);
      if (!/^[a-z'’-]+$/.test(w)) return bn.includes(foldBn(w));
      const plain = w.replace(/[^a-z]/g, "");
      const b = bones(plain);
      return latin.some((x) => x.startsWith(plain) || (b.length >= 2 && bones(x).startsWith(b) && x[0] === plain[0]));
    });
  });
}
