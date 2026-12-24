#!/usr/bin/env node
// A YouTube video on a review (D-079) against a running app with the Applink mock: the link parser, the
// new-account rule, adding, changing and taking off a video, and who may see it. Run with tsx (it reads
// src/lib/youtube.ts). Ages its own test account in the local database.
//
//   npx tsx scripts/smoke/video.mjs [base URL]

import { randomUUID } from "node:crypto";
import pg from "pg";
import { databaseUrl, loadEnv } from "../db/migrate.mjs";
import { youtubeId } from "../../src/lib/youtube.ts";

const BASE = process.argv[2] ?? "http://localhost:3000";
const ORIGIN = new URL(BASE).origin;
if (!["localhost", "127.0.0.1"].includes(new URL(BASE).hostname)) throw new Error("Local app only: this changes a test account in the database.");
let failures = 0;
function expect(name, ok, detail = "") {
  console.log(`${ok ? "✓" : "✗"} ${name}${ok ? "" : `  ${JSON.stringify(detail)?.slice(0, 400)}`}`);
  if (!ok) failures++;
}

// The parser.
const V = "dQw4w9WgXcQ";
const good = [
  `https://www.youtube.com/watch?v=${V}`,
  `https://www.youtube.com/watch?app=desktop&v=${V}&t=42s&list=PL123&pp=abc`,
  `http://youtube.com/watch?v=${V}#t=10`,
  `https://m.youtube.com/watch?v=${V}`,
  `https://music.youtube.com/watch?v=${V}&si=x`,
  `https://youtu.be/${V}?si=AbC&t=3`,
  `youtu.be/${V}`,
  `https://www.youtube.com/shorts/${V}?feature=share`,
  `https://www.youtube.com/live/${V}?si=x`,
  `https://www.youtube.com/embed/${V}`,
  `https://www.youtube-nocookie.com/embed/${V}?rel=0`,
  `  HTTPS://WWW.YOUTUBE.COM/watch?v=${V}  `,
  `দেখুন https://youtu.be/${V} দারুণ`,
];
for (const g of good) expect(`link: ${g.trim()}`, youtubeId(g) === V, youtubeId(g));
const bad = [
  "", "hello", V, "https://vimeo.com/123", "https://www.youtube.com/@TEDEd", "https://www.youtube.com/playlist?list=PL123",
  "https://www.youtube.com/watch?v=short", `https://www.youtube.com/watch?v=${V}x`, `https://youtube.com.evil.example/watch?v=${V}`,
  `https://evil.example/youtube.com/watch?v=${V}`, `https://youtube.com@evil.example/watch?v=${V}`, `javascript:alert("youtube.com/watch?v=${V}")`,
  "https://www.youtube.com/embed/videoseries?list=PL1", "https://www.youtube.com/embed/live_stream?channel=x", 'https://youtu.be/"><script>a',
];
for (const b of bad) expect(`not a video: ${b || "(empty)"}`, youtubeId(b) === null, youtubeId(b));

function reader() {
  const cookies = {};
  return async function call(path, body, method = body === undefined ? "GET" : "POST", origin = ORIGIN) {
    const headers = { Cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join("; "), Origin: origin };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const [k, v] = c.split(";")[0].split("=");
      if (v) cookies[k] = v;
      else delete cookies[k];
    }
    const json = (res.headers.get("content-type") ?? "").includes("json") ? await res.json().catch(() => null) : null;
    return { status: res.status, json, headers: res.headers };
  };
}
async function join(call, name) {
  await call("/api/auth/otp/request", { phone: `019${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`, consent: true });
  await call("/api/auth/otp/verify", { otp: "123456" });
  return (await call("/api/auth/profile", { name, password: "smoke-pass-1" })).json?.user;
}

