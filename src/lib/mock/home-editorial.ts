// Home editorial seed (D-027, docs/10 §5): the Line of the day pool and the one Season slot.
// Lines are from public-domain classics (Tagore's গীতাঞ্জলি). Seasons have date windows.

import { dayKey } from "@/lib/dates";
import { W } from "@/lib/mock/catalog-map";

export type Line = { text: string; bookId: string; page?: number };

export const linesOfDay: Line[] = [
  { text: "আমার মাথা নত করে দাও হে তোমার চরণধুলার তলে।", bookId: W.gitanjali },
  { text: "জগতে আনন্দযজ্ঞে আমার নিমন্ত্রণ।", bookId: W.gitanjali },
  { text: "আলো আমার, আলো ওগো, আলো ভুবন-ভরা।", bookId: W.gitanjali },
  { text: "আজি ঝড়ের রাতে তোমার অভিসার, পরানসখা বন্ধু হে আমার।", bookId: W.gitanjali },
  { text: "যেথায় থাকে সবার অধম দীনের হতে দীন, সেইখানে যে চরণ তোমার রাজে।", bookId: W.gitanjali },
];

const dayIndex = (d = new Date()) => Math.floor((d.getTime() - d.getTimezoneOffset() * 60_000) / 86_400_000);
/** The same line all day, a new one tomorrow. */
export const lineOfDay = (d = new Date()) => linesOfDay[dayIndex(d) % linesOfDay.length];

export type Season = {
  id: string;
  en: string;
  bn: string;
  blurb: [string, string];
  /** "MM-DD" (every year) or "YYYY-MM-DD" (one year, e.g. Eid). `from` > `to` wraps the new year. */
  from: string;
  to: string;
  bookIds: string[];
  href: string;
  tint: string;
};

export const seasons: Season[] = [
  { id: "boimela", en: "Boi Mela month", bn: "বইমেলার মাস", blurb: ["New titles, stall map and launches.", "নতুন বই, স্টল ম্যাপ আর প্রকাশনা উৎসব।"], from: "02-01", to: "02-28", bookIds: [W.himu, W["misir-ali"], W.dipu], href: "/boimela", tint: "#b4235a" },
  { id: "eid-fitr-2027", en: "Eid reading list", bn: "ঈদের পড়া", blurb: ["Long holidays, long novels.", "লম্বা ছুটি, লম্বা উপন্যাস।"], from: "2027-03-01", to: "2027-03-14", bookIds: [W.srikanta, W["padma-nadir-majhi"], W["hajar-bochor"]], href: "/browse", tint: "#0f766e" },
  { id: "boishakh", en: "Pohela Boishakh", bn: "পহেলা বৈশাখ", blurb: ["Village life and new beginnings.", "গ্রামের জীবন আর নতুন শুরু।"], from: "04-07", to: "04-20", bookIds: [W["pather-panchali"], W["padma-nadir-majhi"], W.lalsalu], href: "/browse", tint: "#9a6500" },
  { id: "eid-adha-2027", en: "Eid reading list", bn: "ঈদের পড়া", blurb: ["Stories for the trip home.", "বাড়ি ফেরার পথের গল্প।"], from: "2027-05-10", to: "2027-05-22", bookIds: [W.feluda, W.himu, W.dipu], href: "/browse", tint: "#0f766e" },
  { id: "victory", en: "Victory Day reads", bn: "বিজয় দিবসের পড়া", blurb: ["1971 in diaries, novels and memory.", "দিনলিপি, উপন্যাস আর স্মৃতিতে একাত্তর।"], from: "12-10", to: "12-20", bookIds: [W["ekattorer-dingulo"], W["hajar-bochor"], W.lalsalu], href: "/browse", tint: "#2e3192" },
  { id: "winter", en: "Winter reads", bn: "শীতের পড়া", blurb: ["Blanket, tea and a thick book.", "কম্বল, চা আর মোটা একটা বই।"], from: "12-21", to: "01-31", bookIds: [W.srikanta, W["pather-panchali"], W["misir-ali"]], href: "/browse", tint: "#2c5866" },
];

/** The first season whose window contains today (or none). */
export function seasonNow(d: number = Date.now()): Season | undefined {
  const iso = dayKey(d);
  const md = iso.slice(5);
  return seasons.find((s) => {
    if (s.from.length === 10) return s.from <= iso && iso <= s.to;
    return s.from <= s.to ? s.from <= md && md <= s.to : md >= s.from || md <= s.to;
  });
}
