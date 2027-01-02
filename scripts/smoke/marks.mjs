#!/usr/bin/env node
// Books that are not for everybody (docs/app/safety.md "Who sees whom", D-135), against a running app with the Applink mock:
// a controversial book and a sacred text are read in private and stay out of groups and threads; a book out of
// Discover is in no list for everyone; a hidden one is only its old reader's. The word for the mark never leaves the server.
//
//   node scripts/smoke/marks.mjs [base URL] [database URL]
//
// The books are found in the database, which it only reads, but for one row: the reader who had the hidden book before.

import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";
import { databaseUrl, loadEnv } from "../db/migrate.mjs";

const words = JSON.parse(readFileSync(new URL("../../src/server/catalog/theme-words.json", import.meta.url), "utf8"));
const NAMES_THEME = `concat_ws(' ', b.title, b.title_rom) ~* '(^|[^[:alpha:]])((${words.starts.join("|")})|(${words.words.join("|")})($|[^[:alpha:]]))|${words.bangla.join("|")}'`;

loadEnv();
const [BASE = "http://localhost:3000", DATABASE = databaseUrl()] = process.argv.slice(2);
if (!/@(127\.0\.0\.1|localhost)[:/]/.test(DATABASE)) throw new Error("Only against the database on this PC.");
const pool = new pg.Pool({ connectionString: DATABASE });
const pick = async (where) => (await pool.query(`SELECT b.work_id AS id FROM serving.book_search b JOIN catalog.work w ON w.id = b.work_id AND w.kind_hint IS NOT DISTINCT FROM b.kind_hint WHERE ${where} ORDER BY b.popularity DESC NULLS LAST, b.work_id LIMIT 1`)).rows[0]?.id;
const [MARKED, SACRED, QUIET, HIDDEN, PLAIN] = await Promise.all([
  pick("b.kind_hint = 'controversial' AND b.visibility = 'unlisted' AND b.author_ids IS NOT NULL AND length(b.title) > 12"),
  pick("b.kind_hint = 'scripture' AND b.visibility = 'listed'"),
  pick("b.quiet AND b.visibility = 'listed' AND b.kind_hint IS NULL"),
  pick("b.kind_hint = 'offensive' AND b.visibility = 'hidden'"),
  pick("b.visibility = 'listed' AND b.kind_hint IS NULL AND b.backed AND NOT b.quiet"),
]);
if (![MARKED, SACRED, QUIET, HIDDEN, PLAIN].every(Boolean)) throw new Error("The database has no book of every kind: close the catalog session first.");
let failures = 0;
const expect = (name, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${name}${ok ? "" : `  ${JSON.stringify(detail)}`}`);
  if (!ok) failures++;
};
function reader() {
  const cookies = {};
  return async (path, body, method = body === undefined ? "GET" : "POST") => {
    const headers = { Cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join("; "), Origin: new URL(BASE).origin };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
    for (const c of res.headers.getSetCookie()) {
      const [k, v] = c.split(";")[0].split("=");
      if (v) cookies[k] = v;
      else delete cookies[k];
    }
    return { status: res.status, json: await res.json().catch(() => null) };
  };
}
async function join(call, name) {
  await call("/api/auth/otp/request", { phone: `019${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`, consent: true });
  await call("/api/auth/otp/verify", { otp: "123456" });
  return (await call("/api/auth/profile", { name, password: "smoke-pass-1" })).json?.user;
}
const [A, B] = [reader(), reader()];
const a = await join(A, "Smoke marks A");
await join(B, "Smoke marks B");
const followed = await B("/api/me/follows", { action: "follow", handle: a.handle });
expect("B follows A", followed.json?.state === "following", followed);

const today = new Date().toISOString().slice(0, 10);
const save = (id, change) => A(`/api/me/library/${id}`, change, "PUT");
const entry = (more = {}) => ({ shelf: "read", page: 0, ...more });
const finished = (more = {}) => ({ id: randomUUID(), date: today, ...more });
const mine = async (id) => {
  const s = (await A("/api/me/state")).json;
  return { entry: s.library[id], logs: s.logs.filter((l) => l.bookId === id) };
};
const highlight = (id) => A(`/api/me/highlights/${randomUUID()}`, { bookId: id, text: "A short line", visibility: "public" }, "PUT");
/** Everything others can open that could name the book. */
const seen = async (id) => {
  const paths = [
    `/api/readers/${a.handle}`, `/api/readers/${a.handle}/items?list=diary&limit=100`, `/api/readers/${a.handle}/items?list=reviews&limit=100`,
    `/api/readers/${a.handle}/items?list=highlights&limit=100`, `/api/readers/${a.handle}/undated`, `/api/activity`, `/api/readers/${a.handle}/taste`, `/api/readers/match`,
  ];
  const got = await Promise.all(paths.map(async (p) => [p, await B(p)]));
  return { where: got.filter(([, r]) => JSON.stringify(r.json ?? "").includes(id)).map(([p]) => p), ok: got.filter(([, r]) => r.status === 200).length };
};

/** Neither a group, its thread, nor its next book may name it. */
async function refusedInTalk(name, id) {
  const [g, t] = [randomUUID(), randomUUID()];
  const open = await A(`/api/me/groups/${g}`, { name: `Smoke ${name}`, about: "For the test", first: { id: t, title: "Hello", body: "Hello.", bookIds: [] } }, "PUT");
  expect(`${name}: a group to try in`, open.status === 200, open);
  const tries = (book) => [
    () => A(`/api/me/threads/${randomUUID()}`, { groupId: g, title: "On it", body: "x", bookIds: [book] }, "PUT"),
    () => A(`/api/me/groups/${g}/suggestions`, { action: "suggest", workId: book }),
    () => A(`/api/me/groups/${g}/reading`, { action: "start", workId: book, starts: today, parts: [{ label: "1", due: today }] }),
  ];
  const said = (r) => r.status === 400 && /can't be added/.test(r.json?.error ?? "");
  const [thread, suggestion, reading] = tries(id);
  const no = [await thread(), await suggestion(), await reading()];
  expect(`${name}: refused in a thread, a suggestion and a reading`, no.every(said), no);
  const [plainThread, plainSuggestion] = tries(PLAIN);
  const yes = [await plainThread(), await plainSuggestion()];
  expect(`${name}: a book read in the open is fine there`, yes.every((r) => r.status === 200), yes);
  return g;
}

// ── controversial: as private as a sacred text, with stars for oneself
let r = await save(MARKED, { entry: entry({ rating: 2, owned: true, favourite: true }), logs: [finished()], notes: [{ id: randomUUID(), text: "For myself.", date: Date.now() }] });
let m = await mine(MARKED);
expect("controversial: reading, own stars and a diary note are saved", r.status === 200 && m.entry?.rating === 2 && m.logs.length === 1 && JSON.stringify(m.entry).includes("For myself."), { r, m });
expect("controversial: a review refused", (await save(MARKED, { logs: [finished({ review: "Fine." })] })).status === 400);
expect("controversial: a highlight refused", (await highlight(MARKED)).status === 400);
let s = await seen(MARKED);
expect(`controversial: nobody else sees it (${s.ok} lists asked)`, s.where.length === 0 && s.ok === 8, s);
r = await B(`/api/books/${MARKED}/readers`);
expect("controversial: its page does not name its readers", !JSON.stringify(r.json ?? "").includes(a.handle), r);
const shelf = randomUUID();
await A(`/api/me/shelves/${shelf}`, { name: "Smoke marks", isPublic: true, bookIds: [MARKED, PLAIN], notes: { [MARKED]: "my own note" } }, "PUT");
r = await B(`/api/shelves/${shelf}`);
expect("controversial: on a public shelf only its owner sees it", r.json?.shelf?.bookIds?.length === 1 && !/my own note/.test(JSON.stringify(r.json)) && (await A(`/api/shelves/${shelf}`)).json?.shelf?.bookIds?.length === 2, r);
const html = await (await fetch(`${BASE}/book/${MARKED}`)).text();
const card = JSON.stringify((await B(`/api/books?ids=${MARKED}`)).json);
expect("controversial: its page opens and its card comes", html.includes(MARKED) && card.includes(MARKED), card);
expect("controversial: neither says the word", !/\\?"controversial\\?"/i.test(html + card));
const group = await refusedInTalk("controversial", MARKED);
await refusedInTalk("sacred", SACRED);

// ── search: by the exact title only, and not at all when the title names the theme (D-137)
const titled = async (where) => (await pool.query(`SELECT b.work_id AS id, b.title FROM serving.book_search b WHERE b.kind_hint = 'controversial' AND b.visibility = 'unlisted' AND b.title ~ '^[A-Za-z]+ .*[a-z]{4,}$' AND ${where} ORDER BY length(b.title) DESC, b.work_id LIMIT 3`)).rows;
const finds = async ({ id }, q) => JSON.stringify((await B(`/api/catalog/works?q=${encodeURIComponent(q)}`)).json ?? "").includes(id);
for (const w of await titled(`NOT ${NAMES_THEME}`)) expect("controversial: found by its exact title, not by a part of it", (await finds(w, w.title)) && !(await finds(w, w.title.split(" ").slice(0, -1).join(" "))), w);
for (const w of await titled(NAMES_THEME)) expect("controversial: a title that names the theme is not found", !(await finds(w, w.title)), w);

// ── reports have a reason for it
for (const [i, reason] of ["religion", "nonsense"].entries()) {
  r = await B("/api/me/reports", { type: "group", id: group, reason });
  expect(`report: "${reason}" is ${i ? "refused" : "taken"}`, r.status === (i ? 400 : 200), r);
}

// ── out of Discover: talked about as any other book, but in no list for everyone
const reviews = { [QUIET]: finished({ review: "A review to look for." }), [PLAIN]: finished({ review: "A review to look for." }) };
for (const [id, log] of Object.entries(reviews)) await save(id, { entry: entry(), logs: [log] });
const shows = async (who, id, q = "") => JSON.stringify((await who(`/api/browse?kind=reviews&sort=recent${q}`)).json ?? "").includes(reviews[id].id);
expect("out of Discover: an ordinary book's review is in the list for everyone", await shows(B, PLAIN));
expect("out of Discover: this one's is not", !(await shows(B, QUIET)));
expect("out of Discover: its own page and a follower have it", (await shows(B, QUIET, `&book=${QUIET}`)) && (await shows(B, QUIET, "&who=following")));

// ── hidden: nobody can add it; who had it keeps it alone
expect("hidden: nobody can add it", (await save(HIDDEN, { entry: entry() })).status === 404);
const user = (await pool.query("SELECT id FROM identity.app_user WHERE handle = $1", [a.handle])).rows[0].id;
await pool.query("INSERT INTO library.entry (user_id, work_id, status) VALUES ($1, $2, 'read')", [user, HIDDEN]);
expect("hidden: who had it sees its card, others don't", JSON.stringify((await A(`/api/books?ids=${HIDDEN}`)).json).includes(HIDDEN) && !JSON.stringify((await B(`/api/books?ids=${HIDDEN}`)).json).includes(HIDDEN));
s = await seen(HIDDEN);
expect("hidden: nobody else sees it", s.where.length === 0, s);
expect("hidden: who had it can change and remove it", (await save(HIDDEN, { entry: entry({ rating: 3 }) })).status === 200 && (await save(HIDDEN, { entry: null })).status === 200 && !(await mine(HIDDEN)).entry);

// The live site has no record of a hidden book at all.
const gone = randomUUID();
await pool.query("INSERT INTO library.entry (user_id, work_id, status) VALUES ($1, $2, 'read')", [user, gone]);
s = await seen(gone);
expect("hidden, no record here: nobody else sees it, and its reader can remove it", s.where.length === 0 && (await save(gone, { entry: null })).status === 200 && (await save(gone, { entry: entry() })).status === 404, s);

await pool.end();
console.log(failures ? `\n${failures} failed` : "\nall passed");
process.exit(failures ? 1 : 0);
