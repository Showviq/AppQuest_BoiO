// Posts by verified authors (D-027): notes, excerpts, updates. Shape follows partner.post in
// db/schema/app-v0-draft.sql. Likes are public; dislikes are counted but only the author sees
// them. Comments are two levels. All demo text is original.

import { W } from "@/lib/mock/catalog-map";
import type { Comment } from "@/lib/mock/social";

export type AuthorPostKind = "note" | "excerpt" | "update";
export type AuthorPost = {
  id: string;
  /** Demo author id (lib/mock/pro.ts). */
  author: string;
  kind: AuthorPostKind;
  title?: string;
  body: string;
  bookId?: string;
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
];

export const postsBy = (author: string) => authorPosts.filter((p) => p.author === author);
