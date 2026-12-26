#!/usr/bin/env node
// Review-and-discussion journey (D-036 chunk B) against a running app with the Applink mock:
// two fresh readers (A, B) shelve, rate, review, follow (B private: request → accept), share a
// shelf, block; plus the refusals (cross-site, bad rating, report-type book, unknown book, signed out).
// Needs the demo readers (npm run db:seed-demo).
//
//   node scripts/smoke/reader.mjs [base URL] [report work id]

import { randomUUID } from "node:crypto";

const BASE = process.argv[2] ?? "http://localhost:3000";
const REPORT = process.argv[3]; // a catalog work with kind_hint = 'report' (optional)
const ORIGIN = new URL(BASE).origin;
const HIMU = "40d3de0f-d406-432b-b800-a846bfc23463";
const FELUDA = "ca9f1254-cf7b-4bbd-8961-e1a1c4ea6ed6";
let failures = 0;

function reader() {
  const cookies = {};
  return async function call(path, body, { method = body === undefined ? "GET" : "POST", origin = ORIGIN } = {}) {
    const headers = { Cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join("; ") };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (origin) headers.Origin = origin;
    const res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const [k, v] = c.split(";")[0].split("=");
      if (v) cookies[k] = v;
      else delete cookies[k];
    }
    return { status: res.status, json: await res.json().catch(() => null) };
  };
}

