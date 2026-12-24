// Letterboxd-style social data (D-018): the only things readers publish are
// LOGS (read a book, optional rating) and REVIEWS (a log with text).
// Reviews can be hearted (see mock/hearts.ts). Friends' activity is built from these.

import { W } from "@/lib/mock/catalog-map";

export type Log = {
  id: string;
  handle: string; // who (people.ts handle)
  bookId: string;
  rating?: number; // 0.5–5 in 0.5 steps
  review?: string; // present = it's a review
  spoiler?: boolean;
  /** YouTube video id on the review (D-079). */
  videoId?: string;
  reread?: boolean;
  /** Absent = finished. A review can be written while reading, or on a book left unfinished (D-092). */
  state?: "reading" | "stopped";
  stoppedPage?: number;
  /** A review from before "one review per book" (D-092), kept with its hearts and comments. */
  earlier?: boolean;
  /** Edition read (optional, D-034). Ratings and reviews stay with the book. */
  editionId?: string;
  /** How well the edition is made, 1–5, optional (D-034); publishers see only totals of 5+ ratings, no names. */
  editionRating?: number;
  date: string; // finished on, ISO date; "" = not known
  ago: string; // display, mock
  /** From the database (signed-in data): hearts and live comments, and whether the reviewer turned comments off. */
  hearts?: number;
  comments?: number;
  commentsOff?: boolean;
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
  ...bookCrowd(),
];

/** More reviews for two demo books, so "Show more" on the book page has something to load. */
function bookCrowd(): Log[] {
  const who = ["tanvir", "ayesha_k", "rafi.bd", "nusrat.reads", "imran.h"];
  const texts: Record<string, string[]> = {
    himu: [
      "হলুদ পাঞ্জাবি পরে হাঁটতে ইচ্ছে করছে।",
      "প্রথম হিমু, তাই প্রিয়।",
      "রুপার জন্য মন খারাপ।",
      "A strange, warm little book.",
      "মাঝখানে একটু ধীর, শেষটা দারুণ।",
      "হুমায়ূন আহমেদের সেরা চরিত্র।",
      "Read it in one sitting on a rainy night.",
      "বাদলের অংশটা বেশি ভালো লেগেছে।",
      "আবার পড়লাম, আবার হাসলাম।",
      "Not for everyone, but it was for me.",
      "ঢাকার রাতের রাস্তা চোখে ভাসে।",
      "মজিদের সঙ্গে হিমুর বন্ধুত্ব সুন্দর।",
      "Short, odd and very Dhaka.",
      "এক বসায় শেষ।",
    ],
    "pather-panchali": [
      "অপু-দুর্গার শৈশব নিজের শৈশব মনে করিয়ে দিল।",
      "কাশবনের দৃশ্যটা ভুলব না।",
      "Slow, beautiful, devastating.",
      "ইন্দির ঠাকরুনের জন্য কষ্ট হয়।",
      "গ্রামবাংলার সবচেয়ে সৎ ছবি।",
      "Better than the film, and the film is great.",
      "প্রতিটা অধ্যায় একটা ছবি।",
      "দুর্গার মৃত্যু পড়ে বই বন্ধ করে বসে ছিলাম।",
      "Took me a while to get into it. Worth it.",
      "সর্বজয়ার সংগ্রাম নিয়ে আরও ভাবছি।",
      "আবার পড়ব, বড় হয়ে আবার।",
      "The prose is like slow water.",
    ],
  };
  return Object.entries(texts).flatMap(([book, list]) =>
    list.map((review, i) => ({
      id: `c-${book}-${i + 1}`,
      handle: who[i % who.length],
      bookId: W[book as keyof typeof W],
      rating: [5, 4, 4.5, 3.5, 5, 4, 3][i % 7],
      review,
      date: `2026-${String(11 - Math.floor(i / 3)).padStart(2, "0")}-${String(28 - ((i * 5) % 25)).padStart(2, "0")}`,
      ago: `${i + 1}w`,
    })),
  );
}

export const reviewsFor = (bookId: string) => popularReviews.filter((r) => r.bookId === bookId);
