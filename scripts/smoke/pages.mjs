#!/usr/bin/env node
// Stories in parts, moving pieces between a profile and an author page, staff removing an owner, claims on
// a dead author's page, and publisher teams with their updates (D-087), against a running local app with
// the Applink mock. Ownership and staff rights are given straight in the local database and taken back.
//
//   node scripts/smoke/pages.mjs [base URL]

import { randomUUID } from "node:crypto";
import pg from "pg";
import { databaseUrl, loadEnv } from "../db/migrate.mjs";

const BASE = process.argv[2] ?? "http://localhost:3000";
const ORIGIN = new URL(BASE).origin;
if (!["localhost", "127.0.0.1"].includes(new URL(BASE).hostname)) throw new Error("Local app only: this gives test accounts pages and staff rights.");
loadEnv();
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(databaseUrl())) throw new Error("Local database only.");
const db = new pg.Client({ connectionString: databaseUrl() });
await db.connect();
let failures = 0;

function reader() {
  const cookies = {};
  return async function call(path, body, { method = body === undefined ? "GET" : "POST" } = {}) {
    const headers = { Cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join("; "), Origin: ORIGIN };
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
  console.log(`${ok ? "✓" : "✗"} ${name}${ok ? "" : `  ${JSON.stringify(detail)?.slice(0, 500)}`}`);
  if (!ok) failures++;
}
async function join(call, name) {
  await call("/api/auth/otp/request", { phone: `019${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`, consent: true });
  await call("/api/auth/otp/verify", { otp: "123456" });
  return (await call("/api/auth/profile", { name, password: "smoke-pass-1" })).json?.user;
}

const [A, B, C, S, guest] = [reader(), reader(), reader(), reader(), reader()];
const [a, b, c, s] = [await join(A, "Smoke Writer"), await join(B, "Smoke Reader"), await join(C, "Smoke Editor"), await join(S, "Smoke Staff")];
if (!a || !b || !c || !s) throw new Error("Could not make test accounts (OTP limit?)");
const ids = [a.id, b.id, c.id, s.id];
const free = (type) => `NOT EXISTS (SELECT 1 FROM catalog.owner o WHERE o.entity_type = '${type}' AND o.entity_id = p.id)`;
const person = (await db.query(`SELECT p.id FROM catalog.person p WHERE p.died IS NULL AND NOT coalesce(p.profile ? 'died', false) AND ${free("person")} AND EXISTS (SELECT 1 FROM catalog.contribution c WHERE c.person_id = p.id) ORDER BY md5(p.id::text || 'pages') LIMIT 1`)).rows[0].id;
const dead = (await db.query(`SELECT p.id FROM catalog.person p WHERE p.died < 1950 AND ${free("person")} ORDER BY md5(p.id::text) LIMIT 1`)).rows[0].id;
const pub = (await db.query(`SELECT p.id FROM catalog.publisher p WHERE ${free("publisher")} AND EXISTS (SELECT 1 FROM catalog.edition e WHERE e.publisher_id = p.id) ORDER BY md5(p.id::text || 'pages') LIMIT 1`)).rows[0].id;
const book = (await db.query(`SELECT e.work_id AS id FROM catalog.contribution c JOIN catalog.edition e ON e.id = c.edition_id WHERE c.person_id = $1 LIMIT 1`, [person])).rows[0].id;
const other = (await db.query(`SELECT w.id FROM catalog.work w WHERE NOT EXISTS (SELECT 1 FROM catalog.edition e LEFT JOIN catalog.contribution c ON c.edition_id = e.id WHERE e.work_id = w.id AND (c.person_id = $1 OR e.publisher_id = $2)) ORDER BY md5(w.id::text) LIMIT 1`, [person, pub])).rows[0].id;
const own = (type, id, user) => db.query(`INSERT INTO catalog.owner (entity_type, entity_id, user_id, verified_by) VALUES ($1, $2, $3, 'smoke')`, [type, id, user]);
const owns = async (id, user) => (await db.query("SELECT 1 FROM catalog.owner WHERE entity_id = $1 AND user_id = $2", [id, user])).rowCount > 0;
// Days pass: the daily limit is not what is tested here.
const yesterday = () => db.query("UPDATE community.author_post SET created_at = created_at - interval '25 hours' WHERE user_id = ANY($1)", [ids]);

try {
  const put = (call, id, body) => call(`/api/me/posts/${id}`, body, { method: "PUT" });
  const told = async (call) => ((await call("/api/me/notifications")).json ?? []).map((n) => `${n.kind} ${n.objectId}`);
  const PART = { kind: "piece", form: "story", body: "এক ছিল রাজা।", written: "2026-12-01" };
  let r;

  // A story in parts, on a profile.
  const [story, p1, p2, p3] = Array.from({ length: 4 }, () => randomUUID());
  expect("a poem has no parts; a new story needs a name", (await put(A, p1, { ...PART, form: "poem", title: "x", storyId: story, storyTitle: "x" })).status === 400 && (await put(A, p1, { ...PART, storyId: story })).status === 400);
  r = await put(A, p1, { ...PART, storyId: story, storyTitle: "নীল খাম" });
  expect("the first part opens the story, named by its number", r.status === 200 && r.json.story?.title === "নীল খাম" && r.json.story.part === 1 && r.json.title === "পর্ব ১", r);
  expect("someone else can't add a part or change it", (await put(B, randomUUID(), { ...PART, storyId: story })).status === 404 && (await B(`/api/me/stories/${story}`, { finished: true }, { method: "PATCH" })).status === 404);
  const follow = (call, on = true) => call(`/api/me/stories/${story}/follow`, { on });
  expect("follow: a reader, not a guest, not the writer", (await follow(B)).status === 200 && (await follow(guest)).status === 401 && (await follow(A)).status === 400);
  await B("/api/me/follows", { action: "follow", handle: a.handle });
  await put(A, p2, { ...PART, storyId: story, title: "ঝড়" });
  expect("a new part: one notification for who follows both", (await told(B)).filter((x) => x === `story_part ${p2}`).length === 1 && (await told(B)).filter((x) => x.endsWith(p2)).length === 1, await told(B));
  expect("each part counts to 2 pieces a day", (await put(A, p3, { ...PART, storyId: story })).status === 429);
  await yesterday();
  r = await put(A, p3, { ...PART, storyId: story, last: true });
  expect("the last part finishes it", r.status === 200 && r.json.story.finished && r.json.story.parts === 3, r);
  await yesterday();
  expect("finished: no more parts, no new followers", (await put(A, randomUUID(), { ...PART, storyId: story })).status === 409 && (await follow(C)).status === 409);
  expect("the story's page lists the parts, each part its place", (await guest(`/stories/${story}`)).text.includes("ঝড়") && (await guest(`/pieces/${p2}`)).status === 200);
  expect("go on with it", (await A(`/api/me/stories/${story}`, { finished: false }, { method: "PATCH" })).status === 200 && (await follow(C)).status === 200);
  await A(`/api/me/posts/${p1}`, undefined, { method: "DELETE" });
  r = (await A("/api/me/posts")).json;
  expect("a deleted part: the next ones move up", r.stories[0].parts === 2 && r.posts.find((x) => x.id === p2).story.part === 1 && r.posts.find((x) => x.id === p3).title === "পর্ব ২", r.posts);

  // Order of a writer's page.
  const poem = randomUUID();
  const POEM = { kind: "piece", form: "poem", title: "স্মোক", body: "এক\nদুই", written: "2026-12-01" };
  await put(A, poem, POEM);
  expect("pin a piece: only its writer", (await A(`/api/me/posts/${p2}/top`, { on: true })).status === 200 && (await A(`/api/me/posts/${poem}/top`, { on: true })).status === 200 && (await B(`/api/me/posts/${poem}/top`, { on: true })).status === 404);
  const single = async (by, type) => (await guest(`/api/posts/library?by=${by}&pieces=1&single=1&type=${type}`)).json.total;
  const writing = async (by) => ({ ...(await guest(`/api/posts/writing?by=${by}`)).json, single: { poem: await single(by, "poem"), story: await single(by, "story") } });
  r = await writing(a.handle);
  expect("one pinned, stories apart from single pieces", r?.pinned?.id === poem && r.stories.length === 1 && r.single.poem === 1 && r.single.story === 0, r);
  expect("a piece on a profile links no book", (await put(A, poem, { ...POEM, bookId: book })).status === 400);

  // To the author page, and back when staff take it away.
  expect("no page, no moving", (await A("/api/me/posts/move", { personId: person })).status === 403);
  await own("person", person, a.id);
  await yesterday();
  expect("moving is asked for, not done", (await A("/api/me/posts")).json.own === 3 && (await writing(person)).single.poem === 0);
  expect("move", (await A("/api/me/posts/move", { personId: person })).status === 200);
  r = [await writing(person), await writing(a.handle)];
  expect("all on the author page, none on the profile", r[0].pinned?.id === poem && r[0].stories.length === 1 && !r[1].stories.length && !r[1].pinned, r);
  expect("a piece links the author's own book, not another's", (await put(A, poem, { ...POEM, bookId: book })).status === 200 && (await put(A, poem, { ...POEM, bookId: other })).status === 400);
  const note = randomUUID();
  expect("a note may name any book", (await put(A, note, { personId: person, kind: "note", body: "নোট", bookId: other })).status === 200);

  const owners = (call, body) => call("/api/admin/catalog/owners", body);
  expect("not staff: no owners shown, none removed", (await A(`/api/admin/catalog/owners?type=person&id=${person}`)).status === 404 && (await owners(B, { type: "person", id: person, userId: a.id, reason: "smoke" })).status === 404);
  await db.query("INSERT INTO identity.user_role (user_id, role) VALUES ($1, 'admin')", [s.id]);
  expect("staff see the owner; a reason is needed", (await S(`/api/admin/catalog/owners?type=person&id=${person}`)).json?.owners[0]?.id === a.id && (await owners(S, { type: "person", id: person, userId: a.id, reason: "" })).status === 400);
  expect("removed", (await owners(S, { type: "person", id: person, userId: a.id, reason: "smoke test" })).status === 200 && !(await owns(person, a.id)));
  r = await writing(a.handle);
  expect("pieces and the story are back on the profile, with the note gone from sight", r.stories.length === 1 && r.single.poem === 1 && (await guest(`/api/posts/${note}`)).status === 404, r);
  expect("they are told; it is in the log", (await told(A)).includes(`page_removed ${person}`) && (await db.query("SELECT 1 FROM catalog.edit_log WHERE action = 'remove_owner' AND ref = $1", [`person:${person}`])).rowCount === 1);

  // A dead author's page.
  const claim = (body) => A("/api/catalog/claim", { type: "person", id: dead, evidence: "I look after the estate.", ...body });
  expect("claiming a dead author's page asks who you are", (await claim({})).status === 400 && (await claim({ relation: "family" })).status === 200);
  r = (await db.query("SELECT evidence FROM catalog.claim WHERE user_id = $1", [a.id])).rows[0];
  expect("and staff read it", r?.evidence.startsWith("[Family]"), r);
  await own("person", dead, a.id);
  expect("pieces never move to a dead author's page", (await A("/api/me/posts/move", { personId: dead })).status === 403);

  // A publisher's team.
  const team = (call, body) => call(`/api/me/publishers/${pub}/team`, body);
  const update = (call, id, body = {}) => put(call, id, { publisherId: pub, kind: "update", body: "নতুন বই", ...body });
  await own("publisher", pub, a.id);
  expect("not on the team: no team, no update", (await team(C)).status === 404 && (await update(C, randomUUID())).status === 403);
  await A("/api/me/follows", { action: "follow", handle: c.handle });
  expect("an admin invites by handle", (await team(A, { action: "invite", handle: `@${c.handle}`, role: "editor" })).json?.members.length === 2 && (await told(C)).includes(`team_invite ${pub}`));
  expect("not on it until they accept", (await update(C, randomUUID())).status === 403 && (await team(B, { action: "accept" })).status === 404);
  expect("accept", (await team(C, { action: "accept" })).json?.role === "editor" && (await C("/api/me/publishers")).json?.publishers[0]?.id === pub);
  expect("an editor can't change the team", (await team(C, { action: "invite", handle: b.handle, role: "admin" })).status === 403 && (await team(C, { action: "role", userId: c.id, role: "admin" })).status === 403 && (await team(C, { action: "remove", userId: a.id })).status === 403);
  expect("follow the publisher", (await B("/api/me/author-follows", { publisherId: pub, on: true })).status === 200 && (await B("/api/me/author-follows")).json?.publishers[0] === pub);
  const u1 = randomUUID();
  r = await update(C, u1);
  expect("an editor posts an update, in the publisher's name", r.status === 200 && r.json.author.publisherId === pub && r.json.author.handle === "", r);
  expect("followers are told and see it in Activity", (await told(B)).includes(`publisher_post ${u1}`) && (await B("/api/posts?who=following")).json?.posts.some((p) => p.id === u1));
  r = (await B("/api/me/notifications")).json?.find((n) => n.objectId === u1);
  expect("without saying who typed it", r && !r.handle && r.page?.type === "publisher", r);
  expect("updates only; the publisher's own books only", (await update(A, randomUUID(), { kind: "note" })).status === 400 && (await update(A, randomUUID(), { bookId: other })).status === 400);
  expect("the whole team edits it, others don't", (await update(A, u1, { body: "ঠিক করা" })).status === 200 && (await update(B, u1)).status === 404 && (await B(`/api/me/posts/${u1}`, undefined, { method: "DELETE" })).status === 404);
  await Promise.all([update(A, randomUUID()), update(C, randomUUID()), update(A, randomUUID())]);
  expect("3 updates a day for the page together", (await guest(`/api/posts?by=${pub}`)).json?.posts.length === 3);
  expect("the page shows them; its team gets Manage, a reader does not", /Manage|পরিচালনা/.test((await C(`/publisher/${pub}`)).text || (await C((await db.query("SELECT '/publisher/' || slug AS p FROM catalog.slug WHERE entity_id = $1 AND is_primary", [pub])).rows[0].p)).text));
  expect("the last admin can't leave or step down", (await team(A, { action: "leave" })).status === 409 && (await team(A, { action: "role", userId: a.id, role: "editor" })).status === 409);
  expect("make the editor an admin, then leave", (await team(A, { action: "role", userId: c.id, role: "admin" })).status === 200 && (await team(A, { action: "leave" })).status === 200 && !(await owns(pub, a.id)) && (await owns(pub, c.id)));
  await team(C, { action: "invite", handle: a.handle, role: "editor" });
  await team(A, { action: "accept" });
  expect("staff remove the only admin: the team ends, updates out of sight", (await owners(S, { type: "publisher", id: pub, userId: c.id, reason: "smoke test" })).status === 200 && (await team(A)).status === 404 && (await guest(`/api/posts/${u1}`)).status === 404 && (await update(A, randomUUID())).status === 403);
} finally {
  await db.query("DELETE FROM ops.notification WHERE actor_id = ANY($1) OR user_id = ANY($1)", [ids]);
  await db.query("DELETE FROM community.author_post WHERE user_id = ANY($1)", [ids]);
  await db.query("DELETE FROM community.story WHERE user_id = ANY($1)", [ids]);
  await db.query("DELETE FROM community.publisher_editor WHERE user_id = ANY($1)", [ids]);
  await db.query("DELETE FROM community.publisher_invite WHERE user_id = ANY($1)", [ids]);
  await db.query("DELETE FROM social.entity_follow WHERE user_id = ANY($1)", [ids]);
  await db.query("DELETE FROM catalog.owner WHERE user_id = ANY($1::text[])", [ids]);
  await db.query("DELETE FROM catalog.claim WHERE user_id = ANY($1::text[])", [ids]);
  await db.query("DELETE FROM catalog.edit_log WHERE action = 'remove_owner' AND actor = $1", [`staff:${s.id}`]);
  await db.query("DELETE FROM identity.user_role WHERE user_id = $1", [s.id]);
  await db.end();
}
console.log(failures ? `\n${failures} failed` : "\nall passed");
process.exit(failures ? 1 : 0);
