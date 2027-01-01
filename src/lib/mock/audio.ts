// Demo audiobooks (D-115). A recording hosted by us is its own title, linked to the original catalog
// work like an adaptation, with its own ratings and reviews. One work can have several
// recordings (public-domain classics read by different narrators). The shape is a sketch:
// audiobooks have no table yet. No real audio: durations drive a fake clock.

import { W } from "@/lib/mock/catalog-map";

export type Narrator = { id: string; name: string; bio: string; bioBn?: string; titles: number };
export const narrators: Narrator[] = [
  { id: "n1", name: "শিমুল মুস্তাফা", bio: "Voice actor · recitation", bioBn: "কণ্ঠশিল্পী · আবৃত্তি", titles: 42 },
  { id: "n2", name: "Tahsin Ahmed", bio: "Radio host · thrillers", bioBn: "রেডিও উপস্থাপক · থ্রিলার", titles: 18 },
  { id: "n3", name: "জয়া রহমান", bio: "Stage actor · classics", bioBn: "মঞ্চ অভিনেত্রী · ক্লাসিক", titles: 27 },
  { id: "n4", name: "মীর সাব্বির", bio: "Actor · radio plays", bioBn: "অভিনেতা · বেতার নাটক", titles: 11 },
];

export type Chapter = { title: string; secs: number };
export type AudioRelation = "full" | "abridged" | "dramatised";
export type Audiobook = {
  /** Audiobook id (its own title, like a work id). Also its URL: /audio/<id>. */
  id: string;
  /** The catalog work it is a recording of. */
  bookId: string;
  relation: AudioRelation;
  lang: "bn" | "en";
  narrator: string;
  /** Audio publisher / label, as released. */
  label: string;
  year: number;
  rights: "public_domain" | "licensed" | "own";
  listeners: number;
  /** Demo baseline of other readers' ratings (mine is added on top). */
  ratingAvg: number;
  ratingCount: number;
  chapters: Chapter[];
};

const ch = (titles: string[], mins: number[]): Chapter[] => titles.map((t, i) => ({ title: t, secs: mins[i] * 60 }));

export const audiobooks: Audiobook[] = [
  { id: "himu-shimul", bookId: W.himu, relation: "full", lang: "bn", narrator: "n1", label: "Boi-O Audio", year: 2025, rights: "licensed", listeners: 18200, ratingAvg: 4.4, ratingCount: 612, chapters: ch(["অধ্যায় ১", "অধ্যায় ২", "অধ্যায় ৩", "অধ্যায় ৪"], [22, 18, 25, 20]) },
  { id: "sonar-kella-tahsin", bookId: W.feluda, relation: "full", lang: "bn", narrator: "n2", label: "Golpo Audio", year: 2024, rights: "licensed", listeners: 15400, ratingAvg: 4.6, ratingCount: 540, chapters: ch(["যাত্রা শুরু", "যোধপুর", "জয়সলমীর", "সোনার কেল্লা"], [28, 31, 26, 34]) },
  { id: "sonar-kella-radio", bookId: W.feluda, relation: "dramatised", lang: "bn", narrator: "n4", label: "Radio Shuno", year: 2019, rights: "licensed", listeners: 6100, ratingAvg: 4.2, ratingCount: 188, chapters: ch(["পর্ব ১", "পর্ব ২", "পর্ব ৩"], [24, 26, 25]) },
  { id: "pather-panchali-joya", bookId: W["pather-panchali"], relation: "full", lang: "bn", narrator: "n3", label: "Boi-O Audio", year: 2025, rights: "public_domain", listeners: 9800, ratingAvg: 4.7, ratingCount: 301, chapters: ch(["বল্লালী বালাই", "আম-আঁটির ভেঁপু", "অক্রূর সংবাদ"], [64, 72, 58]) },
  { id: "pather-panchali-shimul", bookId: W["pather-panchali"], relation: "abridged", lang: "bn", narrator: "n1", label: "Kotha Audio", year: 2022, rights: "public_domain", listeners: 4300, ratingAvg: 4.1, ratingCount: 97, chapters: ch(["প্রথম ভাগ", "দ্বিতীয় ভাগ"], [48, 51]) },
  { id: "debi-tahsin", bookId: W["misir-ali"], relation: "full", lang: "bn", narrator: "n2", label: "Golpo Audio", year: 2024, rights: "licensed", listeners: 12100, ratingAvg: 4.5, ratingCount: 420, chapters: ch(["এক", "দুই", "তিন"], [30, 27, 33]) },
  { id: "gitanjali-shimul", bookId: W.gitanjali, relation: "full", lang: "bn", narrator: "n1", label: "Boi-O Audio", year: 2023, rights: "public_domain", listeners: 7600, ratingAvg: 4.8, ratingCount: 266, chapters: ch(["প্রথম পর্ব", "দ্বিতীয় পর্ব"], [40, 38]) },
  { id: "gitanjali-joya", bookId: W.gitanjali, relation: "full", lang: "bn", narrator: "n3", label: "Kotha Audio", year: 2021, rights: "public_domain", listeners: 3900, ratingAvg: 4.6, ratingCount: 120, chapters: ch(["প্রথম পর্ব", "দ্বিতীয় পর্ব", "তৃতীয় পর্ব"], [27, 29, 25]) },
  { id: "srikanta-joya", bookId: W.srikanta, relation: "full", lang: "bn", narrator: "n3", label: "Boi-O Audio", year: 2024, rights: "public_domain", listeners: 5200, ratingAvg: 4.5, ratingCount: 143, chapters: ch(["প্রথম পর্ব", "দ্বিতীয় পর্ব", "তৃতীয় পর্ব", "চতুর্থ পর্ব"], [55, 61, 58, 64]) },
  { id: "the-alchemist-tahsin", bookId: W.alchemist, relation: "full", lang: "en", narrator: "n2", label: "Golpo Audio", year: 2023, rights: "licensed", listeners: 11300, ratingAvg: 4.3, ratingCount: 389, chapters: ch(["Part One", "Part Two", "Epilogue"], [70, 95, 12]) },
];

