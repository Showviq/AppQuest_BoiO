// Demo data for community discussion (groups, topics, comments) and book
// discussions. No likes anywhere (D-018). Reader profiles live in people.ts.

import { getPerson, people as persons } from "./people";
import { W } from "@/lib/mock/catalog-map";

export type PostKind = "progress" | "shelved" | "review" | "quote" | "poll" | "recommend" | "community" | "thought";

/** Who can see a post. See `reach` in components/social/my-posts.tsx. */
export type Audience = "public" | "followers" | "community";

export type Post = {
  id: string;
  user: string;
  handle: string;
  kind: PostKind;
  bookId?: string;
  page?: number;
  shelf?: string;
  rating?: number;
  text?: string;
  spoiler?: boolean;
  poll?: { q: string; options: { label: string; votes: number }[] };
  community?: string;
  communityId?: string;
  audience?: Audience;
  mine?: boolean;
  ts?: number;
  comments: number;
  ago: string;
  feeds: ("foryou" | "following" | "trending" | "latest")[];
};

export const posts: Post[] = [
  { id: "p1", user: "Nusrat", handle: "nusrat.reads", kind: "review", bookId: W["pather-panchali"], rating: 5, text: "দুর্গার জন্য এখনো মন খারাপ।", comments: 6, ago: "2h", feeds: ["foryou", "following", "trending"] },
  { id: "p2", user: "Tanvir", handle: "tanvir", kind: "progress", bookId: W.feluda, page: 96, comments: 1, ago: "3h", feeds: ["following", "latest"] },
  { id: "p3", user: "Ayesha", handle: "ayesha_k", kind: "review", bookId: W["misir-ali"], rating: 4, text: "শেষটা আসলে কে ছিল, সেটা নিয়ে ভাবছি…", spoiler: true, comments: 9, ago: "4h", feeds: ["foryou", "following"] },
  { id: "p4", user: "Rafi", handle: "rafi.bd", kind: "poll", poll: { q: "Best detective?", options: [{ label: "ফেলুদা", votes: 214 }, { label: "ব্যোমকেশ", votes: 168 }, { label: "মিসির আলি", votes: 190 }] }, comments: 22, ago: "5h", feeds: ["foryou", "trending", "latest"] },
  { id: "p5", user: "Nusrat", handle: "nusrat.reads", kind: "quote", bookId: W.gitanjali, text: "আমার মাথা নত করে দাও হে তোমার চরণধুলার তলে।", comments: 4, ago: "6h", feeds: ["foryou", "following", "trending"] },
  { id: "p6", user: "Tanvir", handle: "tanvir", kind: "shelved", bookId: W["1984"], shelf: "Want to read", comments: 0, ago: "8h", feeds: ["following", "latest"] },
  { id: "p7", user: "Ayesha", handle: "ayesha_k", kind: "recommend", bookId: W.dipu, text: "If you liked Feluda as a kid, read this next.", comments: 3, ago: "1d", feeds: ["foryou", "latest"] },
  { id: "p8", user: "Rafi", handle: "rafi.bd", kind: "community", community: "Thriller & Rohossho", text: "December buddy read: দেবী। Who's in?", comments: 11, ago: "1d", feeds: ["foryou", "trending"] },
];

export type Comment = { id: string; user: string; handle: string; text: string; ago: string; replies?: Comment[] };

export const comments: Record<string, Comment[]> = {
  p1: [
    { id: "c1", user: "Tanvir", handle: "tanvir", text: "রেলগাড়ির দৃশ্যটা!", ago: "1h", replies: [
      { id: "c1r1", user: "Nusrat", handle: "nusrat.reads", text: "একদম। ছবিটাও দেখো।", ago: "50m" },
    ] },
    { id: "c2", user: "Ayesha", handle: "ayesha_k", text: "Next read: অপরাজিত", ago: "40m" },
  ],
};

export const defaultComments: Comment[] = [
  { id: "d1", user: "Rafi", handle: "rafi.bd", text: "Adding this to my list.", ago: "1h", replies: [
    { id: "d1r1", user: "Ayesha", handle: "ayesha_k", text: "Same here", ago: "30m" },
  ] },
];

/* ── People ───────────────────────────────────────────────────────────── */

