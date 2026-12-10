// Demo book clubs. A club reads ONE book together on a schedule (weekly
// sections with check-ins), meets online or in person, then picks the next
// book by poll. Any reader can start one and becomes its host. Clubs run by a
// publisher, author or partner carry an "Official" badge.
// Groups (open-ended discussion, no fixed book) live in social.ts.

import { W } from "@/lib/mock/catalog-map";

/** One week's reading. `to` missing = to the end of the book. */
export type ClubSection = { unit: "ch" | "poem" | "page"; from: number; to?: number; due: string /* ISO date */ };

export type ClubPost = { handle: string; text: string; ago: string };

export type Club = {
  id: string;
  name: string;
  /** Short description (user content, not translated). */
  about?: string;
  host: string; // handle
  mods?: string[];
  /** Publisher / author / partner name when the club is official. */
  official?: string;
  members: number;
  cap?: number;
  privacy: "Open" | "Request";
  bookId: string;
  sections: ClubSection[];
  meeting: { at: string /* ISO */; mode: "online" | "inperson"; place?: string; going: number };
  /** Discussion per section, keyed by section index. */
  discussion: Record<number, ClubPost[]>;
  past: string[]; // book ids, most recent first
  poll: { bookId: string; votes: number }[];
  people: string[]; // visible members besides host and mods
};

export const clubs: Club[] = [
  {
    id: "classics-slowly",
    name: "Classics, slowly",
    about: "One Bangla classic at a time.",
    host: "nusrat.reads",
    mods: ["tanvir"],
    members: 128,
    privacy: "Open",
    bookId: W["pather-panchali"],
    sections: [
      { unit: "ch", from: 1, to: 7, due: "2026-11-24" },
      { unit: "ch", from: 8, to: 15, due: "2026-12-01" },
      { unit: "ch", from: 16, to: 23, due: "2026-12-08" },
      { unit: "ch", from: 24, due: "2026-12-15" },
    ],
    meeting: { at: "2026-12-05T20:00:00+06:00", mode: "online", going: 34 },
    discussion: {
      0: [
        { handle: "tanvir", text: "Is anyone else reading the illustrated edition?", ago: "5d" },
        { handle: "ayesha_k", text: "ইন্দির ঠাকরুনের অংশটা খুব কষ্টের।", ago: "4d" },
      ],
      1: [{ handle: "nusrat.reads", text: "The train scene. That's it, that's the post.", ago: "3h" }],
      2: [{ handle: "rafi.bd", text: "দুর্গার অসুখের পর থেকে আর পড়তে পারছি না…", ago: "1h" }],
    },
    past: [W.lalsalu, W["padma-nadir-majhi"], W.srikanta],
    poll: [
      { bookId: W.srikanta, votes: 12 },
      { bookId: W["hajar-bochor"], votes: 19 },
      { bookId: W.agnibina, votes: 7 },
    ],
    people: ["ayesha_k", "rafi.bd", "anika.r"],
  },
  {
    id: "rohossho-raat",
    name: "Rohossho Raat",
    about: "A mystery every fortnight. Café meetups.",
    host: "ayesha_k",
    members: 24,
    cap: 25,
    privacy: "Request",
    bookId: W["misir-ali"],
    sections: [
      { unit: "ch", from: 1, to: 5, due: "2026-12-03" },
      { unit: "ch", from: 6, due: "2026-12-10" },
    ],
    meeting: { at: "2026-12-11T21:30:00+06:00", mode: "inperson", place: "Dhanmondi", going: 18 },
    discussion: { 0: [{ handle: "ayesha_k", text: "No spoilers before Friday please!", ago: "5h" }] },
    past: [W.feluda],
    poll: [
      { bookId: W.feluda, votes: 4 },
      { bookId: W["1984"], votes: 6 },
    ],
    people: ["rafi.bd", "imran.h"],
  },
  {
    id: "kobita-sondhya",
    name: "কবিতা সন্ধ্যা",
    host: "rafi.bd",
    members: 76,
    privacy: "Open",
    bookId: W.gitanjali,
    sections: [
      { unit: "poem", from: 1, to: 20, due: "2026-12-02" },
      { unit: "poem", from: 21, to: 40, due: "2026-12-09" },
      { unit: "poem", from: 41, to: 60, due: "2026-12-16" },
    ],
    meeting: { at: "2026-12-06T19:00:00+06:00", mode: "online", going: 21 },
    discussion: { 0: [{ handle: "rafi.bd", text: "Bring one poem to read aloud.", ago: "2d" }] },
    past: [W.agnibina],
    poll: [],
    people: ["nusrat.reads", "sadia.islam"],
  },
  {
    id: "prothoma-pathshala",
    name: "Kishore Pathshala",
    about: "Monthly YA read with the publisher's editors.",
    host: "anika.r",
    official: "Prothoma",
    members: 540,
    privacy: "Open",
    bookId: W.dipu,
    sections: [
      { unit: "page", from: 1, to: 60, due: "2026-11-30" },
      { unit: "page", from: 61, to: 120, due: "2026-12-07" },
      { unit: "page", from: 121, due: "2026-12-14" },
    ],
    meeting: { at: "2026-12-14T17:00:00+06:00", mode: "inperson", place: "Nilkhet", going: 63 },
    discussion: { 0: [{ handle: "anika.r", text: "Author Q&A after week 3!", ago: "1d" }] },
    past: [W["hajar-bochor"], W.alchemist],
    poll: [
      { bookId: W["hajar-bochor"], votes: 40 },
      { bookId: W.alchemist, votes: 22 },
    ],
    people: ["tanvir", "sadia.islam"],
  },
];

export const getClub = (id: string) => clubs.find((c) => c.id === id);

/** Index of the section due next (the one the club is on now). */
export function currentSection(c: Club, now = Date.now()) {
  const i = c.sections.findIndex((s) => new Date(`${s.due}T23:59:59`).getTime() >= now);
  return i === -1 ? c.sections.length - 1 : i;
}

/** Clubs I'm in when the demo starts. */
export const myClubIds = ["classics-slowly"];
