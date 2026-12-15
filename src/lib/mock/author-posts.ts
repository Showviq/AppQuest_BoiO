// Posts by verified authors (D-027): notes, excerpts, updates, and pieces (D-059): a whole short
// poem, story or essay with the date and place it was written. Shape follows partner.post in
// db/schema/app-v0-draft.sql. Likes are public; dislikes are counted but only the author sees
// them. Comments are two levels. All demo text is original.

import type { PieceForm } from "@/lib/limits";
import { W } from "@/lib/mock/catalog-map";
import type { Comment } from "@/lib/mock/social";

export type AuthorPostKind = "note" | "excerpt" | "update" | "piece";
export type AuthorPost = {
  id: string;
  /** Demo author id (lib/mock/pro.ts). */
  author: string;
  kind: AuthorPostKind;
  title?: string;
  body: string;
  bookId?: string;
  /** Pieces only: the form, the day it was written (YYYY-MM-DD) and where. */
  form?: PieceForm;
  written?: string;
  place?: string;
  created: number;
  likes: number;
  /** Shown to the author only. */
  dislikes: number;
  comments: Comment[];
};

const H = 3_600_000;

export const authorPosts: AuthorPost[] = [
  {
    id: "ap1",
    author: "humayun-ahmed",
    kind: "update",
    body: "New illustrated edition of the Himu series arrives at the fair. (Estate account · demo)",
    bookId: W.himu,
    created: Date.now() - 50 * H,
    likes: 1240,
    dislikes: 12,
    comments: [
      { id: "apc1", user: "Nusrat", handle: "nusrat.reads", text: "ছবিগুলো কে আঁকছেন?", ago: "1d", replies: [{ id: "apc1r", user: "Rafi", handle: "rafi.bd", text: "প্রচ্ছদটা দারুণ হবে আশা করি।", ago: "20h" }] },
    ],
  },
  {
    id: "ap2",
    author: "zafar-iqbal",
    kind: "note",
    title: "Letters from young readers",
    body: "Thank you, young readers, for all the letters this year. Many of you asked how to start writing. Write a little every day, and read twice as much. (demo)",
    created: Date.now() - 96 * H,
    likes: 640,
    dislikes: 3,
    comments: [{ id: "apc2", user: "Sadia", handle: "sadia.islam", text: "দীপু নাম্বার টু আমার প্রথম প্রিয় বই।", ago: "3d" }],
  },
  {
    id: "ap3",
    author: "zafar-iqbal",
    kind: "excerpt",
    title: "From a work in progress",
    body: "The rain had not stopped for three days, and the school had become an island. Nobody minded except the headmaster. (demo excerpt)",
    created: Date.now() - 170 * H,
    likes: 410,
    dislikes: 1,
    comments: [],
  },
  {
    id: "ap4",
    author: "humayun-ahmed",
    kind: "note",
    body: "Which Misir Ali case should we adapt next? (demo)",
    bookId: W["misir-ali"],
    created: Date.now() - 200 * H,
    likes: 860,
    dislikes: 9,
    comments: [],
  },
  {
    id: "ap5",
    author: "humayun-ahmed",
    kind: "piece",
    form: "poem",
    title: "জোছনার চিঠি",
    body: "উঠোনে আজ জোছনা নেমেছে,\nকেউ দেখেনি, শুধু তুলসীতলা জানে।\nআমি জানালা খুলে বসে থাকি,\nচাঁদ যদি একবার নাম ধরে ডাকে।\n\n(demo)",
    written: "2026-11-30",
    place: "Gazipur",
    created: Date.now() - 20 * H,
    likes: 980,
    dislikes: 4,
    comments: [{ id: "apc5", user: "Sadia", handle: "sadia.islam", text: "শেষ লাইনটা মনে থাকবে।", ago: "12h" }],
  },
  {
    id: "ap6",
    author: "zafar-iqbal",
    kind: "piece",
    form: "story",
    title: "The Kite on the Roof",
    body: "Every afternoon Tuntuni climbed to the roof to fly a red kite. One day the string snapped and the kite drifted across three rooftops to land beside a boy who had never flown one.\n\nHe did not throw it back. He climbed up to return it himself, and by evening there were two kites over the lane instead of one. (demo)",
    written: "2026-12-08",
    place: "Sylhet",
    created: Date.now() - 60 * H,
    likes: 530,
    dislikes: 2,
    comments: [],
  },
  {
    id: "ap7",
    author: "zafar-iqbal",
    kind: "piece",
    form: "essay",
    title: "Why children should read science fiction",
    body: "A child who reads about a robot asks how it thinks. A child who asks how it thinks will one day build one, or at least refuse to be fooled by one. Science fiction is not an escape from the world; it is practice for the world that is coming. (demo)",
    written: "2026-11-21",
    place: "Dhaka",
    created: Date.now() - 300 * H,
    likes: 720,
    dislikes: 6,
    comments: [],
  },
];

export const postsBy = (author: string) => authorPosts.filter((p) => p.author === author);
export const piecesBy = (author: string) => authorPosts.filter((p) => p.author === author && p.kind === "piece");
