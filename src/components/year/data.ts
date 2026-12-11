// Year in Books (D-028): the demo reader's yearly recap. Demo numbers until reading data is
// stored; deterministic so the server render, the browser and the share image all agree.
// Used by the story page (/year/[year]) and the image route (/year/[year]/card).

import { type Book, getBook } from "@/lib/mock-data";
import { baseHearts } from "@/lib/mock/hearts";

export type YearReview = {
  year: number;
  booksRead: number;
  pages: number;
  /** Finished books shown on the cards (a sample of booksRead, newest last). */
  shelf: Book[];
  topGenre: { en: string; bn: string; count: number; share: number };
  longest: Book;
  favouriteAuthor: { en: string; bn: string; books: number };
  highlight: { id: string; text: string; book: Book; hearts: number };
  /** Books finished per month, Jan..Dec. */
  monthly: number[];
  busiestMonth: number; // 0-based
  readerType: { en: string; bn: string; why: [string, string] };
  /** Share of reading sessions after 9 pm. */
  nightShare: number;
};

/** Years with a recap (the demo has one). */
export const YEARS = [2026];

/**
 * The recap year for a Bangladesh date "YYYY-MM-DD": December → this year, January → last year;
 * any other month → null (the Home card is hidden).
 */
export function recapYear(today: string | null): number | null {
  if (!today) return null;
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  if (m === 12) return y;
  if (m === 1) return y - 1;
  return null;
}

const SHELF = ["himu", "misir-ali", "feluda", "pather-panchali", "lalsalu", "srikanta", "gitanjali", "1984", "alchemist", "dipu"];
const MONTHLY = [1, 2, 3, 1, 2, 0, 1, 2, 4, 2, 2, 3];

export function yearReview(year: number): YearReview {
  const shelf = SHELF.map((k) => getBook(k)).filter((b): b is Book => !!b);
  const longest = shelf.reduce((a, b) => (b.pages > a.pages ? b : a), shelf[0]);
  const booksRead = MONTHLY.reduce((s, n) => s + n, 0);
  const busiestMonth = MONTHLY.indexOf(Math.max(...MONTHLY));
  const himu = getBook("himu")!;
  const nightShare = 0.62;
  return {
    year,
    booksRead,
    pages: 6840,
    shelf,
    topGenre: { en: "Novel", bn: "উপন্যাস", count: 11, share: 11 / booksRead },
    longest,
    favouriteAuthor: { en: "Humayun Ahmed", bn: "হুমায়ূন আহমেদ", books: 5 },
    highlight: {
      id: "my-1",
      text: "হিমুর হলুদ পাঞ্জাবি — পকেট নেই, কারণ পকেটে কিছু রাখার দরকার নেই।",
      book: himu,
      hearts: baseHearts("highlight", "my-1"),
    },
    monthly: MONTHLY,
    busiestMonth,
    readerType: {
      en: "Night-owl novelist",
      bn: "রাত-জাগা উপন্যাসপ্রেমী",
      why: ["Most of your pages turned after 9 pm, and novels won the year.", "বেশির ভাগ পাতা উল্টেছেন রাত ৯টার পর, আর বছরজুড়ে উপন্যাসই জিতেছে।"],
    },
    nightShare,
  };
}

export const MONTHS_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
