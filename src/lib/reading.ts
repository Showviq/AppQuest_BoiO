// The reading model (D-092, docs/14-reading-model.md): what every tap does to one book of mine.
// Pure functions: state in, state out. The library store runs them, saves the difference and offers
// Undo, which puts the state before back. scripts/reading-rules.ts tests each scenario of the document.
//
// A book has one status (entry.shelf), a diary (sessions, notes, and the start and end of each reading)
// and at most one review. A reading is a MyLog; the review sits on one of them.

import { dayKey } from "@/lib/dates";
import type { Entry, MyLog, Note, Session } from "@/lib/reader-data";

/** Everything I have about one book. `logs` newest first. */
export type BookState = { entry?: Entry; logs: MyLog[] };
export type Step = { bookId: string; now: number; newId: () => string; /** Pages in my copy; 0 = not known. */ total: number };
export type ReviewInput = {
  text: string;
  rating?: number;
  spoiler?: boolean;
  videoId?: string;
  editionId?: string;
  editionRating?: number;
  /** The day it was finished, for a book with no finish date yet. */
  date?: string;
  /** The edition read: the reader's copy too, unless they have one (D-072). */
  copy?: Pick<Entry, "editionId" | "pages">;
};
export type Update = { page?: number; minutes?: number; note?: string; finished?: boolean };

const today = (c: Step) => dayKey(c.now);
const blank = (): Entry => ({ shelf: "none", page: 0, updated: 0 });

export const hasRead = (e?: Entry) => e?.shelf === "read" || !!e?.readBefore;
export const isRereading = (e?: Entry) => e?.shelf === "reading" && !!e.readBefore;
/** The reading under way (or paused, when the book went back to the Reading list). */
export const openReading = (logs: MyLog[]) => logs.find((l) => l.state === "reading");
export const myReview = (logs: MyLog[]) => logs.find((l) => l.review && !l.earlier);
export const isFinish = (l: MyLog) => !l.state;

const touch = (s: BookState, c: Step, patch: Partial<Entry>): BookState => ({ ...s, entry: { ...blank(), ...s.entry, ...patch, updated: c.now } });
const swap = (logs: MyLog[], next: MyLog) => logs.map((l) => (l.id === next.id ? next : l));
const reading = (c: Step, extra: Partial<MyLog>): MyLog => ({ id: c.newId(), bookId: c.bookId, date: "", created: c.now, ...extra });
/** One rating per book: every reading shows the book's (earlier reviews keep the one they had). */
const settle = (s: BookState): BookState => {
  const e = s.entry;
  const logs = s.logs.map((l) => {
    const again = isFinish(l) && l.date ? s.logs.some((x) => x !== l && isFinish(x) && x.date && x.date < l.date) || l.reread : l.reread;
    return { ...l, rating: l.earlier ? l.rating : e?.rating, reread: again || undefined };
  });
  const empty =
    !e || (e.shelf === "none" && !e.readBefore && !e.owned && !e.forSale && !e.favourite && !e.rating && !e.editionId && !e.pages && !e.notes?.length && !e.sessions?.length);
  return { entry: empty ? undefined : e, logs };
};

/** Reading: start, read again, or go on with a book put aside. */
export function start(s: BookState, c: Step): BookState {
  const e = s.entry ?? blank();
  if (e.shelf === "reading") return s;
  const clock = { shelf: "reading" as const, progressAt: c.now, autoNotFinishedAt: undefined };
  if (e.shelf === "dnf") {
    const last = s.logs.find((l) => l.state === "stopped");
    const logs = last ? swap(s.logs, { ...last, state: "reading", stoppedPage: undefined, date: "" }) : s.logs;
    return settle(touch({ ...s, logs }, c, clock));
  }
  if (openReading(s.logs)) return settle(touch(s, c, clock));
  const again = hasRead(e);
  const logs = [reading(c, { state: "reading", startedOn: today(c), reread: again || undefined }), ...s.logs];
  return settle(touch({ ...s, logs }, c, { ...clock, page: again ? 0 : e.page, readBefore: again || undefined }));
}

/** Pages read today go on one line per day; a lower page takes today's surplus back (a mistyped number). */
function count(list: Session[], c: Step, delta: number, minutes: number): Session[] {
  const day = today(c);
  const i = list.findIndex((x) => dayKey(x.date) === day);
  if (delta < 0) {
    let over = -delta;
    return list.flatMap((x) => {
      if (dayKey(x.date) !== day || !over) return [x];
      const cut = Math.min(over, x.pages);
      over -= cut;
      const left = { ...x, pages: x.pages - cut, minutes: x.minutes + minutes };
      return left.pages || left.minutes ? [left] : [];
    });
  }
  if (!delta && !minutes) return list;
  if (i < 0) return [...list, { id: c.newId(), date: c.now, pages: delta, minutes }];
  return list.map((x, n) => (n === i ? { ...x, date: c.now, pages: x.pages + delta, minutes: Math.min(1440, x.minutes + minutes) } : x));
}

