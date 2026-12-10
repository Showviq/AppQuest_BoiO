// Demo data for search and browse.

import { matchScore } from "@/lib/search";
import { W } from "@/lib/mock/catalog-map";

export type GenreNode = { id: string; label: string; subs: { id: string; label: string }[] };

/** Two-level genre tree. Sub ids match Book.genres values. */
export const genreTree: GenreNode[] = [
  {
    id: "fiction",
    label: "Fiction",
    subs: [
      { id: "Fiction", label: "Literary" },
      { id: "Classic", label: "Classics" },
      { id: "Young adult", label: "Young adult" },
      { id: "Dystopia", label: "Dystopia" },
    ],
  },
  {
    id: "mystery",
    label: "Mystery & Adventure",
    subs: [
      { id: "Mystery", label: "Detective" },
      { id: "Psychological", label: "Psychological" },
      { id: "Adventure", label: "Adventure" },
    ],
  },
  { id: "poetry", label: "Poetry", subs: [{ id: "Poetry", label: "Poetry" }] },
  {
    id: "nonfiction",
    label: "Non-fiction",
    subs: [
      { id: "Memoir", label: "Memoir" },
      { id: "History", label: "History" },
      { id: "Philosophy", label: "Philosophy" },
    ],
  },
];

/* ── Characters (search jumps to their book) ─────────────────────────── */

export type Character = { id: string; label: string; alt: string; bookId: string; aliases: string[] };

export const characters: Character[] = [
  { id: "himu", label: "হিমু", alt: "Himu", bookId: W.himu, aliases: ["himu", "himuu", "হিমু"] },
  { id: "misir-ali", label: "মিসির আলি", alt: "Misir Ali", bookId: W["misir-ali"], aliases: ["misir ali", "misir", "মিসির আলি"] },
  { id: "feluda", label: "ফেলুদা", alt: "Feluda", bookId: W.feluda, aliases: ["feluda", "felu", "ফেলুদা", "prodosh mitter"] },
  { id: "apu", label: "অপু", alt: "Apu", bookId: W["pather-panchali"], aliases: ["apu", "opu", "অপু"] },
  { id: "big-brother", label: "Big Brother", alt: "বিগ ব্রাদার", bookId: W["1984"], aliases: ["big brother", "winston"] },
  { id: "santiago", label: "Santiago", alt: "সান্তিয়াগো", bookId: W.alchemist, aliases: ["santiago"] },
];

/** Characters whose name (any script / spelling) matches the query. */
export const matchCharacters = (q: string) =>
  characters.filter((c) => matchScore([c.label, c.alt, ...c.aliases], q) > 0);

export const trendingSearches = ["হিমু", "Feluda", "Nazrul", "মুক্তিযুদ্ধ", "প্রথমা", "Misir Ali", "Orwell"];
