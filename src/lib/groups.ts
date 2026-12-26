// Groups and channels as the API sends them (D-083). One entity: who may post makes it a discussion
// group ("members") or a channel ("mods": its owner and moderators write, others follow).

import type { Poll } from "@/lib/polls";

export type GroupRole = "owner" | "mod" | "member";
/** What I am in a group. */
export type MyPlace = "none" | "pending" | "banned" | GroupRole;
export const runs = (m: MyPlace) => m === "owner" || m === "mod";
export const isIn = (m: MyPlace) => runs(m) || m === "member";

export type GroupCard = {
  id: string;
  name: string;
  about?: string;
  channel: boolean;
  private: boolean;
  picture?: string;
  members: number;
  me: MyPlace;
  /** Run by an invented demo reader. */
  demo?: boolean;
  /** The book it is reading now. */
  bookId?: string;
};
export type GroupList = {
  mine: GroupCard[];
  others: GroupCard[];
  /** May I start a group, a channel (by invitation)? */
  canGroup: boolean;
  canChannel: boolean;
};

export type BookRef = { id: string; slug: string | null; title: string };
export type ReadPart = { id: string; n: number; label: string; due: string; done: boolean; doneBy: number; threadId: string; comments: number };
export type GroupRead = { id: string; book: BookRef; starts: string; parts: ReadPart[] };
/** On a book page: a group reading that book. */
export type BookReading = { group: GroupCard; starts: string; parts: Pick<ReadPart, "n" | "due" | "done">[] };
export type GroupPage = GroupCard & {
  closed: boolean;
  /** No owner left, or closed: nobody can post. */
  readOnly: boolean;
  /** I may read what is inside (always, unless it is private and I am not in). */
  open: boolean;
  mutedUntil?: number;
  owner?: { handle: string; name: string };
  read?: GroupRead;
  /** Join requests and open reports waiting (owner and moderators). */
  waiting: number;
};

export type Thread = {
  id: string;
  group: { id: string; name: string; channel: boolean; private: boolean; picture?: string };
  title: string;
  body?: string;
  by?: { handle: string; name: string; demo?: boolean };
  mine: boolean;
  /** Up to THREAD_BOOKS_MAX; often none. */
  books: BookRef[];
  /** A channel post can carry the writer's own shelf or review; any thread a YouTube video. */
  shelf?: { id: string; name: string };
  review?: { id: string; text: string; rating?: number };
  videoId?: string;
  poll?: Poll;
  spoiler: boolean;
  pinned: boolean;
  hidden?: boolean;
  hearts: number;
  hearted: boolean;
  comments: number;
  created: number;
  active: number;
  /** Set: the weekly thread of a book read together; `done` = I finished that part. */
  part?: { id: string; n: number; label: string; done: boolean };
};
export type ThreadPage = Thread & { following: boolean; me: MyPlace; readOnly: boolean };
export type ThreadList = { threads: Thread[]; more: boolean };

export type Suggestion = { book: BookRef; votes: number; voted: boolean; mine: boolean };
export type GroupBooks = { now?: BookRef; past: { book: BookRef; finished: number }[]; suggested: Suggestion[] };

export type GroupMember = { handle: string; name: string; avatar?: string; demo?: boolean; role: GroupRole; me?: boolean; muted?: boolean; why?: { same?: BookRef; common?: number } };
export type GroupPeople = { members: GroupMember[]; total: number };
export type GroupReport = { id: string; type: "thread" | "comment"; targetId: string; threadId: string; reason: string; notes: string[]; text: string; by?: string; count: number; hidden: boolean };
export type GroupDesk = { requests: { handle: string; name: string; avatar?: string; at: number }[]; banned: { handle: string; name: string }[]; reports: GroupReport[] };

export const READ_WEEKS = [2, 3, 4, 6] as const;

/** Splits a book into equal page ranges, one a week; without a page count the owner names the parts, or they are just numbered. */
export function splitParts(pages: number, weeks: number, start: string): { label: string; due: string }[] {
  const day = Date.parse(`${start}T00:00:00Z`);
  return Array.from({ length: weeks }, (_, i) => {
    const from = Math.round((pages * i) / weeks) + 1;
    const to = Math.round((pages * (i + 1)) / weeks);
    return { label: pages >= weeks ? `${from}–${to}` : "", due: new Date(day + ((i + 1) * 7 - 1) * 86_400_000).toISOString().slice(0, 10) };
  });
}