function expect(name, ok, detail = "") {
  console.log(`${ok ? "✓" : "✗"} ${name}${ok ? "" : `  ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`);
  if (!ok) failures++;
}

async function join(call, name) {
  const phone = `019${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
  await call("/api/auth/otp/request", { phone, consent: true });
  await call("/api/auth/otp/verify", { otp: "123456" });
  const r = await call("/api/auth/profile", { name, password: "smoke-pass-1" });
  return r.json?.user;
}

const A = reader();
const B = reader();
const guest = reader();

const a = await join(A, "Reader A");
const b = await join(B, "Reader B");
expect("two readers joined with handles", /^reader\d{6}$/.test(a?.handle ?? "") && /^reader\d{6}$/.test(b?.handle ?? ""), { a, b });

// What one reader sees of another: the top of their profile, and one of its lists.
const top = async (call, u) => (await call(`/api/readers/${u.handle}`)).json;
const tab = async (call, u, list) => ((await call(`/api/readers/${u.handle}/items?list=${list}&limit=100`)).json?.items ?? []).map((i) => i.log ?? i.highlight ?? i.shelf);

const names = (await A("/api/readers/names?h=nusrat.reads,nobody.at.all")).json?.people;
expect("names: a demo reader, and nothing for a handle nobody has", names?.length === 1 && names[0].name && names[0].demo === true, names);
const everyone = (await A("/api/browse?kind=reviews&limit=15")).json;
expect("demo readers' reviews visible", everyone?.items?.length === 15 && everyone.people.length > 1, everyone?.items?.length);

// Library
let r = await A(`/api/me/library/${HIMU}`, { entry: { shelf: "reading", page: 12 } }, { method: "PUT" });
expect("shelve as Reading", r.status === 200, r);
r = await A(`/api/me/library/${HIMU}`, { sessions: [{ id: randomUUID(), date: Date.now(), pages: 12, minutes: 20 }] }, { method: "PUT" });
expect("log a session", r.status === 200, r);
// Your copy (D-072): the edition and its page count are kept with the book (under its surviving id if it was merged).
r = await A("/api/me/library/" + FELUDA, { entry: { shelf: "reading", page: 40, editionId: HIMU, pages: 212 } }, { method: "PUT" });
r = await A("/api/me/state");
expect("copy kept", Object.values(r.json?.library ?? {}).some((e) => e.pages === 212 && e.editionId === HIMU), r.json?.library ?? "");
r = await A("/api/me/library/" + FELUDA, { entry: { shelf: "reading", page: 40, pages: 0 } }, { method: "PUT" });
expect("0-page copy refused", r.status === 400, r);
await A("/api/me/library/" + FELUDA, { entry: null }, { method: "PUT" });
r = await A(`/api/me/library/${HIMU}`, { entry: { shelf: "read", page: 0, rating: 7 } }, { method: "PUT" });
expect("rating 7 refused", r.status === 400, r);
r = await A(`/api/me/library/${randomUUID()}`, { entry: { shelf: "want", page: 0 } }, { method: "PUT" });
expect("unknown book refused", r.status === 404, r);
if (REPORT) {
  r = await A(`/api/me/library/${REPORT}`, { entry: { shelf: "read", page: 0 } }, { method: "PUT" });
  expect("report can't be logged", r.status === 400, r);
}
r = await A(`/api/me/library/${HIMU}`, { entry: { shelf: "reading", page: 13 } }, { method: "PUT", origin: "https://evil.example" });
expect("cross-site write refused", r.status === 403, r);
r = await guest(`/api/me/library/${HIMU}`, { entry: { shelf: "reading", page: 1 } }, { method: "PUT" });
expect("signed-out write refused", r.status === 401, r);

// Review
const logId = randomUUID();
const reviewed = { entry: { shelf: "read", page: 12, rating: 4.5 }, logs: [{ id: logId, review: "Smoke review.", date: "2026-12-12" }] };
r = await A(`/api/me/library/${HIMU}`, reviewed, { method: "PUT" });
expect("review a book", r.status === 200, r);
r = await A(`/api/me/library/${HIMU}`, reviewed, { method: "PUT" });
let st = await A("/api/me/state");
expect("retry does not double", st.json?.logs?.filter((l) => l.id === logId).length === 1, st.json?.logs);
expect("review sets Read + rating", st.json?.library?.[HIMU]?.shelf === "read" && st.json.library[HIMU].rating === 4.5, st.json?.library?.[HIMU]);
expect("session kept", st.json?.library?.[HIMU]?.sessions?.length === 1, st.json?.library?.[HIMU]);

// Follows: B is private; A asks, B accepts.
r = await B("/api/auth/profile", { isPrivate: true }, { method: "PATCH" });
expect("B goes private", r.json?.user?.isPrivate === true, r);
const bView = await top(A, b);
expect("B private: A sees the name and nothing else", bView?.who?.private === true && bView.who.name === "Reader B" && !bView.open && !bView.owned.length && !bView.who.reviews && Object.values(bView.counts).every((n) => n === 0), bView);
expect("B private: no list opens", !(await tab(A, b, "reviews")).length && !(await tab(A, b, "diary")).length && !(await A(`/api/readers/${b.handle}/people?list=followers`)).json?.people?.length);
r = await A("/api/me/follows", { action: "follow", handle: b.handle });
expect("follow private B → requested", r.json?.state === "requested", r);
st = await B("/api/me/state");
expect("B sees the request", st.json?.requests?.some((x) => x.handle === a.handle), st.json?.requests);
r = await B("/api/me/follows", { action: "accept", handle: a.handle });
expect("B accepts", r.status === 200, r);
st = await A("/api/me/state");
expect("A now follows B", st.json?.follows?.[b.handle] === "following", st.json?.follows);
r = await A("/api/me/follows", { action: "follow", handle: "nusrat.reads" });
expect("follow public demo reader → following", r.json?.state === "following", r);

// B reviews; A (approved follower) sees it.
r = await B(`/api/me/library/${FELUDA}`, { entry: { shelf: "read", page: 0, rating: 4 } }, { method: "PUT" });
expect("B rates a book", r.status === 200, r);
const bLog = randomUUID();
r = await B(`/api/me/library/${FELUDA}`, { logs: [{ id: bLog, review: "B's private review.", date: "" }] }, { method: "PUT" });
expect("B reviews it", r.status === 200, r);
let logs = await tab(A, b, "reviews");
expect("follower sees private B's review", logs.some((l) => l.handle === b.handle && l.review === "B's private review."), logs.slice(0, 3));
logs = [...(await tab(guest, b, "reviews")), ...(await guest("/api/browse?kind=reviews&sort=recent&limit=100")).json.items.map((i) => i.log)];
expect("signed out: private review hidden", !logs.some((l) => l.review === "B's private review."));
const aFollows = (await B(`/api/readers/${a.handle}/people?list=following`)).json?.people;
expect("A in B's view lists B as 'me'", aFollows?.some((p) => p.handle === "me"), aFollows);

// Shelf
const shelfId = randomUUID();
r = await A(`/api/me/shelves/${shelfId}`, { name: "Smoke shelf", isPublic: true, color: "#2e3192", bookIds: [FELUDA, HIMU] }, { method: "PUT" });
expect("create a shelf", r.status === 200, r);
const shelf = (await tab(B, a, "shelves")).find((s) => s.id === shelfId);
// FELUDA is an id the catalog merged: the shelf holds the surviving id, still first.
expect("B sees A's public shelf in order", shelf?.bookIds?.length === 2 && shelf.bookIds[1] === HIMU && shelf.owner === a.handle, shelf);
r = await B("/api/me/shelf-saves", { shelfId, on: true });
expect("B saves A's shelf", r.json?.saves === 1, r);
r = await B("/api/me/shelf-saves");
expect("B's saved shelves have it, with its owner's name", r.json?.items?.[0]?.id === shelfId && r.json.people.some((p) => p.handle === a.handle), r.json);
r = await B(`/api/shelves?q=${encodeURIComponent("smoke sh")}`);
expect("found by name", r.json?.items?.some((i) => i.id === shelfId), r.json?.items?.length);
r = await A("/api/me/shelf-saves", { shelfId, on: true });
expect("own shelf can't be saved", r.status === 400, r);
st = await B("/api/me/state");
expect("B's state lists the saved shelf", st.json?.savedShelves?.includes(shelfId), st.json?.savedShelves);
expect("A notified of the save", ((await A("/api/me/notifications")).json ?? []).some((n) => n.kind === "shelf_saved" && n.objectId === shelfId));

// Talk (D-039): hearts, comments, replies, comments off, saved shelves, notifications.
r = await A("/api/me/hearts", { logId: bLog, on: true });
expect("A hearts B's review", r.json?.hearts === 1, r);
r = await A("/api/me/hearts", { logId: bLog, on: true });
expect("heart twice is one heart", r.json?.hearts === 1, r);
r = await B("/api/me/hearts", { logId: bLog, on: true });
expect("own review can't be hearted", r.status === 400, r);
r = await guest("/api/me/hearts", { logId: bLog, on: true });
expect("signed-out heart refused", r.status === 401, r);
const c1 = randomUUID();
r = await A("/api/me/comments", { id: c1, logId: bLog, text: "Smoke comment" });
expect("A comments", r.status === 200, r);
await A("/api/me/comments", { id: c1, logId: bLog, text: "Smoke comment" });
r = await B("/api/me/comments", { id: randomUUID(), logId: bLog, parentId: c1, text: "Smoke reply" });
expect("B replies", r.status === 200, r);
r = await A(`/api/reviews/${bLog}/comments`);
expect("thread: one comment, one reply (retry not doubled)", r.json?.comments?.length === 1 && r.json.comments[0].replies?.length === 1 && r.json.comments[0].mine, r.json);
r = await guest(`/api/reviews/${bLog}/comments`);
expect("signed out can't read a private review's comments", r.status === 404, r);
r = await A("/api/me/comments", { id: randomUUID(), logId: bLog, text: "x".repeat(1001) });
expect("too-long comment refused", r.status === 400, r);
r = await B(`/api/me/logs/${bLog}`, { commentsOff: true }, { method: "PATCH" });
expect("B turns comments off", r.status === 200, r);
r = await A("/api/me/comments", { id: randomUUID(), logId: bLog, text: "after off" });
expect("comment refused when off", r.status === 403, r);
r = await A(`/api/me/logs/${bLog}`, { commentsOff: false }, { method: "PATCH" });
expect("only the reviewer can turn comments on", r.status === 404, r);
let rl = (await tab(A, b, "reviews")).find((l) => l.id === bLog);
expect("counts on the review", rl?.hearts === 1 && rl.comments === 2 && rl.commentsOff === true, rl);
r = await B("/api/me/notifications");
const kinds = (r.json ?? []).map((n) => n.kind);
expect("B notified: request, heart, comment", ["follow_request", "heart", "comment"].every((k) => kinds.includes(k)), kinds);
st = await B("/api/me/state");
expect("B has unread notifications", st.json?.unread >= 3, st.json?.unread);
await B("/api/me/notifications", undefined, { method: "POST" });
st = await B("/api/me/state");
expect("mark all read", st.json?.unread === 0, st.json?.unread);
r = await A(`/api/me/comments/${c1}`, undefined, { method: "DELETE" });
rl = (await A(`/api/reviews/${bLog}`)).json?.items?.[0]?.log;
expect("delete comment takes its reply", r.status === 200 && rl?.comments === 0, rl);
st = await A("/api/me/state");
expect("A's state lists the heart", st.json?.hearts?.includes(bLog), st.json?.hearts);
r = await A("/api/me/hearts", { logId: bLog, on: false });
expect("unheart", r.json?.hearts === 0, r);

// Handle rules
r = await A("/api/auth/profile", { handle: "nusrat.reads" }, { method: "PATCH" });
expect("taken handle refused", r.status === 409, r);
r = await A("/api/auth/profile", { handle: "me" }, { method: "PATCH" });
expect("reserved handle refused", r.status === 400, r);

// Highlights (D-040): public and private, limits, hearts, privacy.
const hPub = randomUUID();
const hPriv = randomUUID();
r = await B(`/api/me/highlights/${hPub}`, { bookId: HIMU, text: "  রাতের ঢাকা অন্য রকম।  ", page: 12, spoiler: false, source: "typed", visibility: "public" }, { method: "PUT" });
expect("B adds a public highlight", r.status === 200, r);
r = await B(`/api/me/highlights/${hPub}`, { bookId: HIMU, text: "রাতের ঢাকা অন্য রকম।", visibility: "public" }, { method: "PUT" });
await B(`/api/me/highlights/${hPriv}`, { bookId: HIMU, text: "শুধু আমার জন্য।", visibility: "private" }, { method: "PUT" });
st = await B("/api/me/state");
const myH = st.json?.highlights ?? [];
expect("B's state: both highlights, trimmed, retry is one", myH.length === 2 && myH.some((h) => h.id === hPub && h.text === "রাতের ঢাকা অন্য রকম।" && h.page === undefined), myH);
r = await B(`/api/me/highlights/${randomUUID()}`, { bookId: HIMU, text: "শব্দ ".repeat(61) }, { method: "PUT" });
expect("over 60 words refused", r.status === 400, r);
r = await B(`/api/me/highlights/${randomUUID()}`, { bookId: HIMU, text: "ok", note: "n".repeat(501) }, { method: "PUT" });
expect("long note refused", r.status === 400, r);
r = await A(`/api/me/highlights/${hPub}`, { bookId: HIMU, text: "taken over" }, { method: "PUT" });
expect("A can't edit B's highlight", r.status === 404, r);
let seen = await tab(A, b, "highlights");
expect("A sees B's public highlight only", seen.some((h) => h.id === hPub && h.handle === b.handle) && !seen.some((h) => h.id === hPriv), seen.map((h) => h.id));
seen = await tab(guest, b, "highlights");
expect("signed out: a private reader's highlight hidden", !seen.some((h) => h.id === hPub));
r = await A("/api/me/highlight-hearts", { highlightId: hPub, on: true });
expect("A hearts B's highlight", r.json?.hearts === 1, r);
r = await A("/api/me/highlight-hearts", { highlightId: hPub, on: true });
expect("heart twice is one", r.json?.hearts === 1, r);
r = await A("/api/me/highlight-hearts", { highlightId: hPriv, on: true });
expect("private highlight can't be hearted", r.status === 404, r);
r = await B("/api/me/highlight-hearts", { highlightId: hPub, on: true });
expect("own highlight can't be hearted", r.status === 400, r);
expect("B notified of the highlight heart", ((await B("/api/me/notifications")).json ?? []).some((n) => n.kind === "highlight_heart" && n.objectId === hPub));
st = await A("/api/me/state");
expect("A's state lists the hearted highlight", st.json?.highlightHearts?.includes(hPub), st.json?.highlightHearts);
r = await B(`/api/me/highlights/${hPub}`, { bookId: HIMU, text: "রাতের ঢাকা অন্য রকম।", visibility: "private" }, { method: "PUT" });
seen = await tab(A, b, "highlights");
expect("made private: gone for A", r.status === 200 && !seen.some((h) => h.id === hPub), r);
await B(`/api/me/highlights/${hPub}`, { bookId: HIMU, text: "রাতের ঢাকা অন্য রকম।", visibility: "public" }, { method: "PUT" });
r = await B(`/api/me/highlights/${hPriv}`, undefined, { method: "DELETE" });
st = await B("/api/me/state");
expect("delete highlight", r.status === 200 && !(st.json?.highlights ?? []).some((h) => h.id === hPriv), r);

// Block: B blocks A → they vanish from each other, follow gone.
r = await B("/api/me/follows", { action: "block", handle: a.handle });
expect("B blocks A", r.status === 200, r);
expect("A can't see B", (await A(`/api/readers/${b.handle}`)).status === 404 && !(await A(`/api/readers/names?h=${b.handle}`)).json?.people?.length && !(await A(`/api/reviews/${bLog}`)).json?.items?.length);
expect("nor B A", (await B(`/api/readers/${a.handle}`)).status === 404 && (await B(`/api/readers/${a.handle}/items?list=shelves`)).status === 404);
st = await A("/api/me/state");
expect("block ended the follow", !st.json?.follows?.[b.handle], st.json?.follows);
r = await A("/api/me/follows", { action: "follow", handle: b.handle });
expect("A can't follow B again", r.status === 404, r);
expect("A can't see B's highlights", !(await A(`/api/highlights/${hPub}`)).json?.items?.length);
r = await A("/api/me/highlight-hearts", { highlightId: hPub, on: true });
expect("A can't heart B's highlight after the block", r.status === 404, r);

// Delete
r = await A(`/api/me/library/${HIMU}`, { gone: { logs: [logId] } }, { method: "PUT" });
st = await A("/api/me/state");
expect("delete review", r.status === 200 && !st.json?.logs?.some((l) => l.id === logId), r);
r = await A(`/api/me/shelves/${shelfId}`, undefined, { method: "DELETE", origin: "https://evil.example" });
expect("cross-site delete refused", r.status === 403, r);

console.log(failures ? `\n${failures} failed` : "\nall passed");
console.log(`(readers ${a?.handle}, ${b?.handle})`);
process.exit(failures ? 1 : 0);
