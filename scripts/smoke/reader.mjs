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

const snap = await A("/api/readers");
expect("demo readers visible", snap.json?.people?.some((p) => p.handle === "nusrat.reads") && snap.json.logs.length > 10, snap.json?.people?.length);

// Library
let r = await A(`/api/me/library/${HIMU}`, { shelf: "reading", page: 12 }, { method: "PUT" });
expect("shelve as Reading", r.status === 200, r);
r = await A(`/api/me/library/${HIMU}/sessions`, { date: Date.now(), pages: 12, minutes: 20 });
expect("log a session", r.status === 200, r);
r = await A(`/api/me/library/${HIMU}`, { shelf: "read", page: 0, rating: 7 }, { method: "PUT" });
expect("rating 7 refused", r.status === 400, r);
r = await A(`/api/me/library/${randomUUID()}`, { shelf: "want", page: 0 }, { method: "PUT" });
expect("unknown book refused", r.status === 404, r);
if (REPORT) {
  r = await A(`/api/me/library/${REPORT}`, { shelf: "read", page: 0 }, { method: "PUT" });
  expect("report can't be logged", r.status === 400, r);
}
r = await A(`/api/me/library/${HIMU}`, { shelf: "reading", page: 13 }, { method: "PUT", origin: "https://evil.example" });
expect("cross-site write refused", r.status === 403, r);
r = await guest(`/api/me/library/${HIMU}`, { shelf: "reading", page: 1 }, { method: "PUT" });
expect("signed-out write refused", r.status === 401, r);

// Review
const logId = randomUUID();
r = await A("/api/me/logs", { id: logId, bookId: HIMU, rating: 4.5, review: "Smoke review.", date: "2026-12-12" });
expect("review a book", r.status === 200 && r.json?.id === logId, r);
r = await A("/api/me/logs", { id: logId, bookId: HIMU, rating: 4.5, review: "Smoke review.", date: "2026-12-12" });
let st = await A("/api/me/state");
expect("retry does not double", st.json?.logs?.filter((l) => l.id === logId).length === 1, st.json?.logs);
expect("review sets Read + rating", st.json?.library?.[HIMU]?.shelf === "read" && st.json.library[HIMU].rating === 4.5, st.json?.library?.[HIMU]);
expect("session kept", st.json?.library?.[HIMU]?.sessions?.length === 1, st.json?.library?.[HIMU]);

// Follows: B is private; A asks, B accepts.
r = await B("/api/auth/profile", { isPrivate: true }, { method: "PATCH" });
expect("B goes private", r.json?.user?.isPrivate === true, r);
let bView = (await A("/api/readers")).json?.people?.find((p) => p.handle === b.handle);
expect("B private: A sees no books", bView?.private === true && bView.shelf.length === 0, bView);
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
r = await B(`/api/me/library/${FELUDA}`, { shelf: "read", page: 0, rating: 4 }, { method: "PUT" });
expect("B rates a book", r.status === 200, r);
r = await B("/api/me/logs", { id: randomUUID(), bookId: FELUDA, rating: 4, review: "B's private review." });
expect("B reviews it", r.status === 200, r);
let logs = (await A("/api/readers")).json?.logs ?? [];
expect("follower sees private B's review", logs.some((l) => l.handle === b.handle && l.review === "B's private review."), logs.slice(0, 3));
logs = (await guest("/api/readers")).json?.logs ?? [];
expect("signed out: private review hidden", !logs.some((l) => l.review === "B's private review."));
const me = (await B("/api/readers")).json?.people?.find((p) => p.handle === a.handle);
expect("A in B's view lists B as 'me'", me?.following?.includes("me"), me?.following);

// Shelf
const shelfId = randomUUID();
r = await A(`/api/me/shelves/${shelfId}`, { name: "Smoke shelf", isPublic: true, color: "#2e3192", bookIds: [FELUDA, HIMU] }, { method: "PUT" });
expect("create a shelf", r.status === 200, r);
const shelf = (await B("/api/readers")).json?.shelves?.find((s) => s.id === shelfId);
// FELUDA is an id the catalog merged: the shelf holds the surviving id, still first.
expect("B sees A's public shelf in order", shelf?.bookIds?.length === 2 && shelf.bookIds[1] === HIMU && shelf.owner === a.handle, shelf);

// Handle rules
r = await A("/api/auth/profile", { handle: "nusrat.reads" }, { method: "PATCH" });
expect("taken handle refused", r.status === 409, r);
r = await A("/api/auth/profile", { handle: "me" }, { method: "PATCH" });
expect("reserved handle refused", r.status === 400, r);

// Block: B blocks A → they vanish from each other, follow gone.
r = await B("/api/me/follows", { action: "block", handle: a.handle });
expect("B blocks A", r.status === 200, r);
const people = (await A("/api/readers")).json?.people ?? [];
expect("A can't see B", !people.some((p) => p.handle === b.handle));
st = await A("/api/me/state");
expect("block ended the follow", !st.json?.follows?.[b.handle], st.json?.follows);
r = await A("/api/me/follows", { action: "follow", handle: b.handle });
expect("A can't follow B again", r.status === 404, r);

// Delete
r = await A(`/api/me/logs/${logId}`, undefined, { method: "DELETE" });
st = await A("/api/me/state");
expect("delete review", r.status === 200 && !st.json?.logs?.some((l) => l.id === logId), r);
r = await A(`/api/me/shelves/${shelfId}`, undefined, { method: "DELETE", origin: "https://evil.example" });
expect("cross-site delete refused", r.status === 403, r);

console.log(failures ? `\n${failures} failed` : "\nall passed");
console.log(`(readers ${a?.handle}, ${b?.handle})`);
process.exit(failures ? 1 : 0);
