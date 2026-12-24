// Demo reader profiles (D-018). Handles match logs.ts, public-shelves.ts and
// the follow requests seeded in social-store.tsx.

import { W } from "@/lib/mock/catalog-map";

export type Person = {
  handle: string;
  name: string;
  bio: string;
  location: string;
  cover: string; // CSS background for the banner
  genres: string[];
  languages: string[];
  authors: string[];
  featured: string[]; // Favourite 10: up to 10 book ids, in order
  shelf: string[]; // public bookshelf book ids
  owned: string[]; // physical copies on their home shelf, newest first
  stats: { books: number; pages: number; streak: number; reviews: number };
  reviews: { bookId: string; rating: number; text: string; ago: string }[];
  lists: { title: string; bookIds: string[] }[];
  badges: string[];
  followers: string[];
  following: string[];
  /** Private account: others must request to follow (D-018). */
  private?: boolean;
  /** A scripted demo reader (D-036): labelled wherever they are introduced. */
  demo?: boolean;
};

const g = (a: string, b: string) => `linear-gradient(135deg, ${a}, ${b})`;

export const people: Person[] = [
  {
    handle: "me",
    name: "You",
    bio: "পড়ি, ভাবি, আবার পড়ি।",
    location: "Dhaka",
    cover: g("#1f3d2b", "#56713f"),
    genres: ["Classic", "Mystery", "Poetry"],
    languages: ["বাংলা", "English"],
    authors: ["সত্যজিৎ রায়", "হুমায়ূন আহমেদ"],
    featured: [W.feluda, W["pather-panchali"], W.himu, W.gitanjali, W["1984"], W["misir-ali"], W.lalsalu, W.dipu, W.agnibina, W.alchemist],
    shelf: [W.feluda, W.himu, W["pather-panchali"], W.gitanjali, W["1984"]],
    owned: [W.himu, W["pather-panchali"], W.feluda, W["1984"], W.srikanta, W.lalsalu],
    stats: { books: 24, pages: 5820, streak: 7, reviews: 6 },
    reviews: [{ bookId: W.feluda, rating: 4.5, text: "ফেলুদা কখনো পুরনো হয় না।", ago: "3d" }],
    lists: [{ title: "Rainy day reads", bookIds: [W.himu, W.gitanjali, W.dipu] }],
    badges: ["First review", "7-day streak", "Boi Mela 2026"],
    followers: ["nusrat.reads", "tanvir"],
    following: ["nusrat.reads", "ayesha_k", "rafi.bd"],
  },
  {
    handle: "nusrat.reads",
    name: "Nusrat Jahan",
    bio: "Classics & কবিতা. Slow reader, long reviews.",
    location: "Chattogram",
    cover: g("#8c2b25", "#c4672f"),
    genres: ["Classic", "Poetry", "Memoir"],
    languages: ["বাংলা", "English"],
    authors: ["বিভূতিভূষণ বন্দ্যোপাধ্যায়", "রবীন্দ্রনাথ ঠাকুর", "জাহানারা ইমাম"],
    featured: [W["pather-panchali"], W.gitanjali, W["ekattorer-dingulo"], W.srikanta, W.lalsalu, W["padma-nadir-majhi"], W["hajar-bochor"], W.agnibina, W.himu, W.feluda],
    shelf: [W["pather-panchali"], W.gitanjali, W["ekattorer-dingulo"], W.srikanta, W.lalsalu, W["padma-nadir-majhi"]],
    owned: [W["pather-panchali"], W.gitanjali, W.srikanta, W["ekattorer-dingulo"], W.lalsalu, W["padma-nadir-majhi"], W.agnibina, W["hajar-bochor"], W.himu],
    stats: { books: 142, pages: 31200, streak: 41, reviews: 58 },
    reviews: [
      { bookId: W["pather-panchali"], rating: 5, text: "দুর্গার জন্য এখনো মন খারাপ।", ago: "2h" },
      { bookId: W["ekattorer-dingulo"], rating: 5, text: "প্রতিটি পাতায় এক মায়ের সাহস।", ago: "2w" },
    ],
    lists: [
      { title: "Books that made me cry", bookIds: [W["pather-panchali"], W["ekattorer-dingulo"], W["padma-nadir-majhi"]] },
      { title: "Bangla classics starter", bookIds: [W.lalsalu, W.srikanta, W.gitanjali] },
    ],
    badges: ["100 books", "30-day streak", "Top reviewer", "Poetry lover", "Boi Mela 2026"],
    followers: ["me", "tanvir", "ayesha_k", "rafi.bd"],
    following: ["ayesha_k", "me"],
  },
  {
    handle: "tanvir",
    name: "Tanvir Ahmed",
    bio: "Thriller junkie. Feluda > Sherlock.",
    location: "Sylhet",
    cover: g("#2c5866", "#3e6fa3"),
    genres: ["Mystery", "Adventure", "Young adult"],
    languages: ["বাংলা"],
    authors: ["সত্যজিৎ রায়", "মুহম্মদ জাফর ইকবাল"],
    featured: [W.feluda, W["misir-ali"], W.dipu, W.himu, W["ekattorer-dingulo"], W["1984"], W["hajar-bochor"], W.lalsalu, W.alchemist, W.srikanta],
    shelf: [W.feluda, W["misir-ali"], W.dipu, W.himu],
    owned: [W.feluda, W["misir-ali"], W.dipu, W.himu, W["hajar-bochor"]],
    stats: { books: 63, pages: 9800, streak: 3, reviews: 12 },
    reviews: [{ bookId: W.feluda, rating: 4.5, text: "জাতিস্মর থিমটা দারুণ।", ago: "5h" }],
    lists: [{ title: "Rohossho for beginners", bookIds: [W.feluda, W["misir-ali"]] }],
    badges: ["Mystery solver", "Quiz champ"],
    followers: ["me", "nusrat.reads"],
    following: ["me", "nusrat.reads", "rafi.bd"],
  },
  {
    handle: "ayesha_k",
    name: "Ayesha Karim",
    bio: "Psych grad. Misir Ali is my therapist.",
    location: "Rajshahi",
    cover: g("#3b2a4a", "#6d6a3a"),
    genres: ["Psychological", "Mystery", "Fiction"],
    languages: ["বাংলা", "English"],
    authors: ["হুমায়ূন আহমেদ", "George Orwell"],
    featured: [W["misir-ali"], W["1984"], W.himu, W.alchemist, W["hajar-bochor"], W.feluda, W["pather-panchali"], W.gitanjali, W.dipu, W.srikanta],
    shelf: [W["misir-ali"], W["1984"], W.himu, W.alchemist, W["hajar-bochor"]],
    owned: [W["misir-ali"], W["1984"], W.himu, W.alchemist, W["hajar-bochor"], W.feluda, W["pather-panchali"]],
    stats: { books: 88, pages: 15400, streak: 12, reviews: 30 },
    reviews: [{ bookId: W["misir-ali"], rating: 4, text: "শেষটা আসলে কে ছিল, সেটা নিয়ে ভাবছি…", ago: "1d" }],
    lists: [{ title: "Mind games", bookIds: [W["misir-ali"], W["1984"]] }],
    badges: ["Night owl", "50 books"],
    followers: ["me", "nusrat.reads"],
    following: ["nusrat.reads"],
  },
  {
    handle: "rafi.bd",
    name: "Rafi Chowdhury",
    bio: "Reading 1 English book a month. Trying.",
    location: "Khulna",
    cover: g("#b08d3c", "#d9a441"),
    genres: ["Dystopia", "Philosophy"],
    languages: ["English", "বাংলা"],
    authors: ["George Orwell", "Paulo Coelho"],
    featured: [W["1984"], W.alchemist, W.agnibina, W.dipu, W.feluda, W["misir-ali"], W.srikanta, W["padma-nadir-majhi"], W.lalsalu, W["pather-panchali"]],
    shelf: [W["1984"], W.alchemist],
    owned: [W["1984"], W.alchemist],
    stats: { books: 9, pages: 2100, streak: 1, reviews: 2 },
    reviews: [{ bookId: W.alchemist, rating: 3.5, text: "Nice, but a bit too neat.", ago: "1mo" }],
    lists: [],
    badges: ["First review"],
    followers: ["me", "tanvir", "nusrat.reads"],
    following: ["tanvir"],
  },
  {
    handle: "sadia.islam",
    name: "Sadia Islam",
    bio: "Jibanananda at night, thrillers by day.",
    location: "Dhaka",
    cover: g("#2b2f78", "#3fbfad"),
    genres: ["Poetry", "Mystery", "Classic"],
    languages: ["বাংলা"],
    authors: ["জীবনানন্দ দাশ", "হুমায়ূন আহমেদ"],
    featured: [W.gitanjali, W.himu, W["misir-ali"], W["pather-panchali"], W.agnibina, W["padma-nadir-majhi"], W.lalsalu, W.srikanta, W.feluda, W["hajar-bochor"]],
    shelf: [W.gitanjali, W.himu, W["misir-ali"], W.agnibina],
    owned: [W.gitanjali, W.himu, W["misir-ali"], W.agnibina, W["padma-nadir-majhi"], W.lalsalu, W.srikanta],
    stats: { books: 610, pages: 98000, streak: 22, reviews: 41 },
    reviews: [{ bookId: W.himu, rating: 4, text: "হলুদ পাঞ্জাবি পরে হাঁটতে ইচ্ছে করে।", ago: "1w" }],
    lists: [],
    badges: ["500 books", "Poetry lover"],
    followers: ["nusrat.reads", "rafi.bd", "ayesha_k"],
    following: ["nusrat.reads"],
    private: true,
  },
  {
    handle: "imran.h",
    name: "Imran Hossain",
    bio: "History nerd. 1971 shelf keeper.",
    location: "Cumilla",
    cover: g("#0e9f6e", "#2b2f78"),
    genres: ["History", "Memoir", "Non-fiction"],
    languages: ["বাংলা", "English"],
    authors: ["জাহানারা ইমাম", "জহির রায়হান"],
    featured: [W["ekattorer-dingulo"], W["hajar-bochor"], W.lalsalu, W["padma-nadir-majhi"], W["1984"], W["pather-panchali"], W.srikanta, W.agnibina, W.gitanjali, W["misir-ali"]],
    shelf: [W["ekattorer-dingulo"], W["hajar-bochor"], W.lalsalu],
    owned: [W["ekattorer-dingulo"], W["hajar-bochor"], W.lalsalu, W["padma-nadir-majhi"], W["1984"], W.srikanta, W["pather-panchali"], W.agnibina],
    stats: { books: 288, pages: 51000, streak: 5, reviews: 64 },
    reviews: [{ bookId: W["ekattorer-dingulo"], rating: 5, text: "Every Bangladeshi should read this once.", ago: "3d" }],
    lists: [],
    badges: ["Top reviewer", "Historian"],
    followers: ["tanvir"],
    following: ["tanvir", "nusrat.reads"],
  },
  {
    handle: "anika.r",
    name: "Anika Rahman",
    bio: "Re-reading my childhood, one Feluda at a time.",
    location: "Barishal",
    cover: g("#5e2a84", "#e85d75"),
    genres: ["Young adult", "Mystery"],
    languages: ["বাংলা", "English"],
    authors: ["সত্যজিৎ রায়", "মুহম্মদ জাফর ইকবাল"],
    featured: [W.feluda, W.dipu, W.himu, W.alchemist, W["pather-panchali"], W["misir-ali"], W["1984"], W.gitanjali, W["hajar-bochor"], W.agnibina],
    shelf: [W.feluda, W.dipu, W.alchemist],
    owned: [W.feluda, W.dipu, W.alchemist, W.himu, W["misir-ali"], W.gitanjali],
    stats: { books: 402, pages: 60500, streak: 9, reviews: 18 },
    reviews: [{ bookId: W.dipu, rating: 4.5, text: "Still the best school story.", ago: "2w" }],
    lists: [],
    badges: ["Night owl"],
    followers: ["nusrat.reads"],
    following: ["nusrat.reads", "ayesha_k"],
    private: true,
  },
];

export const getPerson = (handle: string) => people.find((p) => p.handle === decodeURIComponent(handle));

export const blockedDemo = [
  { handle: "spam.books", name: "Cheap PDFs" },
  { handle: "troll99", name: "Anon Reader" },
];
