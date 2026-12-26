#!/usr/bin/env node
// The reading model end to end (docs/14-reading-model.md) against a running app with the Applink mock: the
// browser's rules (lib/reading.ts) run here, their difference is saved, and what the server gives back
// must be the same state. Then what others see, and the refusals.
//
//   npm run smoke:reading [-- base URL]

import { randomUUID } from "node:crypto";
import { dayKey } from "@/lib/dates";
import type { MyState } from "@/lib/reader-data";
import { type BookState, type Step, addDate, clear, difference, finish, myReview, rate, review, start, stop, update, wantIt } from "@/lib/reading";

const BASE = process.argv[2] ?? "http://localhost:3000";
const HIMU = "40d3de0f-d406-432b-b800-a846bfc23463";
const FELUDA = "ca9f1254-cf7b-4bbd-8961-e1a1c4ea6ed6";
let failures = 0;
const expect = (name: string, ok: unknown, detail: unknown = "") => {
  console.log(`${ok ? "✓" : "✗"} ${name}${ok ? "" : `  ${JSON.stringify(detail)}`}`);
  if (!ok) failures++;
};
type Answer = { status: number; json: any }; // eslint-disable-line @typescript-eslint/no-explicit-any
function reader() {
  const cookies: Record<string, string> = {};
  return async (path: string, body?: unknown, method = body === undefined ? "GET" : "POST", origin = new URL(BASE).origin): Promise<Answer> => {
    const headers: Record<string, string> = { Cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join("; "), Origin: origin };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of res.headers.getSetCookie()) {
      const [k, v] = c.split(";")[0].split("=");
      if (v) cookies[k] = v;
      else delete cookies[k];
    }
    return { status: res.status, json: await res.json().catch(() => null) };
  };
}
type Call = ReturnType<typeof reader>;
async function join(call: Call, name: string) {
  await call("/api/auth/otp/request", { phone: `019${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`, consent: true });
  await call("/api/auth/otp/verify", { otp: "123456" });
  return (await call("/api/auth/profile", { name, password: "smoke-pass-1" })).json?.user as { handle: string };
}
const [A, B] = [reader(), reader()];
const a = await join(A, "Smoke reading A");
await join(B, "Smoke reading B");

const get = async (call: Call, id: string): Promise<BookState> => {
  const s = (await call("/api/me/state")).json as MyState;
  return { entry: s.library[id], logs: s.logs.filter((l) => l.bookId === id) };
};
const save = (call: Call, id: string, change: unknown, origin?: string) => call(`/api/me/library/${id}`, change, "PUT", origin);
type Seen = { id: string; handle: string; bookId: string; review?: string; date: string; state?: string; rating?: number };
/** What others see of A's reading of a book: "Books read" and "Reviews" together, each log once. */
const seen = async (id: string) => {
  const tabs = await Promise.all(["diary", "reviews"].map(async (list) => (await B(`/api/readers/${a.handle}/items?list=${list}&limit=100`)).json.items as { log: Seen }[]));
  return [...new Map(tabs.flat().map(({ log }) => [log.id, log])).values()].filter((l) => l.bookId === id);
};
const step = (total = 100): Step => ({ bookId: HIMU, now: Date.now(), newId: randomUUID, total });
// Same rows, whatever the order and the server's own clock.
const sorted = (s: BookState) => ({
  shelf: s.entry?.shelf, page: s.entry?.page, rating: s.entry?.rating, before: s.entry?.readBefore,
  logs: s.logs.map((l) => [l.id, l.state, l.date, l.startedOn, l.stoppedPage, l.review, l.rating, l.reread]).sort((x, y) => String(x[0]).localeCompare(String(y[0]))),
  sessions: (s.entry?.sessions ?? []).map((x) => [x.id, x.pages, x.minutes]).sort(),
  notes: (s.entry?.notes ?? []).map((x) => [x.id, x.text, x.page]).sort(),
});
let now: BookState = { logs: [] };
async function does(name: string, to: BookState) {
  const change = difference(now, to);
  const r = change ? await save(A, HIMU, change) : { status: 200, json: null };
  const back = await get(A, HIMU);
  expect(name, r.status === 200 && JSON.stringify(sorted(back)) === JSON.stringify(sorted(to)), { r, back: sorted(back), to: sorted(to) });
  now = back;
}

