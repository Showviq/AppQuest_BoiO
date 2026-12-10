// Demo data for search, browse and mood discovery.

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

export type MoodIcon = "droplets" | "coffee" | "zap" | "telescope" | "moon" | "flame" | "handshake";

export type MoodCard = { id: string; label: string; bn: string; icon: MoodIcon; bg: string; fg: string; blurb: string };

export const moodCards: MoodCard[] = [
  { id: "Books that make you cry", label: "Books that make you cry", bn: "কাঁদানো বই", icon: "droplets", bg: "#2c5866", fg: "#e9f0ea", blurb: "Keep tissues close" },
  { id: "Comfort reads", label: "Comfort reads", bn: "আরামের বই", icon: "coffee", bg: "#e2b33c", fg: "#2a1f0a", blurb: "Warm, familiar, easy" },
  { id: "Short reads", label: "Short reads", bn: "এক বসায়", icon: "zap", bg: "#c4672f", fg: "#fff3dc", blurb: "Finish in a sitting" },
  { id: "Perspective", label: "Change your perspective", bn: "চোখ খোলা", icon: "telescope", bg: "#56713f", fg: "#f4ecd2", blurb: "Stay with you for days" },
  { id: "Philosophical", label: "Philosophical", bn: "ভাবনার বই", icon: "moon", bg: "#3b2a4a", fg: "#efe3c8", blurb: "Slow and deep" },
  { id: "Emotionally intense", label: "Emotionally intense", bn: "তীব্র", icon: "flame", bg: "#8c2b25", fg: "#f6e6cf", blurb: "Hits hard" },
  { id: "Friendship", label: "Friendship", bn: "বন্ধুত্ব", icon: "handshake", bg: "#3e6fa3", fg: "#f2f2ea", blurb: "Found family" },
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