/** Read. `date` "" = the reader didn't say when. From Reading, the pages left count today. */
export function finish(s: BookState, c: Step, date?: string): BookState {
  const e = s.entry ?? blank();
  if (e.shelf === "read") return s;
  const on = date ?? (e.shelf === "reading" ? today(c) : "");
  const page = Math.max(e.page, c.total);
  const patch: Partial<Entry> = { shelf: "read", page, readBefore: undefined, autoNotFinishedAt: undefined };
  if (e.shelf === "reading" && c.total > e.page) patch.sessions = count(e.sessions ?? [], c, c.total - e.page, 0);
  const open = openReading(s.logs) ?? (e.shelf === "dnf" ? s.logs.find((l) => l.state === "stopped") : undefined);
  let logs = s.logs;
  if (open) {
    const startedOn = open.startedOn && on && open.startedOn > on ? undefined : open.startedOn;
    logs = swap(logs, { ...open, state: undefined, stoppedPage: undefined, startedOn, date: on, created: c.now });
  } else if (on) logs = [reading(c, { date: on, reread: e.readBefore }), ...logs];
  return settle(touch({ ...s, logs }, c, patch));
}

/** Not finished. A re-read that stops leaves the book Read. */
export function stop(s: BookState, c: Step, auto = false): BookState {
  const e = s.entry;
  if (e?.shelf !== "reading") return s;
  const done = { state: "stopped" as const, stoppedPage: e.page || undefined, date: auto ? dayKey(lastProgress(e, c.now)) : today(c) };
  const open = openReading(s.logs);
  const logs = open ? swap(s.logs, { ...open, ...done, startedOn: open.startedOn && open.startedOn > done.date ? undefined : open.startedOn }) : [reading(c, { ...done, reread: e.readBefore }), ...s.logs];
  return settle(
    touch({ ...s, logs }, c, e.readBefore ? { shelf: "read", page: Math.max(e.page, c.total), readBefore: undefined } : { shelf: "dnf", autoNotFinishedAt: auto ? c.now : undefined }),
  );
}

/** Reading list. A book being read keeps its page and its start; a Read book stays read as well. */
export function wantIt(s: BookState, c: Step): BookState {
  const e = s.entry ?? blank();
  if (e.shelf === "want") return s;
  if (e.shelf === "reading" && !hasProgress(s)) {
    const back = clear(s, c); // as if the tap on Reading never happened
    return back.entry?.shelf === "read" ? wantIt(back, c) : settle(touch(back, c, { shelf: "want" }));
  }
  const paused = e.shelf === "dnf" ? s.logs.find((l) => l.state === "stopped") : undefined;
  const logs = paused ? swap(s.logs, { ...paused, state: "reading", stoppedPage: undefined, date: "" }) : s.logs;
  return settle(touch({ ...s, logs }, c, { shelf: "want", readBefore: hasRead(e) || undefined, page: e.shelf === "read" ? 0 : e.page, autoNotFinishedAt: undefined }));
}

/** Pages, a note or a review since this reading began: more than a stray tap. */
export const hasProgress = (s: BookState) => {
  const e = s.entry;
  if (!e) return false;
  return e.page > 0 || !!openReading(s.logs)?.review;
};
/** Taking Read off would lose these. */
export const readLoses = (s: BookState) => !!(s.entry?.rating || s.logs.length);

/** Tap the status that is on: take it off. A book read before goes back to Read; off Read, its stars, dates and review go too. */
export function clear(s: BookState, c: Step): BookState {
  const e = s.entry;
  if (!e || e.shelf === "none") return s;
  if (e.shelf === "read") return settle(touch({ ...s, logs: [] }, c, { shelf: "none", page: 0, rating: undefined, readBefore: undefined }));
  const back = e.readBefore ? { shelf: "read" as const, page: c.total, readBefore: undefined } : { shelf: "none" as const, page: 0 };
  const now = e.shelf === "dnf" ? "stopped" : "reading";
  const last = s.logs.find((l) => l.state === now);
  // A review written along the way stays.
  const logs = last && !last.review ? s.logs.filter((l) => l !== last) : s.logs;
  return settle(touch({ ...s, logs }, c, { ...back, autoNotFinishedAt: undefined }));
}

