// Demo highlights by other readers (D-027): short passages with a page, a note and a spoiler
// switch, shown to signed-out visitors (signed in, readers' highlights come from library.highlight,
// db/migrations/0006_highlights.sql). Every passage is short (limits in src/lib/limits.ts).
//
// Visibility (library.highlight.visibility): "public" (default) shows on the reader's profile,
// the book page, Browse and Activity, still subject to account privacy and blocks; "private"
// is seen by the owner only. The book's highlight count counts public ones only.

import { W } from "@/lib/mock/catalog-map";
import { getPerson } from "@/lib/mock/people";

export type HighlightVisibility = "public" | "private";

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
  visibility: HighlightVisibility;
  /** ms epoch. */
  created: number;
};

const H = 3_600_000;
const at = (hoursAgo: number) => Date.now() - hoursAgo * H;

export const friendHighlights: Highlight[] = [
  { id: "fh1", handle: "nusrat.reads", bookId: W["pather-panchali"], page: 112, text: "পৃথিবীর পথে পথে কত না অজানা আনন্দ ছড়ানো রয়েছে।", note: "অপুর চোখে দুনিয়া।", spoiler: false, source: "scan", visibility: "public", created: at(5) },
  { id: "fh2", handle: "rafi.bd", bookId: W.himu, page: 34, text: "হিমুরা কখনো কারো জন্য অপেক্ষা করে না।", spoiler: false, source: "typed", visibility: "public", created: at(20) },
  { id: "fh3", handle: "anika.r", bookId: W["1984"], page: 37, text: "Who controls the past controls the future: who controls the present controls the past.", spoiler: false, source: "typed", visibility: "public", created: at(30) },
  { id: "fh4", handle: "sadia.islam", bookId: W.lalsalu, page: 88, text: "শস্যের চেয়ে টুপি বেশি, ধর্মের আগাছা বেশি।", note: "এক লাইনে পুরো উপন্যাস।", spoiler: false, source: "typed", visibility: "public", created: at(50) },
  { id: "fh5", handle: "imran.h", bookId: W.feluda, page: 120, text: "মুকুলের বলা সোনার কেল্লা আসলে কোথায়, তা শেষে বোঝা যায়।", spoiler: true, source: "typed", visibility: "public", created: at(70) },
  { id: "fh6", handle: "nusrat.reads", bookId: W.alchemist, page: 22, text: "When you want something, all the universe conspires in helping you to achieve it.", spoiler: false, source: "typed", visibility: "public", created: at(96) },
  { id: "fh7", handle: "ayesha_k", bookId: W.himu, page: 61, text: "জোছনা দেখার জন্য রাত জাগতে হয়, হিমুরা জাগে।", note: "এই বইয়ের সবচেয়ে প্রিয় লাইন।", spoiler: false, source: "typed", visibility: "public", created: at(9) },
  { id: "fh8", handle: "tanvir", bookId: W["padma-nadir-majhi"], page: 14, text: "ঈশ্বর থাকেন ওই গ্রামে, ভদ্রপল্লিতে। এখানে তাঁহাকে খুঁজিয়া পাওয়া যাইবে না।", spoiler: false, source: "scan", visibility: "public", created: at(28) },
  { id: "fh9", handle: "rafi.bd", bookId: W["pather-panchali"], page: 203, text: "দুর্গা আর অপু রেললাইন দেখিতে ছুটিল।", spoiler: false, source: "typed", visibility: "public", created: at(44) },
  { id: "fh10", handle: "ayesha_k", bookId: W["1984"], page: 4, text: "It was a bright cold day in April, and the clocks were striking thirteen.", spoiler: false, source: "typed", visibility: "public", created: at(120) },
  { id: "fh11", handle: "nusrat.reads", bookId: W.srikanta, page: 57, text: "বড় প্রেম শুধু কাছেই টানে না, ইহা দূরেও ঠেলিয়া ফেলে।", spoiler: false, source: "typed", visibility: "public", created: at(150) },
  { id: "fh12", handle: "tanvir", bookId: W.himu, page: 12, text: "হলুদ পাঞ্জাবি পরে খালি পায়ে হাঁটা — এটাই হিমু।", spoiler: false, source: "typed", visibility: "private", created: at(16) },
];

/**
 * Can the viewer (me) see this highlight? Mine: always. Others': public only, and a private
 * account's only when I follow them (approved). Blocks will be checked by the server
 * (social.can_view); the demo has no blocks.
 */
export function canSeeHighlight(h: Highlight, followState: (handle: string) => string) {
  if (h.handle === "me") return true;
  if (h.visibility !== "public") return false;
  const p = getPerson(h.handle);
  return !p?.private || followState(h.handle) === "following";
}

export const highlightsByOthers = (bookId: string) => friendHighlights.filter((h) => h.bookId === bookId);
