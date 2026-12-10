// Letterboxd-style social data (D-018): the only things readers publish are
// LOGS (read a book, optional rating) and REVIEWS (a log with text).
// No likes anywhere. Friends' activity is built from these.

import { W } from "@/lib/mock/catalog-map";

export type Log = {
  id: string;
  handle: string; // who (people.ts handle)
  bookId: string;
  rating?: number; // 0.5–5 in 0.5 steps
  review?: string; // present = it's a review
  spoiler?: boolean;
  reread?: boolean;
  date: string; // finished on, ISO date
  ago: string; // display, mock
};

export const friendLogs: Log[] = [
  { id: "l1", handle: "nusrat.reads", bookId: W["pather-panchali"], rating: 5, review: "দুর্গার জন্য এখনো মন খারাপ।", date: "2026-11-29", ago: "2h" },
  { id: "l2", handle: "tanvir", bookId: W.feluda, rating: 4.5, date: "2026-11-29", ago: "5h" },
  { id: "l3", handle: "ayesha_k", bookId: W["misir-ali"], rating: 4, review: "শেষটা আসলে কে ছিল, সেটা নিয়ে ভাবছি…", spoiler: true, date: "2026-11-28", ago: "1d" },
  { id: "l4", handle: "rafi.bd", bookId: W["1984"], rating: 5, review: "Still the scariest book about the present.", date: "2026-11-28", ago: "1d" },
  { id: "l5", handle: "nusrat.reads", bookId: W.gitanjali, rating: 4, reread: true, date: "2026-11-27", ago: "2d" },
  { id: "l6", handle: "tanvir", bookId: W.dipu, rating: 4, review: "Read it again for my nephew. Still works.", reread: true, date: "2026-11-26", ago: "3d" },
  { id: "l7", handle: "ayesha_k", bookId: W.himu, rating: 3.5, date: "2026-11-25", ago: "4d" },
];

/** Reading-list adds by friends (not logs, but shown in Activity). */
export const friendListAdds: { handle: string; bookId: string; ago: string }[] = [
  { handle: "rafi.bd", bookId: W.lalsalu, ago: "6h" },
  { handle: "nusrat.reads", bookId: W["hajar-bochor"], ago: "1d" },
];

/** Popular reviews per book (public, from anyone). */
export const popularReviews: Log[] = [
  ...friendLogs.filter((l) => l.review),
  { id: "r1", handle: "nusrat.reads", bookId: W.feluda, rating: 5, review: "ফেলুদা কখনো পুরনো হয় না।", date: "2026-10-02", ago: "2mo" },
  { id: "r2", handle: "rafi.bd", bookId: W.himu, rating: 4, review: "Himu is a mood, not a character.", date: "2026-09-12", ago: "3mo" },
];

export const reviewsFor = (bookId: string) => popularReviews.filter((r) => r.bookId === bookId);