/** The one form for progress. A note alone never changes the status. */
export function update(s: BookState, c: Step, u: Update): BookState {
  let next = s;
  const e0 = s.entry ?? blank();
  const minutes = u.minutes ?? 0;
  const page = u.page === undefined ? e0.page : c.total > 0 ? Math.min(c.total, u.page) : u.page;
  if (e0.shelf !== "read" && (u.finished || minutes > 0 || page !== e0.page)) {
    next = start(s, c);
    const e = next.entry!;
    next = touch(next, c, { page, sessions: count(e.sessions ?? [], c, page - e0.page, minutes), progressAt: c.now, autoNotFinishedAt: undefined });
  }
  const text = u.note?.trim();
  if (text) {
    const e = next.entry ?? blank();
    const note: Note = { id: c.newId(), date: c.now, text, page: e.shelf === "read" ? undefined : e.page || undefined };
    next = touch(next, c, { notes: [...(e.notes ?? []), note] });
  }
  if (next.entry?.shelf === "reading" && (u.finished || (c.total > 0 && page >= c.total && page !== e0.page))) next = finish(next, c);
  return settle(next);
}

/** Stars. They never end a reading; on any other book they mean it was read. 0 takes them off. */
export function rate(s: BookState, c: Step, rating: number): BookState {
  if (!rating) return s.entry ? settle(touch(s, c, { rating: undefined })) : s;
  const e = s.entry?.shelf ?? "none";
  return settle(touch(e === "none" || e === "want" ? finish(s, c, "") : s, c, { rating }));
}

/** Save my review: the one I have is edited; stars alone are fine. */
export function review(s: BookState, c: Step, r: ReviewInput): BookState {
  const text = r.text.trim();
  let next = rate(s, c, r.rating ?? 0);
  if (r.copy && !next.entry?.editionId && !next.entry?.pages) next = touch(next, c, r.copy);
  const at = next.entry?.shelf ?? "none";
  if (at === "none" || at === "want") {
    if (!text && !r.rating && !r.date) return next;
    next = finish(next, c, "");
  }
  const shelf = next.entry!.shelf;
  if (r.date && shelf === "read") next = addDate(next, c, r.date);
  const old = myReview(next.logs);
  if (!text) return old ? removeReview(next, c) : next;
  const body = {
    review: text,
    spoiler: r.spoiler || undefined,
    videoId: r.videoId,
    editionId: r.editionId || undefined,
    editionRating: r.editionId ? r.editionRating || undefined : undefined,
  };
  const on =
    old ??
    (shelf === "reading" ? openReading(next.logs) : next.logs.find((l) => (shelf === "dnf" ? l.state === "stopped" : isFinish(l) && !l.earlier)));
  const state = shelf === "reading" ? { state: "reading" as const } : shelf === "dnf" ? { state: "stopped" as const, stoppedPage: next.entry!.page || undefined } : {};
  const logs = on ? swap(next.logs, { ...on, ...body, created: old ? on.created : c.now }) : [reading(c, { ...state, ...body }), ...next.logs];
  return settle({ ...next, logs });
}

/** Delete my review (its hearts and comments go with it). The dates and stars stay. */
export function removeReview(s: BookState, c: Step, id = myReview(s.logs)?.id): BookState {
  const old = s.logs.find((l) => l.id === id);
  if (!old) return s;
  const bare = reading(c, { date: old.date, startedOn: old.startedOn, state: old.state, stoppedPage: old.stoppedPage, reread: old.reread, created: old.created });
  return settle({ ...s, logs: s.logs.flatMap((l) => (l !== old ? [l] : old.date || old.startedOn ? [bare] : [])) });
}

/** "I read it on …": dates the reading that has none, else adds one. While reading, it is an earlier time. */
export function addDate(s: BookState, c: Step, date: string): BookState {
  const e = s.entry ?? blank();
  const undated = s.logs.find((l) => isFinish(l) && !l.date && !l.earlier);
  const logs = undated ? swap(s.logs, { ...undated, date, startedOn: undated.startedOn && undated.startedOn > date ? undefined : undated.startedOn }) : [reading(c, { date }), ...s.logs];
  if (e.shelf === "reading" || e.shelf === "want") return settle(touch({ ...s, logs }, c, { readBefore: true }));
  return settle(touch({ ...s, logs }, c, { shelf: "read" }));
}
/** Change or take off ("") the day a reading ended. The book stays Read. */
export function setDate(s: BookState, c: Step, id: string, date: string): BookState {
  const logs = s.logs.flatMap((l) => {
    if (l.id !== id) return [l];
    if (!date && !l.review) return [];
    return [{ ...l, date, startedOn: date && l.startedOn && l.startedOn > date ? undefined : l.startedOn, reread: undefined }];
  });
  return settle(touch({ ...s, logs }, c, {}));
}

export const editSession = (s: BookState, c: Step, id: string, p: Pick<Session, "pages" | "minutes">) =>
  settle(touch(s, c, { sessions: (s.entry?.sessions ?? []).flatMap((x) => (x.id !== id ? [x] : p.pages || p.minutes ? [{ ...x, ...p }] : [])) }));
