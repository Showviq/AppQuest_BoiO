// Demo reader profiles (D-018). Handles match logs.ts, public-shelves.ts and
// the follow requests seeded in social-store.tsx.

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
    featured: ["feluda", "pather-panchali", "himu", "gitanjali", "1984", "misir-ali", "lalsalu", "dipu", "agnibina", "alchemist"],
    shelf: ["feluda", "himu", "pather-panchali", "gitanjali", "1984"],
    owned: ["himu", "pather-panchali", "feluda", "1984", "srikanta", "lalsalu"],
    stats: { books: 24, pages: 5820, streak: 7, reviews: 6 },
    reviews: [{ bookId: "feluda", rating: 4.5, text: "ফেলুদা কখনো পুরনো হয় না।", ago: "3d" }],
    lists: [{ title: "Rainy day reads", bookIds: ["himu", "gitanjali", "dipu"] }],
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
    featured: ["pather-panchali", "gitanjali", "ekattorer-dingulo", "srikanta", "lalsalu", "padma-nadir-majhi", "hajar-bochor", "agnibina", "himu", "feluda"],
    shelf: ["pather-panchali", "gitanjali", "ekattorer-dingulo", "srikanta", "lalsalu", "padma-nadir-majhi"],
    owned: ["pather-panchali", "gitanjali", "srikanta", "ekattorer-dingulo", "lalsalu", "padma-nadir-majhi", "agnibina", "hajar-bochor", "himu"],
    stats: { books: 142, pages: 31200, streak: 41, reviews: 58 },
    reviews: [
      { bookId: "pather-panchali", rating: 5, text: "দুর্গার জন্য এখনো মন খারাপ।", ago: "2h" },
      { bookId: "ekattorer-dingulo", rating: 5, text: "প্রতিটি পাতায় এক মায়ের সাহস।", ago: "2w" },
    ],
    lists: [
      { title: "Books that made me cry", bookIds: ["pather-panchali", "ekattorer-dingulo", "padma-nadir-majhi"] },
      { title: "Bangla classics starter", bookIds: ["lalsalu", "srikanta", "gitanjali"] },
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
    featured: ["feluda", "misir-ali", "dipu", "himu", "ekattorer-dingulo", "1984", "hajar-bochor", "lalsalu", "alchemist", "srikanta"],
    shelf: ["feluda", "misir-ali", "dipu", "himu"],
    owned: ["feluda", "misir-ali", "dipu", "himu", "hajar-bochor"],
    stats: { books: 63, pages: 9800, streak: 3, reviews: 12 },
    reviews: [{ bookId: "feluda", rating: 4.5, text: "জাতিস্মর থিমটা দারুণ।", ago: "5h" }],
    lists: [{ title: "Rohossho for beginners", bookIds: ["feluda", "misir-ali"] }],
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
    featured: ["misir-ali", "1984", "himu", "alchemist", "hajar-bochor", "feluda", "pather-panchali", "gitanjali", "dipu", "srikanta"],
    shelf: ["misir-ali", "1984", "himu", "alchemist", "hajar-bochor"],
    owned: ["misir-ali", "1984", "himu", "alchemist", "hajar-bochor", "feluda", "pather-panchali"],
    stats: { books: 88, pages: 15400, streak: 12, reviews: 30 },
    reviews: [{ bookId: "misir-ali", rating: 4, text: "শেষটা আসলে কে ছিল, সেটা নিয়ে ভাবছি…", ago: "1d" }],
    lists: [{ title: "Mind games", bookIds: ["misir-ali", "1984"] }],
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
    featured: ["1984", "alchemist", "agnibina", "dipu", "feluda", "misir-ali", "srikanta", "padma-nadir-majhi", "lalsalu", "pather-panchali"],
    shelf: ["1984", "alchemist"],
    owned: ["1984", "alchemist"],
    stats: { books: 9, pages: 2100, streak: 1, reviews: 2 },
    reviews: [{ bookId: "alchemist", rating: 3.5, text: "Nice, but a bit too neat.", ago: "1mo" }],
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
    featured: ["gitanjali", "himu", "misir-ali", "pather-panchali", "agnibina", "padma-nadir-majhi", "lalsalu", "srikanta", "feluda", "hajar-bochor"],
    shelf: ["gitanjali", "himu", "misir-ali", "agnibina"],
    owned: ["gitanjali", "himu", "misir-ali", "agnibina", "padma-nadir-majhi", "lalsalu", "srikanta"],
    stats: { books: 610, pages: 98000, streak: 22, reviews: 41 },
    reviews: [{ bookId: "himu", rating: 4, text: "হলুদ পাঞ্জাবি পরে হাঁটতে ইচ্ছে করে।", ago: "1w" }],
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
    featured: ["ekattorer-dingulo", "hajar-bochor", "lalsalu", "padma-nadir-majhi", "1984", "pather-panchali", "srikanta", "agnibina", "gitanjali", "misir-ali"],
    shelf: ["ekattorer-dingulo", "hajar-bochor", "lalsalu"],
    owned: ["ekattorer-dingulo", "hajar-bochor", "lalsalu", "padma-nadir-majhi", "1984", "srikanta", "pather-panchali", "agnibina"],
    stats: { books: 288, pages: 51000, streak: 5, reviews: 64 },
    reviews: [{ bookId: "ekattorer-dingulo", rating: 5, text: "Every Bangladeshi should read this once.", ago: "3d" }],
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
    featured: ["feluda", "dipu", "himu", "alchemist", "pather-panchali", "misir-ali", "1984", "gitanjali", "hajar-bochor", "agnibina"],
    shelf: ["feluda", "dipu", "alchemist"],
    owned: ["feluda", "dipu", "alchemist", "himu", "misir-ali", "gitanjali"],
    stats: { books: 402, pages: 60500, streak: 9, reviews: 18 },
    reviews: [{ bookId: "dipu", rating: 4.5, text: "Still the best school story.", ago: "2w" }],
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
