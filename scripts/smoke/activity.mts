#!/usr/bin/env node
// Activity › Following (src/server/reader/feed.ts) and Community's public lists against a running app with the Applink mock: order, pages
// that neither repeat nor skip, names and books sent along, and who may see what.
//
//   npm run smoke:activity [-- base URL]

import { randomUUID } from "node:crypto";
import pg from "pg";
import { databaseUrl } from "../db/migrate.mjs";
import type { ActivityItem, ActivityPage, BrowseBooks } from "@/lib/activity";
import { dayKey } from "@/lib/dates";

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
const some = ((await B("/api/browse?kind=reviews&limit=100")).json as ActivityPage).people.filter((p) => p.demo && !p.private).sort((x, y) => (y.reviews ?? 0) - (x.reviews ?? 0)).slice(0, 25);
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
const seen = new Set(all.map((i) => i.id));
const tabs = await Promise.all(some.flatMap((p) => ["diary", "reviews", "highlights", "shelves"].map(async (list) => ((await B(`/api/readers/${p.handle}/items?list=${list}&limit=100`)).json as ActivityPage).items)));
const lost = tabs.flat().filter((x) => !seen.has(x.id) && !(x.kind === "shelf" && !x.shelf.bookIds.length));
expect("nothing the readers show publicly is missing", !lost.length, lost);
expect("one large page is the same list", (await feed(B, "limit=100")).items.map((i) => i.id).join() === all.slice(0, 100).map((i) => i.id).join());
expect("a broken cursor is the first page", (await feed(B, "before=x_y")).items[0]?.id === all[0]?.id);

// ── Community › Reviews and Highlights: the same pages for everyone's (src/server/reader/browse.ts) ──
async function walk(call: Call, q: string) {
  const out: ActivityItem[] = [];
  let from: string | null = "";
  for (let i = 0; from !== null && i < 80; i++) {
    const page = (await call(`/api/browse?${q}&limit=15${from ? `&before=${from}` : ""}`)).json as ActivityPage;
    out.push(...page.items);
    from = page.next;
  }
  return out;
}
const HEARTS = (i: ActivityItem) => (i.kind === "log" ? i.log.hearts! : i.kind === "highlight" ? i.highlight.hearts : 0);
const score = (i: ActivityItem) => HEARTS(i) * (Date.now() - i.at <= 30 * 86_400_000 ? 4 : 1);
const same = (x: { id: string }[], y: { id: string }[]) => x.map((i) => i.id).sort().join() === y.map((i) => i.id).sort().join();
const [popular, recent, marked, theirs, g] = await Promise.all([walk(B, "kind=reviews"), walk(B, "kind=reviews&sort=recent"), walk(B, "kind=highlights"), walk(B, "kind=reviews&who=following"), walk(guest, "kind=reviews")]);
// What should be there is asked of the database.
const db = new pg.Client({ connectionString: databaseUrl() });
await db.connect();
const visible = async (table: string, where: string) =>
  (await db.query(`SELECT x.* FROM ${table} x JOIN identity.app_user u ON u.id = x.user_id AND u.deleted_at IS NULL JOIN identity.app_user me ON me.handle = $1
    WHERE ${where} AND x.deleted_at IS NULL AND x.hidden_at IS NULL AND social.can_view(me.id, x.user_id)`, [b.handle])).rows as { id: string; video_id?: string }[];
// Books kept out of Discover are in no list for everyone (D-135).
const reviews = await visible("library.log", "x.review IS NOT NULL AND x.user_id <> me.id AND NOT EXISTS (SELECT 1 FROM catalog.work w WHERE w.id = x.work_id AND w.quiet)");
const highlights = await visible("library.highlight", "x.visibility = 'public'");
expect("reviews: all of them, none twice, in either order", same(popular, reviews) && same(recent, reviews), [popular.length, recent.length, reviews.length]);
expect("popular first, then newest", popular.every((x, i) => !i || score(popular[i - 1]) >= score(x)) && recent.every((x, i) => !i || recent[i - 1].at >= x.at));
expect("highlights: all of them", same(marked, highlights), [marked.length, highlights.length]);
expect("following: only theirs", theirs.length > 0 && theirs.every((i) => i.kind === "log" && handles.has(i.log.handle)));
expect("signed out: public readers' only", g.length > 0 && !g.some((i) => i.id === R), g.length);
expect("blocked: not in the list", !popular.some((i) => i.id === R) && !marked.some((i) => i.id === H));
const own = await walk(A, "kind=highlights&sort=recent");
expect("my own highlight is mine; my private one is not in", own.some((i) => i.id === H && i.kind === "highlight" && i.highlight.handle === "me") && !own.some((i) => i.id === P));
const shelf = (await B("/api/browse/books?kind=reviews")).json as BrowseBooks;
const [top, n] = shelf.counts[0];
expect("book filter: the count is the number shown", (await walk(B, `kind=reviews&book=${top}`)).length === n && shelf.books.some((x) => x.id === top), [top, n]);
const films = await walk(B, "kind=reviews&video=1");
expect("video filter", films.length === reviews.filter((l) => l.video_id).length && films.every((i) => i.kind === "log" && i.log.videoId), films.length);
const one = async (call: Call, x: string) => ((await call(`/api/highlights/${x}`)).json as ActivityPage).items.length;
expect("one highlight: mine even when private, not a blocked reader's, nor someone's private one", (await one(A, P)) === 1 && (await one(B, H)) === 0 && (await one(guest, P)) === 0 && (await one(guest, marked[0].id)) === 1);
const odd = await Promise.all(["kind=reviews&book=x", "kind=reviews&before=1_2_3", "kind=x&sort=y&limit=-4", "kind=reviews&who=following&before=9999999999999_1_" + HIMU + "_1"].map((q) => guest(`/api/browse?${q}`)));
expect("odd queries are answered", odd.every((r) => r.status === 200), odd.map((r) => r.status));

// Test readers would crowd out the demo ones.
await db.query("DELETE FROM identity.app_user WHERE handle = ANY($1::citext[]) AND display_name LIKE 'Smoke activity %'", [[a.handle, b.handle]]);
await db.end();
console.log(failures ? `\n${failures} failed` : "\nAll good");
process.exit(failures ? 1 : 0);