/** Everyone except me, as {handle, name}. Source of truth is people.ts. */
export const people = persons.filter((p) => p.handle !== "me").map((p) => ({ handle: p.handle, name: p.name }));

export const nameOf = (handle: string) => getPerson(handle)?.name ?? handle;

/** Readers list filters on Community → Readers (mock rankings). */
export const readerFilters = {
  popular: ["nusrat.reads", "sadia.islam", "tanvir", "rafi.bd", "anika.r", "imran.h", "ayesha_k"],
  reviewers: ["imran.h", "nusrat.reads", "sadia.islam", "ayesha_k", "anika.r", "tanvir", "rafi.bd"],
  near: ["sadia.islam", "nusrat.reads", "imran.h"],
} as const;

/** Groups I am in when the demo starts. */
export const myGroupIds = ["c1", "c3"];

/* ── Communities ──────────────────────────────────────────────────────── */

/** What a group gathers around. Groups have no fixed book or schedule. */
export type GroupKind = "topic" | "genre" | "author" | "place";

export type Room = {
  id: string;
  name: string;
  type: string; // literature type
  genre: string;
  kind: GroupKind;
  members: number;
  private?: boolean;
  blurb: string;
  /** Creator. Any reader can create a group and becomes its admin. */
  admin: string;
  mods?: string[];
  /** Pinned by the admin (user content, not translated). */
  pinned?: string;
  /** Group picture (D-028; community.reading_group.avatar_key). Demo: a small data URL from this browser. */
  avatar?: string;
};

export const rooms: Room[] = [
  { id: "c1", name: "হুমায়ূন পাঠক সমাজ", type: "Fiction", genre: "Bangla fiction", kind: "author", members: 18200, blurb: "হিমু, মিসির আলি, শুভ্র", admin: "nusrat.reads", mods: ["tanvir"], pinned: "স্পয়লার দিলে ট্যাগ দিন।" },
  { id: "c2", name: "Thriller & Rohossho", type: "Fiction", genre: "Mystery", kind: "genre", members: 9400, blurb: "Feluda to Nordic noir", admin: "rafi.bd", mods: ["ayesha_k"], pinned: "Mark spoilers. Be kind." },
  { id: "c3", name: "কবিতার আড্ডা", type: "Poetry", genre: "Poetry", kind: "genre", members: 6100, blurb: "রবীন্দ্র, নজরুল, জীবনানন্দ", admin: "sadia.islam", mods: ["me"] },
  { id: "c4", name: "DU Readers' Club", type: "Non-fiction", genre: "University", kind: "place", members: 2300, private: true, blurb: "Dhaka University readers", admin: "imran.h" },
  { id: "c5", name: "Classics Corner", type: "Fiction", genre: "World literature", kind: "topic", members: 4100, blurb: "Any classic, any time", admin: "anika.r" },
  { id: "c6", name: "১৯৭১ পাঠচক্র", type: "Non-fiction", genre: "History", kind: "topic", members: 3600, blurb: "মুক্তিযুদ্ধের বই", admin: "imran.h", mods: ["sadia.islam"] },
  { id: "c7", name: "Kishore Corner", type: "Children & YA", genre: "Young adult", kind: "genre", members: 5200, blurb: "জাফর ইকবাল আর আরও", admin: "tanvir" },
  { id: "c8", name: "Sci-fi Dhaka", type: "Fiction", genre: "Science fiction", kind: "genre", members: 1900, private: true, blurb: "Bangla & world SF", admin: "anika.r" },
];

/** A few visible members per group: admin, mods, then others (mock). */
export function roomMembers(r: Room): string[] {
  const rest = persons.map((p) => p.handle).filter((h) => h !== "me" && h !== r.admin && !(r.mods ?? []).includes(h));
  return [r.admin, ...(r.mods ?? []).filter((h) => h !== "me"), ...rest.slice(0, 4)];
}

export type Topic = {
  id: string;
  title: string;
  user: string;
  handle?: string;
  /** Group the thread lives in. */
  room?: string;
  replies: number;
  ago: string;
  spoiler?: boolean;
  body: string;
  thread: Comment[];
};

/** @deprecated Use Room.pinned. */
export const announcements = [{ id: "a1", text: "Be kind. Mark spoilers." }];

