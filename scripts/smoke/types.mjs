#!/usr/bin/env node
// What readers can do with each book type (lib/book-types.ts, D-121), against a running app with the Applink mock:
// a sacred text is logged in private and takes no stars, review or highlight; a study book takes highlights only; and
// a book whose type changed after readers used it still saves, with its old stars and review kept but out of sight.
//
//   node scripts/smoke/types.mjs <base URL> <scripture work id> <study work id> [database URL]
//
// With a database URL (a throwaway copy: this changes a book's type for a moment) the last part runs too.

import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import pg from "pg";

const [BASE = "http://localhost:3000", SCRIPTURE, STUDY, DATABASE] = process.argv.slice(2);
if (!SCRIPTURE || !STUDY) throw new Error("Give a scripture and a study work id.");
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
const a = await join(A, "Smoke types A");
await join(B, "Smoke types B");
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

// ── sacred text
let r = await save(SCRIPTURE, { entry: entry({ owned: true, favourite: true }), logs: [finished()] });
expect("scripture: a finished reading is saved", r.status === 200, r);
let m = await mine(SCRIPTURE);
expect("scripture: its reader sees it", m.entry?.shelf === "read" && m.logs.length === 1, m);
expect("scripture: stars refused", (await save(SCRIPTURE, { entry: entry({ rating: 4 }) })).status === 400);
expect("scripture: a review refused", (await save(SCRIPTURE, { logs: [finished({ review: "Fine." })] })).status === 400);
expect("scripture: a highlight refused", (await highlight(SCRIPTURE)).status === 400);
let s = await seen(SCRIPTURE);
expect(`scripture: nobody else sees it was read, owned or a favourite (${s.ok} lists asked)`, s.where.length === 0 && s.ok === 8, s);
r = await B(`/api/books/${SCRIPTURE}/readers`);
expect("scripture: its page's readers list does not name them", !JSON.stringify(r.json ?? "").includes(a.handle), r);

// on a public shelf: its owner sees it, nobody else does, not even its note or that it is the cover book
const [mixed, only] = [randomUUID(), randomUUID()];
const word = `Smokeshelf${mixed.slice(0, 6)}`;
const shelf = (id, name, bookIds) => A(`/api/me/shelves/${id}`, { name, isPublic: true, bookIds, coverBookId: SCRIPTURE, notes: { [SCRIPTURE]: "my quiet note" } }, "PUT");
expect("shelf: a sacred text can be shelved", (await shelf(mixed, `${word} mixed`, [SCRIPTURE, STUDY])).status === 200 && (await shelf(only, `${word} only`, [SCRIPTURE])).status === 200);
r = await A(`/api/shelves/${mixed}`);
expect("shelf: its owner sees both books", r.json?.shelf?.bookIds?.length === 2, r);
r = await B(`/api/shelves/${mixed}`);
expect("shelf: others see only the other book", r.json?.shelf?.bookIds?.length === 1 && !JSON.stringify(r.json).includes(SCRIPTURE) && !JSON.stringify(r.json).includes("quiet note"), r);
r = await B(`/api/shelves?q=${word}`);
expect("shelf: found by name, without the sacred text; one with nothing else on it is not found", JSON.stringify(r.json).includes(mixed) && !JSON.stringify(r.json).includes(only) && !JSON.stringify(r.json).includes(SCRIPTURE), r);
s = await seen(SCRIPTURE);
expect("shelf: still nowhere on their profile or in Activity", s.where.length === 0, s);

// ── the pages come from our list (lib/sacred-texts.json): nothing about a printing, and every text of the list is there
const card = (await B(`/api/books?ids=${SCRIPTURE}`)).json?.books?.[0];
expect("sacred: its card has our cover and no author, year or pages", /^\/sacred\/[a-z/-]+\.svg$/.test(card?.coverUrl) && !card.author && !card.year && !card.pages, card);
r = await B(`/api/catalog/works/${SCRIPTURE}/editions`);
expect("sacred: no editions are given out", r.status === 200 && r.json.editions.length === 0, r);
const { texts } = JSON.parse(await readFile(new URL("../../src/lib/sacred-texts.json", import.meta.url), "utf8"));
const page = await (await fetch(`${BASE}/sacred-texts`)).text();
const missing = texts.filter((t) => !page.includes(t.id) && !page.includes(`/book/${t.slug}`)).map((t) => t.slug);
expect(`sacred: all ${texts.length} texts are on the Sacred texts page`, missing.length === 0, missing);
const covers = [...new Set(texts.map((t) => (t.group === "main" ? t.slug : `plain/${t.faith}-${t.group}`)))];
const lost = (await Promise.all(covers.map(async (c) => ((await fetch(`${BASE}/sacred/${c}.svg`)).ok ? [] : [c])))).flat();
expect(`sacred: its ${covers.length} covers are there`, lost.length === 0, lost);

// ── study book
r = await save(STUDY, { entry: entry(), logs: [finished()] });
expect("study: a finished reading is saved", r.status === 200, r);
expect("study: stars refused", (await save(STUDY, { entry: entry({ rating: 4 }) })).status === 400);
expect("study: a review refused", (await save(STUDY, { logs: [finished({ review: "Fine." })] })).status === 400);
expect("study: a highlight is saved", (await highlight(STUDY)).status === 200);
s = await seen(STUDY);
expect("study: others see it was read", s.where.some((p) => p.includes("diary")), s);

// ── the type changes after a reader used the book
if (DATABASE) {
  const pool = new pg.Pool({ connectionString: DATABASE });
  // Any plain listed book: a merged id would be saved under the book it went into.
  const BOOK = (await pool.query("SELECT work_id FROM serving.book_search WHERE visibility = 'listed' AND kind_hint IS NULL AND backed ORDER BY popularity DESC NULLS LAST LIMIT 1")).rows[0].work_id;
  const kind = (k) => pool.query("UPDATE catalog.work SET kind_hint = $2 WHERE id = $1", [BOOK, k]);
  const log = finished({ review: "Loved it." });
  await save(BOOK, { entry: entry({ rating: 4.5 }), logs: [{ ...log, rating: 4.5 }] });
  await kind("academic");
  try {
    r = await save(BOOK, { entry: entry({ rating: 4.5, owned: true }), logs: [{ ...log, rating: 4.5 }] });
    expect("changed type: the book still saves with its old stars and review", r.status === 200, r);
    r = await save(BOOK, { entry: entry({ rating: 2, owned: true }) });
    expect("changed type: new stars refused", r.status === 400, r);
    r = await save(BOOK, { entry: entry({ owned: false }) });
    m = await mine(BOOK);
    expect("changed type: what was given stays stored", r.status === 200 && m.entry?.rating === 4.5 && m.logs.some((l) => l.review === "Loved it."), { r, m });
  } finally {
    await kind(null);
    await pool.end();
  }
}

console.log(failures ? `\n${failures} failed` : "\nall passed");
process.exit(failures ? 1 : 0);