export const editNote = (s: BookState, c: Step, id: string, text: string) =>
  settle(touch(s, c, { notes: (s.entry?.notes ?? []).flatMap((x) => (x.id !== id ? [x] : text.trim() ? [{ ...x, text: text.trim() }] : [])) }));
/** "Still reading": the clock starts again. */
export const keep = (s: BookState, c: Step) => (s.entry?.shelf === "reading" ? touch(s, c, { progressAt: c.now }) : start(s, c));

const isTime = (n?: number) => typeof n === "number" && n > 1e12;
/** When progress last moved: progressAt, else the newest session, else the last change. */
export function lastProgress(e: Entry, now = Date.now()): number {
  if (isTime(e.progressAt)) return e.progressAt!;
  const s = Math.max(0, ...(e.sessions ?? []).map((x) => x.date));
  return s || (isTime(e.updated) ? e.updated : now);
}

/** What to save: rows that changed and rows that went. entry null = the book left my library. */
export type Change = {
  entry?: Omit<Entry, "sessions" | "notes"> | null;
  logs: MyLog[];
  sessions: Session[];
  notes: Note[];
  gone: { logs: string[]; sessions: string[]; notes: string[] };
};
type Row = { id: string };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const bare = (e?: Entry) => {
  if (!e) return null;
  const out = { ...e };
  delete out.sessions;
  delete out.notes;
  return out;
};
// Hearts and comments are other readers' doing: never part of a save.
const own = (l: MyLog): MyLog => {
  const out = { ...l };
  delete out.hearts;
  delete out.comments;
  delete out.commentsOff;
  return out;
};
function rows<T extends Row>(a: T[] = [], b: T[] = [], as: (x: T) => T = (x) => x) {
  const was = new Map(a.map((x) => [x.id, x]));
  const is = new Set(b.map((x) => x.id));
  return { set: b.filter((x) => !was.has(x.id) || !same(as(was.get(x.id)!), as(x))).map(as), gone: a.filter((x) => !is.has(x.id)).map((x) => x.id) };
}
/** The difference between two states of a book; null when there is none. */
export function difference(a: BookState, b: BookState): Change | null {
  const logs = rows(a.logs, b.logs, own);
  const sessions = rows(a.entry?.sessions, b.entry?.sessions);
  const notes = rows(a.entry?.notes, b.entry?.notes);
  const moved = !same(bare(a.entry), bare(b.entry));
  const gone = { logs: logs.gone, sessions: sessions.gone, notes: notes.gone };
  if (!moved && ![logs, sessions, notes].some((x) => x.set.length || x.gone.length)) return null;
  return { ...(moved ? { entry: bare(b.entry) } : {}), logs: logs.set, sessions: sessions.set, notes: notes.set, gone };
}

/** Change or take off ("") the day a reading began. */
export const setStarted = (s: BookState, c: Step, id: string, day: string): BookState =>
  settle(touch({ ...s, logs: s.logs.map((l) => (l.id === id ? { ...l, startedOn: !day || (l.date && day > l.date) ? undefined : day } : l)) }, c, {}));

/** One line of the diary. */
export type DiaryLine = {
  key: string;
  bookId: string;
  /** The row it stands for: a reading, a day's pages or a note. */
  id: string;
  kind: "started" | "pages" | "note" | "finished" | "stopped";
  /** YYYY-MM-DD. */
  day: string;
  at: number;
  pages?: number;
  minutes?: number;
  text?: string;
  page?: number;
  again?: boolean;
  rating?: number;
};
// On one day a book is started, read, noted on, then finished: the newest line comes first.
const ORDER = { finished: 4, stopped: 4, note: 3, pages: 2, started: 1 };

/** The diary: everything with a day, newest first. A reading with no date has no line. */
export function diaryLines(library: Record<string, Entry>, logs: MyLog[]): DiaryLine[] {
  const out: DiaryLine[] = [];
  for (const [bookId, e] of Object.entries(library)) {
    for (const x of e.sessions ?? []) out.push({ key: x.id, id: x.id, bookId, kind: "pages", day: dayKey(x.date), at: x.date, pages: x.pages, minutes: x.minutes });
    for (const x of e.notes ?? []) out.push({ key: x.id, id: x.id, bookId, kind: "note", day: dayKey(x.date), at: x.date, text: x.text, page: x.page });
  }
  for (const l of logs) {
    const one = { id: l.id, bookId: l.bookId, at: l.created, again: l.reread };
    if (l.startedOn) out.push({ ...one, key: `${l.id}-s`, kind: "started", day: l.startedOn });
    if (l.date) out.push({ ...one, key: `${l.id}-e`, kind: l.state === "stopped" ? "stopped" : "finished", day: l.date, page: l.stoppedPage, rating: l.rating });
  }
  return out.sort((a, b) => b.day.localeCompare(a.day) || ORDER[b.kind] - ORDER[a.kind] || b.at - a.at);
}
