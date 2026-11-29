// Demo gamification data.

export type Badge = {
  id: string;
  name: string;
  nameBn?: string;
  icon: "BookOpen" | "Flame" | "Languages" | "PenLine" | "Brain" | "MapPin" | "Feather" | "UsersRound" | "Moon";
  earned: boolean;
  how: string;
  howBn?: string;
  progress?: number;
};

export const badges: Badge[] = [
  { id: "first", name: "First book", nameBn: "প্রথম বই", icon: "BookOpen", earned: true, how: "Finish one book", howBn: "একটি বই শেষ করুন" },
  { id: "streak7", name: "7-day streak", nameBn: "৭ দিনের ধারা", icon: "Flame", earned: true, how: "Read 7 days in a row", howBn: "টানা ৭ দিন পড়ুন" },
  { id: "bangla10", name: "Bangla 10", nameBn: "বাংলা ১০", icon: "Languages", earned: true, how: "Read 10 Bangla books", howBn: "১০টি বাংলা বই পড়ুন" },
  { id: "critic", name: "Critic", nameBn: "সমালোচক", icon: "PenLine", earned: false, how: "Write 10 reviews", howBn: "১০টি রিভিউ লিখুন", progress: 40 },
  { id: "quiz", name: "Quiz master", nameBn: "কুইজ মাস্টার", icon: "Brain", earned: false, how: "Score 100% in 5 quizzes", howBn: "৫টি কুইজে ১০০% পান", progress: 60 },
  { id: "mela", name: "Mela goer", nameBn: "মেলার মানুষ", icon: "MapPin", earned: false, how: "Check in at Boi Mela", howBn: "বইমেলায় চেক-ইন করুন", progress: 0 },
  { id: "poet", name: "Poetry lover", nameBn: "কবিতাপ্রেমী", icon: "Feather", earned: true, how: "Read 3 poetry books", howBn: "৩টি কবিতার বই পড়ুন" },
  { id: "social", name: "Book buddy", nameBn: "বইবন্ধু", icon: "UsersRound", earned: false, how: "Follow 10 readers", howBn: "১০ জন পাঠককে ফলো করুন", progress: 70 },
  { id: "night", name: "Night owl", nameBn: "রাতজাগা পাঠক", icon: "Moon", earned: false, how: "Log reading after midnight 5 times", howBn: "৫ বার মাঝরাতের পর পড়া লিখে রাখুন", progress: 20 },
];

export const dailyChallenges = [
  { id: "d1", label: "Read 20 pages", labelBn: "২০ পৃষ্ঠা পড়ুন", done: 12, total: 20, xp: 20, href: "/library" },
  { id: "d2", label: "Daily quiz", labelBn: "আজকের কুইজ", done: 0, total: 1, xp: 50, href: "/quiz/daily" },
  { id: "d3", label: "Rate a book", labelBn: "একটি বইয়ে রেটিং দিন", done: 1, total: 1, xp: 10, href: "/discover" },
];

export const me = { name: "You", level: 7, xp: 1340, levelStart: 1100, nextXp: 1600, streak: 9 };

export type Ranked = { name: string; handle: string; xp: number; books: number };

const base: Ranked[] = [
  { name: "Nusrat", handle: "nusrat.reads", xp: 9820, books: 64 },
  { name: "Tanvir", handle: "tanvir", xp: 8710, books: 51 },
  { name: "Ayesha", handle: "ayesha_k", xp: 8105, books: 49 },
  { name: "Rafi", handle: "rafi.bd", xp: 6240, books: 37 },
  { name: "Mithila", handle: "mithila", xp: 5990, books: 35 },
  { name: "Sabbir", handle: "sabbir", xp: 5120, books: 30 },
  { name: "Farhana", handle: "farhana", xp: 4400, books: 28 },
  { name: "Imran", handle: "imran", xp: 3950, books: 22 },
];

export const leaderboards: Record<"global" | "friends" | "weekly", Ranked[]> = {
  global: base,
  friends: [base[0], base[1], base[3]],
  weekly: [base[2], base[0], base[4], base[1], base[6], base[3], base[5], base[7]].map((r, i) => ({
    ...r,
    xp: 980 - i * 95,
  })),
};

export const myRank = { global: { rank: 214, xp: 1340 }, friends: { rank: 4, xp: 1340 }, weekly: { rank: 38, xp: 210 } };
