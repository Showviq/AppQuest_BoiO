#!/usr/bin/env node
// Author posts and pieces, and readers who write (D-027, D-059, D-080, D-086) against a running local app with the Applink mock: who may
// post, limits, edit, follow and notify, like and dislike, comments with the author's badge and pin,
// report, and who may not see (private, blocked, a revoked claim). Ownership of an author page is given
// straight in the local database (staff approve claims in the app) and taken back at the end.
//
//   node scripts/smoke/posts.mjs [base URL]

import { randomUUID } from "node:crypto";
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

const [A, B, C, guest] = [reader(), reader(), reader(), reader()];
const [a, b, c] = [await join(A, "Smoke Writer"), await join(B, "Smoke Reader"), await join(C, "Smoke Other")];
if (!a || !b || !c) throw new Error("Could not make test accounts (OTP limit?)");
// A living author with few books, so a test post never stands on a well-known page.
const person = (await db.query(`SELECT p.id FROM catalog.person p WHERE p.died IS NULL AND NOT coalesce(p.profile ? 'died', false) AND NOT EXISTS (SELECT 1 FROM catalog.owner o WHERE o.entity_id = p.id) AND EXISTS (SELECT 1 FROM catalog.contribution c WHERE c.person_id = p.id) ORDER BY md5(p.id::text) LIMIT 1`)).rows[0].id;
const book = (await db.query(`SELECT e.work_id AS id FROM catalog.contribution c JOIN catalog.edition e ON e.id = c.edition_id WHERE c.person_id = $1 LIMIT 1`, [person])).rows[0].id;
const notTheirs = (await db.query(`SELECT w.id FROM catalog.work w WHERE w.visibility IS DISTINCT FROM 'hidden' AND NOT EXISTS (SELECT 1 FROM catalog.edition e JOIN catalog.contribution c ON c.edition_id = e.id WHERE e.work_id = w.id AND c.person_id = $1) ORDER BY md5(w.id::text) LIMIT 1`, [person])).rows[0].id;