export const relationLabel: Record<AudioRelation, [string, string]> = {
  full: ["Unabridged", "পূর্ণাঙ্গ"],
  abridged: ["Abridged", "সংক্ষিপ্ত"],
  dramatised: ["Audio drama", "শ্রুতিনাটক"],
};

const byOldKey = new Map<string, string>();
for (const a of audiobooks) if (!byOldKey.has(a.bookId)) byOldKey.set(a.bookId, a.id);

/** An audiobook by its id; also accepts a work id (the work's first recording, for old links). */
export const getAudiobook = (id: string) => audiobooks.find((a) => a.id === id) ?? audiobooks.find((a) => a.id === byOldKey.get(id));
/** Every recording of a work. */
export const audiobooksFor = (workId: string) => audiobooks.filter((a) => a.bookId === workId);
export const getNarrator = (id: string) => narrators.find((n) => n.id === id);
export const totalSecs = (a: Audiobook) => a.chapters.reduce((n, c) => n + c.secs, 0);
/** Old store keys were work ids: map them to the audiobook id. */
export const toAudioId = (key: string) => getAudiobook(key)?.id ?? key;

/** Start offset (secs) of each chapter. */
export const chapterStarts = (a: Audiobook) => {
  let t = 0;
  return a.chapters.map((c) => {
    const s = t;
    t += c.secs;
    return s;
  });
};

const bnDigits = (x: string) => x.replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]);

export function fmtTime(s: number, lang: "en" | "bn" = "en") {
  s = Math.max(0, Math.floor(s));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  const out = h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
  return lang === "bn" ? bnDigits(out) : out;
}

export function fmtDuration(s: number, lang: "en" | "bn" = "en") {
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  if (lang === "bn") return bnDigits(h ? `${h} ঘণ্টা ${m} মিনিট` : `${m} মিনিট`);
  return h ? `${h}h ${m}m` : `${m}m`;
}

/** Demo listener reviews per audiobook (Letterboxd-style: rating + optional text). */
export type AudioReview = { id: string; audioId: string; handle: string; rating: number; text?: string; date: string };
export const audioReviews: AudioReview[] = [
  { id: "ar1", audioId: "himu-shimul", handle: "nusrat.reads", rating: 4.5, text: "শিমুলের গলায় হিমু একদম জীবন্ত।", date: "2026-11-20" },
  { id: "ar2", audioId: "sonar-kella-radio", handle: "rafi.bd", rating: 4, text: "Sound effects make the desert chase.", date: "2026-10-02" },
  { id: "ar3", audioId: "pather-panchali-joya", handle: "sadia.islam", rating: 5, text: "দুর্গার অংশে চোখে জল এসে গেল।", date: "2026-11-28" },
  { id: "ar4", audioId: "gitanjali-joya", handle: "nusrat.reads", rating: 4.5, date: "2026-09-14" },
];