await does("start", start(now, step()));
expect("others see nothing of a book under way", !(await seen(HIMU)).length);
const underWay = ((await A("/api/me/state")).json.logs as { id: string; bookId: string }[]).find((l) => l.bookId === HIMU);
expect("… not by its address either, only its reader does", underWay && !(await B(`/api/reviews/${underWay.id}`)).json.items.length && (await A(`/api/reviews/${underWay.id}`)).json.items.length === 1, underWay);
await does("page, minutes and note", update(now, step(), { page: 40, minutes: 12, note: "নোট" }));
await does("a page put right", update(now, step(), { page: 30 }));
await does("review while reading", review(now, step(), { text: "মাঝপথে", rating: 3 }));
let pub = await seen(HIMU);
expect("others see it, marked still reading, without a date", pub.length === 1 && pub[0].state === "reading" && pub[0].date === "", pub);
await does("not finished", stop(now, step()));
await does("resumed", start(now, step()));
await does("finished", finish(now, step()));
pub = await seen(HIMU);
expect("others see one finished review with today's date", pub.length === 1 && !pub[0].state && pub[0].date === dayKey(), pub);
await does("stars changed on the book", rate(now, step(), 5));
expect("the review shows the new stars", (await seen(HIMU))[0].rating === 5);
await does("review edited", review(now, step(), { text: "শেষটা দারুণ", rating: 4.5 }));
const whole = now;
await does("read again", start(now, step()));
await does("on the Reading list again", wantIt(update(now, step(), { page: 5 }), step()));
await does("finished again", finish(start(now, step()), step()));
expect("two readings, one review", now.logs.length === 2 && now.logs.filter((l) => l.review).length === 1);
await does("an earlier date added", addDate(now, step(), "2015-03-01"));
const before = now;
await does("taken out of Read", clear(now, step()));
expect("others see nothing", !(await seen(HIMU)).length);
await does("Undo brings all of it back", before);
expect("… the review for others too", (await seen(HIMU)).some((l) => l.review === "শেষটা দারুণ"));

// Books read on a day nobody knows, on my profile
const undated = async (call: Call) => (await call(`/api/readers/${a.handle}/undated`)).json as { books: { bookId: string; rating?: number }[]; total: number };
expect("a dated book is not among the undated", !(await undated(B)).total);
await save(A, FELUDA, { entry: { shelf: "read", page: 0, rating: 4 } });
let u = await undated(B);
expect("read without a date: others see it, with its stars", u.total === 1 && u.books[0]?.rating === 4, u);
await save(A, FELUDA, { entry: { shelf: "reading", page: 3, readBefore: true } });
expect("… also during a re-read", (await undated(B)).total === 1);
await A("/api/auth/profile", { isPrivate: true }, "PATCH");
u = await undated(B);
expect("private: nothing for others", !u.total && !u.books.length, u);
await A("/api/auth/profile", { isPrivate: false }, "PATCH");
await save(A, FELUDA, { entry: null });
const many = [...new Set(((await B("/api/browse?kind=reviews&limit=100")).json.books as { id: string }[]).map((x) => x.id))].filter((id) => id !== HIMU).slice(0, 30);
await Promise.all(many.map((id) => save(A, id, { entry: { shelf: "read", page: 0 } })));
const [p0, p1] = await Promise.all([0, 1].map(async (n) => (await B(`/api/readers/${a.handle}/undated?page=${n}`)).json as { books: { bookId: string }[]; total: number; more: boolean }));
expect("30 of them: two pages, each book once", many.length === 30 && p0.total === 30 && p0.books.length === 24 && p0.more && p1.books.length === 6 && !p1.more && new Set([...p0.books, ...p1.books].map((b) => b.bookId)).size === 30, [p0.total, p0.books.length, p1.books.length]);

// Refusals
const one = myReview(whole.logs)!;
expect("a second review of a book: refused", (await save(A, HIMU, { logs: [{ id: randomUUID(), review: "আরেকটি", date: "" }] })).status === 409);
expect("another reader's reading: refused", (await save(B, HIMU, { logs: [{ id: one.id, review: "taken over", date: "" }] })).status === 404);
await save(B, HIMU, { gone: { logs: [one.id], notes: now.entry!.notes!.map((x) => x.id) } });
expect("… nor removed", JSON.stringify(sorted(await get(A, HIMU))) === JSON.stringify(sorted(now)));
expect("another reader's note: refused", (await save(B, HIMU, { notes: [{ id: now.entry!.notes![0].id, text: "x", date: Date.now() }] })).status === 404);
expect("a day to come: refused", (await save(A, FELUDA, { logs: [{ id: randomUUID(), date: "2099-01-01" }] })).status === 400);
expect("a day that isn't one: refused", (await save(A, FELUDA, { logs: [{ id: randomUUID(), date: "2026-02-31" }] })).status === 400);
expect("ended before it started: refused", (await save(A, FELUDA, { logs: [{ id: randomUUID(), date: "2026-01-01", startedOn: "2026-02-01" }] })).status === 400);
expect("a status that isn't one: refused", (await save(A, FELUDA, { entry: { shelf: "constructor", page: 0 } })).status === 400);
expect("nothing of the refused was saved", !(await get(A, FELUDA)).logs.length);
expect("from another site: refused", (await save(A, HIMU, { entry: null }, "https://evil.example")).status === 403);
expect("signed out: refused", (await save(reader(), HIMU, { entry: null })).status === 401);

now = await get(A, HIMU);
await does("left as it was found", { logs: [] });
console.log(failures ? `\n${failures} failed` : "\nall passed");
process.exit(failures ? 1 : 0);