try {
  const [note, poem] = [randomUUID(), randomUUID()];
  const put = (call, id, body, opt = {}) => call(`/api/me/posts/${id}`, { personId: person, ...body }, { method: "PUT", ...opt });
  const NOTE = { kind: "note", title: "Smoke", body: "নোট", bookId: book };
  const POEM = { kind: "piece", form: "poem", title: "স্মোক", body: "এক\nদুই\n".repeat(200), written: "2026-12-01", place: "ঢাকা" };

  let r = await put(A, note, NOTE);
  expect("not the owner: refused", r.status === 403, r);
  expect("signed out: refused", (await put(guest, note, NOTE)).status === 401);

  // A reader without an author page writes pieces on their own profile, two a day.
  const own = randomUUID();
  const mine = { ...POEM, personId: undefined };
  r = await put(C, own, mine);
  expect("a reader posts a piece on their own profile", r.status === 200 && !r.json.author.personId && r.json.author.handle === c.handle, r);
  expect("but no note, excerpt or update", (await put(C, randomUUID(), { ...NOTE, personId: undefined })).status === 403 && (await put(C, randomUUID(), { kind: "update", body: "x", personId: undefined })).status === 403);
  expect("everyone sees it: by writer and among all pieces", (await guest(`/api/posts?by=${c.handle}`)).json?.posts[0]?.id === own && (await guest("/api/posts?kind=piece")).json?.posts.some((p) => p.id === own));
  expect("a second the same day, not a third", (await put(C, randomUUID(), mine)).status === 200 && (await put(C, randomUUID(), mine)).status === 429);

  await db.query(`INSERT INTO catalog.owner (entity_type, entity_id, user_id, verified_by) VALUES ('person', $1, $2, 'smoke')`, [person, a.id]);

  expect("follow the author", (await B("/api/me/author-follows", { personId: person, on: true })).status === 200 && (await B("/api/me/author-follows")).json?.authors.includes(person));
  expect("signed out can't follow", (await guest("/api/me/author-follows", { personId: person, on: true })).status === 401);
  expect("no such author", (await B("/api/me/author-follows", { personId: randomUUID(), on: true })).status === 404);

  r = await put(A, note, NOTE);
  expect("the owner posts a note with a book", r.status === 200 && r.json.book?.id === book && r.json.author.personId === person && r.json.mine, r);
  expect("from another site: refused", (await put(A, randomUUID(), NOTE, { origin: "https://evil.example" })).status === 403);
  expect("someone else can't edit it", (await put(B, note, NOTE)).status === 404);
  expect("an update over 280 is refused", (await put(A, randomUUID(), { kind: "update", body: "x".repeat(281) })).status === 400);
  expect("a poem over 600 words is refused", (await put(A, randomUUID(), { ...POEM, body: "ক ".repeat(601) })).status === 400);
  expect("a piece needs a title", (await put(A, randomUUID(), { ...POEM, title: "" })).status === 400);
  expect("a piece needs a real date, not a future one", (await put(A, randomUUID(), { ...POEM, written: "2026-02-31" })).status === 400 && (await put(A, randomUUID(), { ...POEM, written: "2999-01-01" })).status === 400);
  expect("an unknown book is refused", (await put(A, randomUUID(), { ...NOTE, bookId: randomUUID() })).status === 404);
  r = await put(A, poem, POEM);
  expect("post a poem with date and place", r.status === 200 && r.json.written === "2026-12-01" && r.json.place === "ঢাকা", r);
  expect("sending it again is one post", (await put(A, poem, POEM)).status === 200 && (await A("/api/me/posts")).json?.posts.length === 2);

  r = await guest(`/api/posts?by=${person}`);
  expect("a signed-out visitor sees both, newest first", r.json?.posts.map((p) => p.id).join() === [poem, note].join(), r);
  expect("lists carry a piece's opening, its page all of it", r.json.posts[0].body.length <= 600 && (await guest(`/api/posts/${poem}`)).json?.body.length > 600);
  expect("by form and by book", (await guest(`/api/posts?by=${person}&form=story`)).json?.posts.length === 0 && (await guest(`/api/posts?book=${book}`)).json?.posts[0]?.id === note);
  await put(A, note, { ...NOTE, bookId: notTheirs });
  expect("not on the page of a book by someone else", (await guest(`/api/posts?book=${notTheirs}`)).json?.posts.length === 0 && (await guest(`/api/posts/${note}`)).json?.book?.id === notTheirs);
  await put(A, note, NOTE);
  expect("the piece's own page and link preview", (await guest(`/pieces/${poem}`)).text.includes('property="og:title" content="স্মোক'));
  expect("in the follower's Activity, not another reader's", (await B("/api/posts?who=following")).json?.posts.length === 2 && (await C("/api/posts?who=following")).json?.posts.length === 0);
  const told = async (call) => ((await call("/api/me/notifications")).json ?? []).map((n) => `${n.kind} ${n.objectId}`);
  expect("the follower is told once for each", (await told(B)).filter((x) => x.startsWith("author_post")).sort().join() === [`author_post ${note}`, `author_post ${poem}`].sort().join(), await told(B));
  expect("others are not", (await told(C)).length === 0);
  await put(A, poem, { ...POEM, title: "নতুন নাম" });
  expect("edit: new title, nobody told again", (await guest(`/api/posts/${poem}`)).json?.title === "নতুন নাম" && (await told(B)).length === 2);

  // Like and dislike.
  const react = (call, value) => call(`/api/me/posts/${poem}/reaction`, { value });
  expect("like", (await react(B, 1)).json?.likes === 1);
  expect("like twice is one", (await react(B, 1)).json?.likes === 1);
  expect("dislike replaces it", (await react(B, -1)).json?.likes === 0);
  r = [(await A(`/api/posts/${poem}`)).json, (await B(`/api/posts/${poem}`)).json, (await guest(`/api/posts/${poem}`)).json];
  expect("only the writer gets the dislike count", r[0].dislikes === 1 && !("dislikes" in r[1]) && r[1].reaction === -1 && !("dislikes" in r[2]), r);
  expect("undo", (await react(B, 0)).status === 200 && (await A(`/api/posts/${poem}`)).json?.dislikes === 0);
  expect("not your own, not signed out, not 5", (await react(A, 1)).status === 400 && (await react(guest, 1)).status === 401 && (await react(B, 5)).status === 400);
  expect("no hearts on posts", (await B("/api/me/talk/hearts", { type: "author_post", id: poem, on: true })).status === 400);

  // Comments: badge, notifications, pin.
  const say = (call, id, text, parentId) => call("/api/me/talk/comments", { type: "author_post", targetId: poem, id, text, parentId });
  const [c1, c2, c3] = [randomUUID(), randomUUID(), randomUUID()];
  await say(B, c1, "প্রথম");
  await say(C, c2, "দ্বিতীয়");
  await say(A, c3, "ধন্যবাদ", c2);
  r = (await guest(`/api/talk/author_post/${poem}`)).json?.comments;
  expect("the author's reply is marked, readers' are not", r?.length === 2 && r[1].replies[0].author === true && !r[0].author && !r[1].author, r);
  expect("counted", (await guest(`/api/posts/${poem}`)).json?.comments === 3);
  expect("the writer hears of comments, the reader of the reply", (await told(A)).includes(`post_comment ${poem}`) && (await told(C)).includes(`post_reply ${poem}`));
  const pin = (call, commentId) => call(`/api/me/posts/${poem}/pin`, { commentId });
  expect("the author pins one, it comes first", (await pin(A, c2)).status === 200 && (await guest(`/api/talk/author_post/${poem}`)).json?.comments[0].pinned === true);
  expect("a reader can't pin; a reply can't be pinned", (await pin(B, c1)).status === 404 && (await pin(A, c3)).status === 404);
  expect("unpin", (await pin(A, null)).status === 200 && !(await guest(`/api/talk/author_post/${poem}`)).json?.comments.some((c) => c.pinned));
  expect("a reader can't delete another's comment, the author can", (await B(`/api/me/talk/comments/${c2}`, undefined, { method: "DELETE" })).status === 404 && (await A(`/api/me/talk/comments/${c2}`, undefined, { method: "DELETE" })).status === 200 && (await guest(`/api/posts/${poem}`)).json?.comments === 1);
  expect("report", (await B("/api/me/reports", { type: "author_post", id: poem, reason: "piracy" })).status === 200 && (await A("/api/me/reports", { type: "author_post", id: poem, reason: "spam" })).status === 400);

  // Who may not see.
  const sees = async (call) => (await call(`/api/posts/${poem}`)).status === 200 && (await call(`/api/talk/author_post/${poem}`)).status === 200;
  await db.query("UPDATE identity.app_user SET is_private = true WHERE id = $1", [a.id]);
  expect("a private writer's posts: only their approved followers and themselves", !(await sees(guest)) && !(await sees(B)) && (await sees(A)));
  await db.query("UPDATE identity.app_user SET is_private = false WHERE id = $1", [a.id]);
  await A("/api/me/follows", { action: "block", handle: b.handle });
  expect("blocked: gone, no comment or like either", !(await sees(B)) && (await say(B, randomUUID(), "x")).status === 404 && (await react(B, 1)).status === 404 && (await B("/api/posts?who=following")).json?.posts.length === 0);
  expect("others still see it, without the blocked reader's comment for the writer", (await sees(C)) && (await A(`/api/talk/author_post/${poem}`)).json?.comments.length === 0);
  await A("/api/me/follows", { action: "unblock", handle: b.handle });
  await db.query("UPDATE community.author_post SET hidden_at = now() WHERE id = $1", [poem]);
  expect("hidden by reports: only the writer, told so", !(await sees(C)) && (await A(`/api/posts/${poem}`)).json?.hidden === true);
  await db.query("UPDATE community.author_post SET hidden_at = NULL WHERE id = $1", [poem]);
  await db.query("DELETE FROM catalog.owner WHERE entity_id = $1 AND user_id = $2", [person, a.id]);
  expect("claim revoked: posts leave the author's page, no new ones", !(await sees(guest)) && (await put(A, randomUUID(), NOTE)).status === 403);
  await db.query(`INSERT INTO catalog.owner (entity_type, entity_id, user_id, verified_by) VALUES ('person', $1, $2, 'smoke')`, [person, a.id]);

  // A dead author's family looks after the page, and never posts as the author.
  await db.query("UPDATE catalog.person SET died = 1999 WHERE id = $1", [person]);
  r = [await put(A, randomUUID(), NOTE), (await A("/api/me/posts")).json?.pages];
  await db.query("UPDATE catalog.person SET died = NULL WHERE id = $1", [person]);
  expect("a dead author's page: managed, no posts in their name", r[0].status === 403 && r[1]?.[0]?.dead === true, r);

  // Limits, counted from the table.
  await put(A, randomUUID(), POEM);
  expect("2 pieces a day", (await put(A, randomUUID(), POEM)).status === 429);
  const many = await Promise.all(Array.from({ length: 8 }, () => put(A, randomUUID(), { kind: "update", body: "খবর" })));
  expect("10 posts a day, even at the same moment", many.filter((x) => x.status === 200).length === 7 && many.filter((x) => x.status === 429).length === 1, many.map((x) => x.status));
  r = await guest(`/api/posts?by=${person}&limit=4`);
  const next = await guest(`/api/posts?by=${person}&limit=50&before=${r.json.posts.at(-1).created}`);
  expect("pages don't repeat", r.json.more && r.json.posts.length === 4 && new Set([...r.json.posts, ...next.json.posts].map((p) => p.id)).size === 4 + next.json.posts.length);

  expect("delete: gone, and so is the notification", (await A(`/api/me/posts/${poem}`, undefined, { method: "DELETE" })).status === 200 && !(await sees(A)) && !(await told(B)).includes(`author_post ${poem}`));
  expect("others can't delete", (await B(`/api/me/posts/${note}`, undefined, { method: "DELETE" })).status === 404);
  expect("unfollow", (await B("/api/me/author-follows", { personId: person, on: false })).status === 200 && (await B("/api/posts?who=following")).json?.posts.length === 0);

  // Never empty, never a real author's invented words.
  r = await guest("/api/posts/classics");
  expect("famous pieces with an opening, in every form", ["poem", "story", "essay"].every((f) => r.json?.pieces?.some((p) => p.form === f)) && r.json.pieces.every((p) => p.opening && p.author), r);
  r = (await guest("/api/posts?limit=50")).json?.posts.filter((p) => p.author.demo) ?? [];
  expect("demo writers have no author page", r.every((p) => !p.author.personId));
} finally {
  // Test posts stood on a real person's page: take them, and the ownership, away.
  await db.query("DELETE FROM community.comment WHERE target_type = 'author_post' AND target_id IN (SELECT id FROM community.author_post WHERE user_id = $1)", [a.id]);
  await db.query("DELETE FROM ops.report WHERE target_type = 'author_post' AND target_id IN (SELECT id FROM community.author_post WHERE user_id = $1)", [a.id]);
  await db.query("DELETE FROM ops.notification WHERE actor_id = $1", [a.id]);
  await db.query("DELETE FROM community.author_post WHERE user_id = ANY($1)", [[a.id, c.id]]);
  await db.query("UPDATE catalog.person SET died = NULL WHERE id = $1 AND died = 1999", [person]);
  await db.query("DELETE FROM catalog.owner WHERE user_id = $1 AND verified_by = 'smoke'", [a.id]);
  await db.end();
}
console.log(failures ? `\n${failures} failed` : "\nall passed");
process.exit(failures ? 1 : 0);
