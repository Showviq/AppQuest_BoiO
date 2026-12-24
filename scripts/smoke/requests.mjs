#!/usr/bin/env node
// A writer's searchable list, and requests to add a book (D-088), against a running local app with the
// Applink mock. Posts and ownership are put straight in the local database and removed at the end.
//
//   node scripts/smoke/requests.mjs [base URL]

import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import pg from "pg";
import { databaseUrl, loadEnv } from "../db/migrate.mjs";

const BASE = process.argv[2] ?? "http://localhost:3000";
const ORIGIN = new URL(BASE).origin;
if (!["localhost", "127.0.0.1"].includes(new URL(BASE).hostname)) throw new Error("Local app only: this gives a test account an author page.");
loadEnv();
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(databaseUrl())) throw new Error("Local database only.");
const db = new pg.Client({ connectionString: databaseUrl() });
await db.connect();
let failures = 0;

function reader() {
  const cookies = {};
  return async function call(path, body, { method = body === undefined ? "GET" : "POST", origin = ORIGIN } = {}) {
    const headers = { Cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join("; "), Origin: origin };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const [k, v] = c.split(";")[0].split("=");
      if (v) cookies[k] = v;
      else delete cookies[k];
    }
    const type = res.headers.get("content-type") ?? "";
    return { status: res.status, json: type.includes("json") ? await res.json().catch(() => null) : null, text: type.includes("html") ? await res.text() : "" };
  };
}
function expect(name, ok, detail = "") {
  console.log(`${ok ? "✓" : "✗"} ${name}${ok ? "" : `  ${JSON.stringify(detail)?.slice(0, 400)}`}`);
  if (!ok) failures++;
}
async function join(call, name) {
  await call("/api/auth/otp/request", { phone: `019${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`, consent: true });
  await call("/api/auth/otp/verify", { otp: "123456" });
  return (await call("/api/auth/profile", { name, password: "smoke-pass-1" })).json?.user;
}

const [A, B, guest] = [reader(), reader(), reader()];
const [a, b] = [await join(A, "Smoke Library"), await join(B, "Smoke Asker")];
if (!a || !b) throw new Error("Could not make test accounts (OTP limit?)");
const person = (await db.query(`SELECT p.id, coalesce(p.name_bn, p.name_rom) AS name FROM catalog.person p WHERE p.died IS NULL AND NOT EXISTS (SELECT 1 FROM catalog.owner o WHERE o.entity_id = p.id) ORDER BY md5(p.id::text) LIMIT 1`)).rows[0];
const known = (await db.query(`SELECT e.isbn13 FROM catalog.edition e JOIN catalog.work w ON w.id = e.work_id WHERE e.isbn13 IS NOT NULL AND w.visibility IS DISTINCT FROM 'hidden' LIMIT 1`)).rows[0].isbn13;
// The smallest WebP, as the cropper would send one.
const cover = "data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA";

