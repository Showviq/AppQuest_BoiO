"use client";

// Community state for the mockup, per browser in localStorage:
// groups and clubs I created, join/request state, club check-ins, RSVPs,
// next-book votes, threads I started and moderators I appointed.
// One module-level store so the list and detail pages stay in sync.

import { guestMay } from "@/components/guest-gate";
import { useEffect, useState } from "react";
import { type Club, clubs as seedClubs, myClubIds } from "@/lib/mock/clubs";
import { type Room, type Topic, myGroupIds, rooms as seedRooms } from "@/lib/mock/social";
import { migrateBookIds } from "@/lib/migrate-book-ids";

export type MemberState = "none" | "requested" | "member" | "mod" | "admin";

type State = {
  groups: Room[];
  clubs: Club[];
  joined: string[];
  requested: string[];
  clubJoined: string[];
  clubRequested: string[];
  checkins: Record<string, number[]>;
  rsvp: string[];
  votes: Record<string, string>;
  threads: (Topic & { at: number })[];
  mods: Record<string, string[]>;
  /** Group pictures set in this browser (group id → square WebP/JPEG data URL, PICTURE_PX). */
  pictures: Record<string, string>;
};

const KEY = "boio-community-v1";
const seed: State = {
  groups: [],
  clubs: [],
  joined: myGroupIds,
  requested: [],
  clubJoined: myClubIds,
  clubRequested: [],
  checkins: { "classics-slowly": [0] },
  rsvp: [],
  votes: {},
  threads: [],
  mods: {},
  pictures: {},
};

let store: State | null = null;
const subs = new Set<() => void>();

function load(): State {
  if (store) return store;
  try {
    migrateBookIds();
    const raw = localStorage.getItem(KEY);
    store = raw ? { ...seed, ...JSON.parse(raw) } : seed;
  } catch {
    store = seed;
  }
  return store!;
}

function save(fn: (s: State) => State) {
  if (!guestMay("social")) return;
  store = fn(load());
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {}
  subs.forEach((f) => f());
}

const toggleIn = (list: string[], id: string, on: boolean) => (on ? [...new Set([...list, id])] : list.filter((x) => x !== id));

export function useCommunity() {
  const [s, setS] = useState<State>(seed);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const sync = () => setS(load());
    sync();
    setReady(true);
    subs.add(sync);
    return () => {
      subs.delete(sync);
    };
  }, []);

  const rooms = [...s.groups, ...seedRooms].map((r) => (s.pictures[r.id] ? { ...r, avatar: s.pictures[r.id] } : r));
  const clubs = [...s.clubs, ...seedClubs];

  const groupState = (r: Room): MemberState => {
    if (r.admin === "me") return "admin";
    if ((r.mods ?? []).includes("me")) return s.joined.includes(r.id) ? "mod" : "none";
    if (s.joined.includes(r.id)) return "member";
    return s.requested.includes(r.id) ? "requested" : "none";
  };

  const clubState = (c: Club): MemberState => {
    if (c.host === "me") return "admin";
    if (s.clubJoined.includes(c.id)) return (c.mods ?? []).includes("me") ? "mod" : "member";
    return s.clubRequested.includes(c.id) ? "requested" : "none";
  };

  /** Join, request, cancel or leave. Returns the new state. */
  const toggleGroup = (r: Room): MemberState => {
    const cur = groupState(r);
    if (cur === "admin") return cur;
    const next: MemberState = cur === "none" ? (r.private ? "requested" : "member") : "none";
    save((x) => ({
      ...x,
      joined: toggleIn(x.joined, r.id, next === "member"),
      requested: toggleIn(x.requested, r.id, next === "requested"),
    }));
    return next;
  };

  const toggleClub = (c: Club): MemberState => {
    const cur = clubState(c);
    if (cur === "admin") return cur;
    const next: MemberState = cur === "none" ? (c.privacy === "Request" ? "requested" : "member") : "none";
    save((x) => ({
      ...x,
      clubJoined: toggleIn(x.clubJoined, c.id, next === "member"),
      clubRequested: toggleIn(x.clubRequested, c.id, next === "requested"),
    }));
    return next;
  };

  return {
    ...s,
    ready,
    rooms,
    clubs,
    getRoom: (id: string) => rooms.find((r) => r.id === id),
    getClub: (id: string) => clubs.find((c) => c.id === id),
    groupState,
    clubState,
    toggleGroup,
    toggleClub,
    modsOf: (r: Room) => [...new Set([...(r.mods ?? []), ...(s.mods[r.id] ?? [])])],
    /** The group's admin sets or removes its picture (null). */
    setPicture: (groupId: string, dataUrl: string | null) =>
      save((x) => {
        const pictures = { ...x.pictures };
        if (dataUrl) pictures[groupId] = dataUrl;
        else delete pictures[groupId];
        return { ...x, pictures };
      }),
    setMod: (groupId: string, handle: string, on: boolean) =>
      save((x) => ({ ...x, mods: { ...x.mods, [groupId]: toggleIn(x.mods[groupId] ?? [], handle, on) } })),
    checkedIn: (clubId: string) => new Set(s.checkins[clubId] ?? []),
    setCheckIn: (clubId: string, i: number, on: boolean) =>
      save((x) => {
        const cur = new Set(x.checkins[clubId] ?? []);
        if (on) for (let k = 0; k <= i; k++) cur.add(k); // done with week 3 = done with 1–3
        else cur.delete(i);
        return { ...x, checkins: { ...x.checkins, [clubId]: [...cur].sort((a, b) => a - b) } };
      }),
    toggleRsvp: (clubId: string) => save((x) => ({ ...x, rsvp: toggleIn(x.rsvp, clubId, !x.rsvp.includes(clubId)) })),
    vote: (clubId: string, bookId: string) => save((x) => ({ ...x, votes: { ...x.votes, [clubId]: bookId } })),
    addThread: (room: string, title: string, body: string, spoiler: boolean) =>
      save((x) => ({
        ...x,
        threads: [
          { id: `n${Date.now()}`, room, title, body, spoiler, user: "You", handle: "me", replies: 0, ago: "now", thread: [], at: Date.now() },
          ...x.threads,
        ],
      })),
    createGroup: (g: Omit<Room, "id" | "admin" | "members">) => {
      const id = `g${Date.now()}`;
      save((x) => ({ ...x, groups: [{ ...g, id, admin: "me", members: 1 }, ...x.groups] }));
      return id;
    },
    createClub: (c: Omit<Club, "id" | "host" | "members" | "discussion" | "past" | "poll" | "people">) => {
      const id = `k${Date.now()}`;
      save((x) => ({
        ...x,
        clubs: [{ ...c, id, host: "me", members: 1, discussion: {}, past: [], poll: [], people: [] }, ...x.clubs],
      }));
      return id;
    },
  };
}