const [A, B, guest] = [reader(), reader(), reader()];
const a = await join(A, "Video A");
const b = await join(B, "Video B");
expect("two test readers", a?.handle && b?.handle, { a, b });
const seen = async (call, id) => (await call("/api/readers")).json?.logs.find((l) => l.id === id);
const mine = async (id) => (await A("/api/me/state")).json?.logs.find((l) => l.id === id);
const books = [...new Set((await guest("/api/readers")).json.logs.filter((l) => l.review).map((l) => l.bookId))].slice(0, 4);
// One review per book: each call saves that same review.
const id = randomUUID();
const log = (extra = {}, call = A, origin) =>
  call(`/api/me/library/${books[0]}`, { entry: { shelf: "read", page: 0, rating: 4 }, logs: [{ id, review: "ভালো লেগেছে।", date: "", ...extra }] }, "PUT", origin);

loadEnv();
const client = new pg.Client({ connectionString: databaseUrl() });
await client.connect();
const age = (days) => client.query("UPDATE identity.app_user SET created_at = now() - make_interval(days => $2) WHERE handle = $1 AND NOT is_demo", [a.handle, days]);

// New accounts.
let r = await log({ videoId: V });
expect("new account: refused, with the rule", r.status === 403 && /7 days.*3 books/.test(r.json.error), r);
expect("… and nothing was saved", !(await mine(id)));
await A(`/api/me/library/${books[1]}`, { entry: { shelf: "read", page: 0 } }, "PUT");
await age(8);
expect("8 days but 1 book: refused", (await log({ videoId: V })).status === 403);
r = await log();
expect("a review without a video is fine", r.status === 200, r);
await A(`/api/me/library/${books[2]}`, { entry: { shelf: "read", page: 0 } }, "PUT");
await age(6);
expect("3 books but 6 days: refused, also on an old review", (await log({ videoId: V })).status === 403);
await age(8);

// Adding, changing, taking off.
r = await log({ videoId: V, spoiler: true });
expect("8 days and 3 books: saved", r.status === 200, r);
expect("mine has it", (await mine(id))?.videoId === V);
expect("a signed-out visitor has it, still marked spoiler", (await seen(guest, id))?.videoId === V && (await seen(guest, id)).spoiler === true);
const patch = (v, call = A, origin) => log({ videoId: v, spoiler: true }, call, origin);
const link = `https://youtu.be/${V}`;
r = await patch(link);
expect("a link is refused and not repeated", r.status === 400 && !JSON.stringify(r.json).includes("youtu.be"), r);
for (const v of ["short", 'x"><script>', 12345678901, ["dQw4w9WgXcQ"], {}, "videoseries"]) expect(`refused: ${JSON.stringify(v)}`, (await patch(v)).status === 400);
expect("a video without text is refused", (await log({ videoId: V, review: "" })).status === 400);
expect("someone else's review: refused", [403, 404].includes((await patch("oe64p-QzhNE", B)).status));
expect("signed out: refused", (await patch("oe64p-QzhNE", guest)).status === 401);
expect("from another site: refused", (await patch("oe64p-QzhNE", A, "https://evil.example")).status === 403);
expect("change it", (await patch("oe64p-QzhNE")).status === 200 && (await seen(guest, id))?.videoId === "oe64p-QzhNE");

// Private and blocked.
await A("/api/auth/profile", { isPrivate: true }, "PATCH");
expect("private: others don't get it", !(await seen(guest, id)) && !(await seen(B, id)));
await A("/api/auth/profile", { isPrivate: false }, "PATCH");
expect("public again", (await seen(B, id))?.videoId === "oe64p-QzhNE");
await client.query("INSERT INTO social.block (blocker_id, blocked_id) SELECT a.id, b.id FROM identity.app_user a, identity.app_user b WHERE a.handle = $1 AND b.handle = $2", [a.handle, b.handle]);
expect("blocked: not there", !(await seen(B, id)));

await age(1);
expect("taking it off is always allowed", (await patch(null)).status === 200 && (await mine(id)).videoId === undefined && (await mine(id)).review);

const csp = (await guest("/reviews")).headers.get("content-security-policy") ?? "";
expect("only the no-cookie player may be framed", /(^|; )frame-src https:\/\/www\.youtube-nocookie\.com(;|$)/.test(csp), csp);

for (const b of books.slice(0, 3)) await A(`/api/me/library/${b}`, { entry: null, gone: { logs: [id] } }, "PUT");
await client.end();
console.log(failures ? `\n${failures} failed` : "\nall passed");
process.exit(failures ? 1 : 0);