try {
  // ── the list ──
  const add = (title, form, written, body = "এক দুই") =>
    db.query(`INSERT INTO community.author_post (id, user_id, kind, form, title, body, written_on) VALUES ($1, $2, 'piece', $3, $4, $5, $6)`, [randomUUID(), a.id, form, title, body, written]);
  for (let i = 1; i <= 22; i++) await add(`কবিতা ${i}`, "poem", `2025-03-${String(i).padStart(2, "0")}`);
  await add("নদীর গল্প", "story", "2026-05-09", "মাঝি আর ১০০% স্রোত");
  await add("একটি প্রবন্ধ", "essay", "2026-06-01");
  const list = async (q = "", call = guest) => (await call(`/api/posts/library?by=${a.handle}${q}`)).json;
  let r = await list();
  expect("everything, twenty at a time, newest first", r.total === 24 && r.posts.length === 20 && r.more && r.posts[0].title === "একটি প্রবন্ধ", r);
  expect("counts by type and the years", r.all === 24 && r.types.poem === 22 && r.types.story === 1 && r.years.join() === "2026,2025", r);
  const next = await list("&offset=20");
  expect("the next page, no piece twice", next.posts.length === 4 && !next.more && !next.posts.some((p) => r.posts.some((x) => x.id === p.id)), next);
  expect("by type", (await list("&type=story")).total === 1);
  expect("by year and month", (await list("&year=2026")).total === 2 && (await list("&year=2026&month=6")).total === 1);
  expect("by words in the text", (await list(`&q=${encodeURIComponent("স্রোত মাঝি")}`)).total === 1);
  expect("% is a character, not a wildcard", (await list(`&q=${encodeURIComponent("%")}`)).total === 1);
  expect("nothing found keeps the counts", ((x) => x.total === 0 && x.all === 24)(await list("&q=zzzz")));
  expect("oldest first", (await list("&sort=oldest")).posts[0].title === "কবিতা 1");
  await db.query(`UPDATE identity.app_user SET is_private = true WHERE id = $1`, [a.id]);
  expect("a private writer's list is empty for others, whole for them", (await list()).all === 0 && (await list("", A)).all === 24);

  // ── requests ──
  const ask = (call, body, opt) => call("/api/catalog/book-request", body, opt);
  const BOOK = { title: `Smoke Book ${b.handle}`, author: "Smoke Author", publisher: "Smoke Prokashoni" };
  expect("signed out: refused", (await ask(guest, BOOK)).status === 401);
  expect("another site: refused", (await ask(B, BOOK, { method: "POST", origin: "https://evil.example" })).status === 403);
  expect("a reader needs the title, author and publisher", (await ask(B, { ...BOOK, title: " " })).status === 400 && (await ask(B, { ...BOOK, author: "" })).status === 400 && (await ask(B, { ...BOOK, publisher: "" })).status === 400);
  expect("a wrong ISBN is refused", (await ask(B, { ...BOOK, isbn: "9789840000001" })).status === 400);
  expect("a file that is no picture is refused", (await ask(B, { ...BOOK, cover: `data:image/webp;base64,${Buffer.from("<svg/>").toString("base64")}` })).status === 415);
  r = await ask(B, { ...BOOK, isbn: known });
  expect("an ISBN we have leads to the book", r.status === 200 && r.json.exists?.slug, r);
  r = await ask(B, { ...BOOK, cover, info: "২০১৯" });
  expect("a reader asks without an ISBN", r.status === 200 && r.json.ok, r);
  expect("once per book", (await ask(B, BOOK)).status === 409);
  r = (await B("/api/catalog/book-request")).json.requests;
  expect("it shows in their requests, pending", r.length === 1 && r[0].title === BOOK.title && r[0].status === "open", r);
  const key = (await db.query(`SELECT data->>'cover' AS k FROM catalog.suggestion WHERE reporter_id = $1`, [b.id])).rows[0].k;
  const url = `/api/catalog/book-request/cover/${key}`;
  expect("the cover: for who sent it, nobody else", (await B(url)).status === 200 && (await A(url)).status === 404 && (await guest(url)).status === 404);
  expect("someone else's page: refused", (await ask(A, { ...BOOK, page: person.id, isbn: "9780306406157", cover })).status === 403);
  await db.query(`INSERT INTO catalog.owner (user_id, entity_type, entity_id, verified_by) VALUES ($1, 'person', $2, 'smoke')`, [a.id, person.id]);
  const mine = { title: `Smoke Own ${a.handle}`, publisher: "Smoke Prokashoni", author: "Not Me", page: person.id };
  expect("an author needs the ISBN and the cover", (await ask(A, { ...mine, cover })).status === 400 && (await ask(A, { ...mine, isbn: "9780306406157" })).status === 400);
  r = await ask(A, { ...mine, title: `Smoke Old ${a.handle}`, noIsbn: true, cover });
  expect("or says that it has none", r.status === 200 && r.json.ok, r);
  r = await ask(A, { ...mine, isbn: "০-৩০৬-৪০৬১৫-২", cover });
  const row = (await db.query(`SELECT entity_id, reason, data FROM catalog.suggestion WHERE reporter_id = $1 AND data->>'title' LIKE 'Smoke Own%'`, [a.id])).rows[0];
  expect("an author's own name comes from the page, an ISBN-10 in Bangla digits is kept as 13", r.status === 200 && row?.data.author === person.name && row.data.isbn === "9780306406157" && row.entity_id === person.id, { r, row });

  // ── staff ──
  await db.query(`INSERT INTO identity.user_role (user_id, role) VALUES ($1, 'admin')`, [a.id]).catch((e) => expect("staff role", false, e.message));
  const id = (await db.query(`SELECT id FROM catalog.suggestion WHERE reporter_id = $1`, [b.id])).rows[0].id;
  r = await A("/staff/review?kind=user_report&status=open");
  expect("staff see the request with its cover", r.status === 200 && (r.text.includes(key) || r.text.includes(BOOK.title)), r.status);
  r = await A("/api/admin/catalog/decide", { ref: `suggestion:${id}`, action: "approve", note: "added" });
  expect("staff close it", r.status === 200, r);
  r = (await B("/api/catalog/book-request")).json.requests[0];
  expect("the reader sees the answer", r.status === "accepted" && r.decisionNote === "added", r);
} finally {
  const ids = [a.id, b.id];
  const { rows } = await db.query(`DELETE FROM catalog.suggestion WHERE reporter_id = ANY($1::text[]) RETURNING data->>'cover' AS k`, [ids]).catch(() => db.query(`DELETE FROM catalog.suggestion WHERE reporter_id::text = ANY($1::text[]) RETURNING data->>'cover' AS k`, [ids]));
  for (const { k } of rows) if (k) await rm(`.data/request-covers/${k}`, { force: true });
  await db.query(`DELETE FROM catalog.owner WHERE user_id::text = ANY($1::text[]) AND verified_by = 'smoke'`, [ids]);
  await db.query(`DELETE FROM identity.user_role WHERE user_id::text = ANY($1::text[])`, [ids]);
  await db.query(`DELETE FROM community.author_post WHERE user_id::text = ANY($1::text[])`, [ids]);
  await db.end();
}
console.log(failures ? `\n${failures} failed` : "\nAll passed");
process.exit(failures ? 1 : 0);
