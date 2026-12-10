// Demo audiobook catalogue. No real audio — durations drive a fake playback clock.

import { W } from "@/lib/mock/catalog-map";

export type Narrator = { id: string; name: string; bio: string; bioBn?: string; titles: number };
export const narrators: Narrator[] = [
  { id: "n1", name: "শিমুল মুস্তাফা", bio: "Voice actor · recitation", bioBn: "কণ্ঠশিল্পী · আবৃত্তি", titles: 42 },
  { id: "n2", name: "Tahsin Ahmed", bio: "Radio host · thrillers", bioBn: "রেডিও উপস্থাপক · থ্রিলার", titles: 18 },
  { id: "n3", name: "জয়া রহমান", bio: "Stage actor · classics", bioBn: "মঞ্চ অভিনেত্রী · ক্লাসিক", titles: 27 },
];

export type Chapter = { title: string; secs: number };
export type Audiobook = { bookId: string; narrator: string; chapters: Chapter[]; listeners: number };

const ch = (titles: string[], mins: number[]): Chapter[] => titles.map((t, i) => ({ title: t, secs: mins[i] * 60 }));

export const audiobooks: Audiobook[] = [
  { bookId: W.himu, narrator: "n1", listeners: 18200, chapters: ch(["অধ্যায় ১", "অধ্যায় ২", "অধ্যায় ৩", "অধ্যায় ৪"], [22, 18, 25, 20]) },
  { bookId: W.feluda, narrator: "n2", listeners: 15400, chapters: ch(["যাত্রা শুরু", "যোধপুর", "জয়সলমীর", "সোনার কেল্লা"], [28, 31, 26, 34]) },
  { bookId: W["pather-panchali"], narrator: "n3", listeners: 9800, chapters: ch(["বল্লালী বালাই", "আম-আঁটির ভেঁপু", "অক্রূর সংবাদ"], [64, 72, 58]) },
  { bookId: W["misir-ali"], narrator: "n2", listeners: 12100, chapters: ch(["এক", "দুই", "তিন"], [30, 27, 33]) },
  { bookId: W.gitanjali, narrator: "n1", listeners: 7600, chapters: ch(["প্রথম পর্ব", "দ্বিতীয় পর্ব"], [40, 38]) },
  { bookId: W.alchemist, narrator: "n2", listeners: 11300, chapters: ch(["Part One", "Part Two", "Epilogue"], [70, 95, 12]) },
];

export const getAudiobook = (bookId: string) => audiobooks.find((a) => a.bookId === bookId);
export const getNarrator = (id: string) => narrators.find((n) => n.id === id);
export const totalSecs = (a: Audiobook) => a.chapters.reduce((n, c) => n + c.secs, 0);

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
