// Demo highlights by other readers (D-027): short passages with a page, a note and a spoiler
// switch. Mine live in the highlights store. Shape follows library.highlight in
// db/schema/app-v0-draft.sql. Every passage is short (limits in src/lib/limits.ts).

import { W } from "@/lib/mock/catalog-map";

export type Highlight = {
  id: string;
  /** "me" for mine. */
  handle: string;
  bookId: string;
  page?: number;
  text: string;
  note?: string;
  spoiler: boolean;
  source: "typed" | "scan";
  /** ms epoch. */
  created: number;
};

const H = 3_600_000;
const at = (hoursAgo: number) => Date.now() - hoursAgo * H;

export const friendHighlights: Highlight[] = [
  { id: "fh1", handle: "nusrat.reads", bookId: W["pather-panchali"], page: 112, text: "পৃথিবীর পথে পথে কত না অজানা আনন্দ ছড়ানো রয়েছে।", note: "অপুর চোখে দুনিয়া।", spoiler: false, source: "scan", created: at(5) },
  { id: "fh2", handle: "rafi.bd", bookId: W.himu, page: 34, text: "হিমুরা কখনো কারো জন্য অপেক্ষা করে না।", spoiler: false, source: "typed", created: at(20) },
  { id: "fh3", handle: "anika.r", bookId: W["1984"], page: 37, text: "Who controls the past controls the future: who controls the present controls the past.", spoiler: false, source: "typed", created: at(30) },
  { id: "fh4", handle: "sadia.islam", bookId: W.lalsalu, page: 88, text: "শস্যের চেয়ে টুপি বেশি, ধর্মের আগাছা বেশি।", note: "এক লাইনে পুরো উপন্যাস।", spoiler: false, source: "typed", created: at(50) },
  { id: "fh5", handle: "imran.h", bookId: W.feluda, page: 120, text: "মুকুলের বলা সোনার কেল্লা আসলে কোথায়, তা শেষে বোঝা যায়।", spoiler: true, source: "typed", created: at(70) },
  { id: "fh6", handle: "nusrat.reads", bookId: W.alchemist, page: 22, text: "When you want something, all the universe conspires in helping you to achieve it.", spoiler: false, source: "typed", created: at(96) },
];

export const highlightsByOthers = (bookId: string) => friendHighlights.filter((h) => h.bookId === bookId);
