#!/usr/bin/env node
// Characters and polls against a running app with the Applink mock: hearts, trait votes, a poll in a public
// and a private group, a Boi-O poll, and the refusals. Removes its accounts and what they made.
//
//   node scripts/smoke/characters.mjs [base URL]

import { randomUUID } from "node:crypto";
import pg from "pg";
import { databaseUrl, loadEnv } from "../db/migrate.mjs";

loadEnv();
const BASE = process.argv[2] ?? "http://localhost:3000";
const ORIGIN = new URL(BASE).origin;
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
    return { status: res.status, json: await res.json().catch(() => null) };
  };
}
function expect(name, ok, detail) {
  console.log(`${ok ? "✓" : "✗"} ${name}${ok ? "" : `  ${JSON.stringify(detail)}`}`);
  if (!ok) failures++;
}
const made = [];
async function join(call, name) {
  const phone = `019${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
  await call("/api/auth/otp/request", { phone, consent: true });
  await call("/api/auth/otp/verify", { otp: "123456" });
  const user = (await call("/api/auth/profile", { name, password: "smoke-pass-1" })).json?.user;
  if (!user) throw new Error("could not join: is the Applink mock on?");
  made.push(user.id);
  return user;
}

const [A, B, guest] = [reader(), reader(), reader()];
const groups = [];
const polls = [];
try {
  const a = await join(A, "Smoke A");
  await join(B, "Smoke B");

  // characters
  const index = (await guest("/api/characters")).json;
  const sizes = index && Object.fromEntries(Object.entries(index.of).map(([k, at]) => [k, (index.lists[at].books.length + index.lists[at].volumes.length) / 12]));
  expect("every character has books", sizes && Object.keys(sizes).length >= 60 && Object.values(sizes).every((n) => n > 0), sizes);
  const bytes = JSON.stringify(index).length;
  expect("the index of all their books stays small", bytes < 40_000, bytes);
  const quiz = await guest("/api/characters/match?a=0123012301");
  expect("the quiz finds someone, and two more", quiz.json?.id && quiz.json.also?.length === 2, quiz);
  expect("half a quiz is refused", (await guest("/api/characters/match?a=0123")).status === 400);
  expect("an answer that isn't there is refused", (await guest("/api/characters/match?a=0123012309")).status === 400);
  const before = (await guest("/api/characters/himu")).json;
  let r = await guest("/api/me/characters/himu", { heart: true });
  expect("a guest can't heart", r.status === 401, r);
  await A("/api/me/characters/himu", { heart: true });
  r = await A("/api/me/characters/himu", { heart: true });
  expect("two hearts from one reader count once", r.json?.hearts === before.hearts + 1 && r.json.hearted, r);
  r = await A("/api/me/characters/nobody", { heart: true });
  expect("unknown character refused", r.status === 404, r);
  const page = (await guest("/api/characters/himu")).json;
  expect("the split is not sent before voting", page.votes === undefined && page.mine.length === 0, page);
  r = await A("/api/me/characters/himu", { traits: ["restless", "kind", "mysterious"] });
  expect("three traits, and the split after", r.json?.mine?.length === 3 && r.json.votes?.kind >= 1 && r.json.voters === before.voters + 1, r);
  r = await A("/api/me/characters/himu", { traits: ["kind"] });
  expect("changing replaces them", r.json?.mine?.join() === "kind" && r.json.voters === before.voters + 1, r);
  r = await A("/api/me/characters/himu", { traits: ["kind", "calm", "mysterious", "restless"] });
  expect("four refused", r.status === 400, r);
  r = await A("/api/me/characters/himu", { traits: ["nonsense"] });
  expect("a trait not on the list refused", r.status === 400, r);
  r = await A("/api/me/characters/himu", { traits: [], heart: false });
  expect("taken back", r.json?.hearts === before.hearts && r.json.voters === before.voters && !r.json.votes, r);

  // a poll in a group. Making groups needs an older account with books, so this one is made in the database.
  const newGroup = async (isPrivate) => {
    const id = randomUUID();
    groups.push(id);
    await db.query("INSERT INTO community.reading_group (id, name, is_private) VALUES ($1, 'Smoke polls', $2)", [id, isPrivate]);
    await db.query("INSERT INTO community.group_member (group_id, user_id, role, status) VALUES ($1, $2, 'owner', 'active')", [id, a.id]);
    return id;
  };
  const ask = (call, groupId, poll) => {
    const id = randomUUID();
    return call(`/api/me/threads/${id}`, { groupId, title: "Which next?", body: "", poll }, { method: "PUT" }).then((x) => ({ ...x, id }));
  };
  const g = await newGroup(false);
  r = await ask(A, g, { options: ["One", " "], days: 3 });
  expect("one option refused", r.status === 400, r);
  r = await ask(A, g, { options: ["Same", "same"], days: 3 });
  expect("two equal options refused", r.status === 400, r);
  r = await ask(A, g, { options: ["One", "Two", "Three"], days: 3 });
  expect("poll posted", r.status === 200, r);
  const thread = r.id;
  let th = (await guest(`/api/threads/${thread}`)).json;
  expect("a guest sees options, not counts", th.poll?.options.length === 3 && th.poll.options.every((o) => o.votes === undefined) && !th.poll.closed, th.poll);
  const vote = (call, id, n) => call(`/api/me/polls/${id}`, { n });
  r = await vote(guest, th.poll.id, 1);
  expect("a guest can't vote", r.status === 401, r);
  r = await vote(B, th.poll.id, 1);
  expect("a non-member can't vote", r.status === 403, r);
  await B(`/api/me/groups/${g}/membership`, { join: true });
  r = await vote(B, th.poll.id, 1);
  expect("a member votes and sees the split", r.json?.poll?.mine === 1 && r.json.poll.options[0].votes === 1 && r.json.poll.total === 1, r);
  r = await vote(B, th.poll.id, 2);
  expect("changing moves the one vote", r.json?.poll?.mine === 2 && r.json.poll.total === 1 && r.json.poll.options[0].votes === 0, r);
  r = await vote(B, th.poll.id, 9);
  expect("an option that isn't there refused", r.status === 400, r);
  r = await B(`/api/me/threads/${thread}`, { endPoll: true }, { method: "PATCH" });
  expect("another member can't end it", r.status === 403, r);
  r = await A(`/api/me/threads/${thread}`, { endPoll: true }, { method: "PATCH" });
  expect("its writer ends it", r.status === 200, r);
  r = await vote(B, th.poll.id, 1);
  expect("no votes after the end", r.status === 409, r);
  th = (await guest(`/api/threads/${thread}`)).json;
  expect("closed: everyone sees the result", th.poll.closed && th.poll.options[1].votes === 1, th.poll);

  const hidden = await newGroup(true);
  r = await ask(A, hidden, { options: ["One", "Two"], days: 0 });
  const secret = (await A(`/api/threads/${r.id}`)).json.poll;
  r = await vote(B, secret.id, 1);
  expect("a private group's poll is not there for others", r.status === 404, r);
  await A(`/api/me/threads/${thread}`, undefined, { method: "DELETE" });
  r = await vote(B, th.poll.id, 1);
  expect("a deleted thread's poll is gone", r.status === 404, r);

  // Boi-O's own
  const boio = { question: "Smoke?", questionBn: "স্মোক?", options: ["Yes", "No"], optionsBn: ["হ্যাঁ", "না"], days: 1 };
  r = await A("/api/admin/polls", boio);
  expect("a reader can't post as Boi-O", r.status === 404, r);
  await db.query("INSERT INTO identity.user_role (user_id, role) VALUES ($1, 'librarian')", [a.id]);
  r = await A("/api/admin/polls", { ...boio, optionsBn: ["হ্যাঁ"] });
  expect("both languages needed", r.status === 400, r);
  r = await A("/api/admin/polls", boio);
  expect("staff post one", r.status === 200 && !!r.json?.id, r);
  const id = r.json.id;
  polls.push(id);
  r = await vote(B, id, 2);
  expect("any reader votes", r.json?.poll?.options[1].votes === 1, r);
  r = await A(`/api/admin/polls/${id}`, undefined, { method: "POST" });
  expect("staff end it", r.status === 200, r);
  r = await vote(B, id, 1);
  expect("closed", r.status === 409, r);
  r = await B(`/api/admin/polls/${id}`, undefined, { method: "DELETE" });
  expect("a reader can't delete it", r.status === 404, r);
  r = await A(`/api/admin/polls/${id}`, undefined, { method: "DELETE" });
  expect("staff delete it", r.status === 200, r);
} finally {
  await db.query("DELETE FROM community.poll WHERE id = ANY($1::uuid[])", [polls]);
  await db.query("DELETE FROM community.reading_group WHERE id = ANY($1::uuid[])", [groups]);
  await db.query("DELETE FROM identity.app_user WHERE id = ANY($1::uuid[])", [made]);
  await db.end();
}
console.log(failures ? `${failures} failed` : "all passed");
process.exit(failures ? 1 : 0);
