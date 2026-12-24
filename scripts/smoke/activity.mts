#!/usr/bin/env node
// Activity › Following (src/server/reader/feed.ts) against a running app with the Applink mock: order, pages
// that neither repeat nor skip, names and books sent along, and who may see what.
//
//   npm run smoke:activity [-- base URL]

import { randomUUID } from "node:crypto";
import type { ActivityItem, ActivityPage } from "@/lib/activity";
import { dayKey } from "@/lib/dates";
import type { ReaderSnapshot } from "@/lib/reader-data";

const BASE = process.argv[2] ?? "http://localhost:3000";
const HIMU = "40d3de0f-d406-432b-b800-a846bfc23463";
let failures = 0;
const expect = (name: string, ok: unknown, detail: unknown = "") => {
  console.log(`${ok ? "✓" : "✗"} ${name}${ok ? "" : `  ${JSON.stringify(detail)?.slice(0, 600)}`}`);
  if (!ok) failures++;
};
function reader() {
  const cookies: Record<string, string> = {};
  return async (path: string, body?: unknown, method = body === undefined ? "GET" : "POST") => {
    const headers: Record<string, string> = { Cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join("; "), Origin: new URL(BASE).origin };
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
const [A, B, guest] = [reader(), reader(), reader()];
const a = await join(A, "Smoke activity A");
const b = await join(B, "Smoke activity B");
const feed = async (call: Call, q = "") => (await call(`/api/activity?${q}`)).json as ActivityPage;
const follow = (call: Call, handle: string, action = "follow") => call("/api/me/follows", { handle, action });

expect("signed out: nothing", !(await feed(guest)).items.length);
expect("following nobody: nothing", !(await feed(B)).items.length);

// ── what one reader does, seen by a follower ──
await follow(B, a.handle);
const R = randomUUID(), OLD = randomUUID(), H = randomUUID(), P = randomUUID();
const day = (ago: number) => dayKey(Date.now() - ago * 86_400_000);
const entry = { shelf: "read" };
await A(`/api/me/library/${HIMU}`, { entry, logs: [{ id: OLD, date: day(400) }, { id: R, date: day(0), review: "ভালো লেগেছে", rating: 4 }] }, "PUT");
await A(`/api/me/highlights/${H}`, { bookId: HIMU, text: "একটি লাইন", spoiler: false, source: "typed", visibility: "public" }, "PUT");
await A(`/api/me/highlights/${P}`, { bookId: HIMU, text: "শুধু আমার", spoiler: false, source: "typed", visibility: "private" }, "PUT");
const got = await feed(B);
const ids = () => got.items.map((i) => i.id);
expect("review and highlight are there, newest first", ids()[0] === H && ids()[1] === R, got.items);
expect("a private highlight is not", !ids().includes(P));
const old = got.items.find((i) => i.id === OLD);
expect("a book finished long ago has its own day, not today", old && dayKey(old.at) === day(400), old);
expect("name and book come along", got.people.some((p) => p.handle === a.handle && p.name === "Smoke activity A") && got.books.some((x) => x.id === HIMU && x.title), got.people);
expect("my own doings are not in my Activity", !(await feed(A)).items.length);

await A("/api/auth/profile", { isPrivate: true }, "PATCH");
expect("private, and I am an accepted follower: still there", (await feed(B)).items.length === 3);
await follow(A, b.handle, "block");
expect("blocked: gone", !(await feed(B)).items.length);

// ── pages, over many readers ──
const snap = (await B("/api/readers")).json as ReaderSnapshot;
const by = (h: string) => snap.logs.filter((l) => l.handle === h).length;
const some = snap.people.filter((p) => p.demo && !p.private).sort((x, y) => by(y.handle) - by(x.handle)).slice(0, 25);
await Promise.all(some.map((p) => follow(B, p.handle)));
const all: ActivityItem[] = [];
let next: string | null = "";
let pages = 0;
let bare = 0;
const took: number[] = [];
while (next !== null && pages < 60) {
  const t = Date.now();
  const page: ActivityPage = await feed(B, `limit=20${next ? `&before=${next}` : ""}`);
  took.push(Date.now() - t);
  const books = new Set(page.books.map((x) => x.id));
  const people = new Set(page.people.map((x) => x.handle));
  bare += page.items.filter((i) => (i.kind === "log" && !(books.has(i.log.bookId) && people.has(i.log.handle))) || (i.kind === "highlight" && !people.has(i.highlight.handle))).length;
  all.push(...page.items);
  next = page.next;
  pages++;
}
console.log(`  ${all.length} items in ${pages} pages; ms per page: ${took.join(" ")}`);
expect("more than one page, and it ends", pages > 1 && next === null, { pages, next });
expect("nothing twice", new Set(all.map((i) => i.id)).size === all.length);
expect("newest first throughout", all.every((x, i) => !i || all[i - 1].at >= x.at));
expect("every card has its name and book", !bare, bare);
const handles = new Set(some.map((p) => p.handle));
const mine = <T extends { handle: string }>(l: T[]) => l.filter((x) => handles.has(x.handle));
const seen = new Set(all.map((i) => i.id));
const lost = [...mine(snap.logs), ...mine(snap.highlights), ...snap.shelves.filter((s) => handles.has(s.owner) && s.bookIds.length)].filter((x) => !seen.has(x.id));
expect("nothing the readers show publicly is missing", !lost.length, lost);
expect("one large page is the same list", (await feed(B, "limit=100")).items.map((i) => i.id).join() === all.slice(0, 100).map((i) => i.id).join());
expect("a broken cursor is the first page", (await feed(B, "before=x_y")).items[0]?.id === all[0]?.id);

console.log(failures ? `\n${failures} failed` : "\nAll good");
process.exit(failures ? 1 : 0);