export const topics: Topic[] = [
  { id: "t1", room: "c1", title: "Favourite Himu moment?", user: "Nusrat", handle: "nusrat.reads", replies: 42, ago: "2h", body: "Mine is the river in ময়ূরাক্ষী.", thread: [
    { id: "x1", user: "Tanvir", handle: "tanvir", text: "Walking barefoot in the rain.", ago: "1h", replies: [
      { id: "x1r", user: "Ayesha", handle: "ayesha_k", text: "Classic", ago: "40m" },
    ] },
  ] },
  { id: "t2", room: "c2", title: "Misir Ali vs Feluda logic", user: "Rafi", handle: "rafi.bd", replies: 18, ago: "5h", body: "Who's the better reasoner?", thread: [
    { id: "x2", user: "Ayesha", handle: "ayesha_k", text: "Misir Ali, because he admits doubt.", ago: "3h" },
  ] },
  { id: "t3", room: "c1", title: "Ending of দেবী explained", user: "Ayesha", handle: "ayesha_k", replies: 27, ago: "1d", spoiler: true, body: "Ranu's final scene…", thread: [] },
  { id: "t4", room: "c3", title: "বনলতা সেন — প্রিয় লাইন?", user: "Sadia", handle: "sadia.islam", replies: 15, ago: "6h", body: "আমার: \"পাখির নীড়ের মত চোখ তুলে\"", thread: [] },
  { id: "t5", room: "c4", title: "Nilkhet haul this week", user: "Imran", handle: "imran.h", replies: 9, ago: "1d", body: "Post what you found.", thread: [] },
  { id: "t6", room: "c6", title: "একাত্তরের দিনগুলি — প্রথমবার পড়ছি", user: "Imran", handle: "imran.h", replies: 21, ago: "2d", body: "কোথা থেকে শুরু করা উচিত?", thread: [] },
  { id: "t7", room: "c2", title: "Underrated Bangla thrillers", user: "Ayesha", handle: "ayesha_k", replies: 33, ago: "3d", body: "Beyond Feluda and Byomkesh.", thread: [] },
  { id: "t8", room: "c5", title: "Is Srikanta a travel book?", user: "Anika", handle: "anika.r", replies: 7, ago: "4d", body: "It reads like one to me.", thread: [] },
  { id: "t9", room: "c7", title: "দীপু নাম্বার টু — বড় হয়ে আবার পড়লাম", user: "Tanvir", handle: "tanvir", replies: 12, ago: "1w", body: "এখনো কাঁদায়।", thread: [] },
];

export const leaderboard = [
  { handle: "nusrat.reads", name: "Nusrat", points: 1240 },
  { handle: "ayesha_k", name: "Ayesha", points: 980 },
  { handle: "rafi.bd", name: "Rafi", points: 760 },
  { handle: "tanvir", name: "Tanvir", points: 610 },
];

export const joinRequests = [
  { handle: "mehedi", name: "Mehedi" },
  { handle: "sadia.b", name: "Sadia" },
];

export const reports = [
  { id: "r1", user: "anon_44", text: "Selling PDF copies, DM me", reason: "Piracy" },
  { id: "r2", user: "troll99", text: "This book is trash and so are you", reason: "Harassment" },
];

/* ── Book discussion ──────────────────────────────────────────────────── */

export type Discussion = { id: string; title: string; user: string; replies: number; spoiler?: boolean };

export const bookDiscussions: Record<"plot" | "themes" | "characters", Discussion[]> = {
  plot: [
    { id: "b1", title: "The ending — what really happened?", user: "Ayesha", replies: 31, spoiler: true },
    { id: "b2", title: "Pacing in the middle chapters", user: "Tanvir", replies: 8 },
  ],
  themes: [
    { id: "b3", title: "Poverty and dignity", user: "Nusrat", replies: 14 },
    { id: "b4", title: "Nature as a character", user: "Rafi", replies: 6 },
  ],
  characters: [
    { id: "b5", title: "Is the narrator reliable?", user: "Rafi", replies: 19, spoiler: true },
    { id: "b6", title: "Favourite side character", user: "Nusrat", replies: 22 },
  ],
};
