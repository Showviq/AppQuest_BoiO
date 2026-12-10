// Original demo articles for the Magazine (BN সাময়িকী; one piece = article / লেখা).

export type Article = {
  id: string;
  section: "Essays" | "Interviews" | "Lists" | "Fair diary";
  title: string;
  dek: string;
  author: string;
  minutes: number;
  tint: string;
  body: string[];
  pull?: string;
  // Bangla for the demo copy (optional; falls back to English)
  titleBn?: string;
  dekBn?: string;
  authorBn?: string;
  bodyBn?: string[];
  pullBn?: string;
};

export const articles: Article[] = [
  {
    id: "night-readers",
    section: "Essays",
    title: "The night readers of Dhaka",
    dek: "Why so many of us finish books after midnight.",
    author: "Editorial desk",
    minutes: 6,
    tint: "#1f3d2b",
    pull: "A city that never goes quiet leaves one quiet hour — and readers find it.",
    titleBn: "ঢাকার রাতজাগা পাঠকেরা",
    dekBn: "কেন আমাদের অনেকেই মাঝরাতের পর বই শেষ করি।",
    authorBn: "সম্পাদকীয় দল",
    pullBn: "যে শহর কখনো চুপ হয় না, সেখানেও একটা নীরব ঘণ্টা থাকে — আর পাঠকেরা সেটা খুঁজে নেয়।",
    bodyBn: [
      "এই শহরের কোনো পাঠককে জিজ্ঞেস করুন কখন পড়েন, উত্তর খুব কমই সকাল। দিনটা নিয়ে নেয় যানজট, অফিস আর ক্লাস। বাকি থাকে বাড়ি ঘুমিয়ে পড়ার পরের ঘণ্টাটা।",
      "সেই ঘণ্টার নিজস্ব অভ্যাস আছে: কাত করে ধরা ফোনের টর্চ, ঠান্ডা হয়ে যাওয়া চা, আর এক অধ্যায়ের প্রতিশ্রুতি যা হয়ে যায় চার অধ্যায়।",
      "এই লেখার জন্য আমরা এক ডজন পাঠকের সঙ্গে কথা বলেছি। বেশির ভাগই ভিন্ন ভাষায় একই কথা বলেছেন — রাতই একমাত্র সময় যখন বই তাদের পুরো মনোযোগ পায়।",
      "হয়তো এ কারণেই পড়ার ধারাও রাতেই ভাঙে। নীরব ঘণ্টাটা হারালে দিন শেষ হয় একটি পৃষ্ঠা ছাড়াই।",
    ],
    body: [
      "Ask a reader in this city when they read, and the answer is rarely the morning. Traffic, offices and classes take the day. What remains is the hour after the house falls asleep.",
      "That hour has its own habits: a phone torch held at an angle, a cup of tea gone cold, a promise of one more chapter that becomes four.",
      "We spoke to a dozen readers for this piece. Most said the same thing in different words — night is the only time a book gets their full attention.",
      "Perhaps that is why reading streaks break at night too. Miss the quiet hour and the day closes without a page.",
    ],
  },
  {
    id: "first-book-fair",
    section: "Fair diary",
    title: "Your first Boi Mela: a survival guide",
    dek: "Budget, route, and when to arrive.",
    author: "Boi-O team",
    minutes: 4,
    tint: "#b23a1e",
    pull: "Make a list. Then leave room for the book you didn't plan to buy.",
    titleBn: "প্রথম বইমেলা: টিকে থাকার গাইড",
    dekBn: "বাজেট, পথ, আর কখন পৌঁছাবেন।",
    authorBn: "বই-ও টিম",
    pullBn: "তালিকা বানান। তারপর সেই বইয়ের জন্য জায়গা রাখুন, যেটা কেনার পরিকল্পনা ছিল না।",
    bodyBn: [
      "সপ্তাহের দিনে আগে আগে যান; ছুটির দিনে চারটার পর ভিড় এক খেলা।",
      "ঢোকার আগেই বাজেট ঠিক করুন, আর একটু আলাদা রাখুন — একটা চমক সবসময় থাকে।",
      "দূরের প্যাভিলিয়ন থেকে শুরু করে গেটের দিকে ফিরুন, যাতে ব্যাগ ভারী হয় বের হওয়ার পথে।",
    ],
    body: [
      "Arrive early on weekdays; weekends after four are a crowd sport.",
      "Set a budget before you enter and keep a little aside — there is always one surprise.",
      "Start from the far pavilions and walk back towards the gate so the bags get heavier near the exit.",
    ],
  },
  {
    id: "translator",
    section: "Interviews",
    title: "Carrying a sentence across languages",
    dek: "A conversation with a young translator. (demo)",
    author: "Interview desk",
    minutes: 8,
    tint: "#2c5866",
    pull: "Some words don't travel. You build them a small house in the new language.",
    titleBn: "এক ভাষা থেকে আরেক ভাষায় বাক্য বয়ে নেওয়া",
    dekBn: "এক তরুণ অনুবাদকের সঙ্গে আলাপ। (ডেমো)",
    authorBn: "সাক্ষাৎকার দল",
    pullBn: "কিছু শব্দ ভ্রমণ করে না। নতুন ভাষায় তাদের জন্য ছোট্ট একটা ঘর বানাতে হয়।",
    bodyBn: [
      "আমাদের অতিথি বলেন, অনুবাদ শুরু হয় লেখা দিয়ে নয়, শোনা দিয়ে।",
      "সবচেয়ে কঠিন শব্দভান্ডার নয়, ছন্দ — বাংলা বাক্য ইংরেজির চেয়ে আলাদাভাবে শ্বাস নেয়।",
      "নতুন অনুবাদকদের জন্য তাঁর পরামর্শ: একটি লাইন অনুবাদের আগে মূল লেখাটা জোরে পড়ুন।",
    ],
    body: [
      "Translation, our guest says, starts with listening rather than writing.",
      "The hardest part is not vocabulary but rhythm — Bangla sentences breathe differently from English ones.",
      "Her advice to new translators: read the original aloud before translating a single line.",
    ],
  },
  {
    id: "short-reads",
    section: "Lists",
    title: "Seven books under 150 pages",
    dek: "For the reader with a busy week.",
    titleBn: "১৫০ পৃষ্ঠার কমে সাতটি বই",
    dekBn: "ব্যস্ত সপ্তাহের পাঠকের জন্য।",
    bodyBn: [
      "ছোট বই মানেই কম বই নয়। এই সাতটির প্রতিটি একটা লম্বা ছুটিতে শেষ করা যায়।",
      "একটা নভেলা দিয়ে শুরু করুন, কবিতা দিয়ে শেষ — যতটা ভেবেছিলেন তার চেয়ে বেশি পড়া হয়ে যাবে।",
    ],
    author: "Editorial desk",
    minutes: 3,
    tint: "#b08d3c",
    body: [
      "Short books are not lesser books. These seven can each be finished on a long weekend.",
      "Start with a novella, end with poetry, and you will have read more than you planned.",
    ],
  },
];

export const getArticle = (id: string) => articles.find((a) => a.id === id);
