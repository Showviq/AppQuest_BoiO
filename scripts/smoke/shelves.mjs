#!/usr/bin/env node
// Shelves (D-079) against a running app with the Applink mock: notes, views, cover photo, link preview,
// hearts, comments, reports; and who may not (signed out, cross-site, someone else, a private shelf).
//
//   node scripts/smoke/shelves.mjs [base URL]

import { randomUUID } from "node:crypto";

const BASE = process.argv[2] ?? "http://localhost:3000";
const ORIGIN = new URL(BASE).origin;
let failures = 0;

function reader() {
  const cookies = {};
  return async function call(path, body, { method = body === undefined ? "GET" : "POST", origin = ORIGIN, raw } = {}) {
    const headers = { Cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join("; "), Origin: origin };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const res = await fetch(BASE + path, { method, headers, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)), redirect: "manual" });
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const [k, v] = c.split(";")[0].split("=");
      if (v) cookies[k] = v;
      else delete cookies[k];
    }
    const type = res.headers.get("content-type") ?? "";
    return { status: res.status, type, json: type.includes("json") ? await res.json().catch(() => null) : null, text: type.includes("html") ? await res.text() : "" };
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
const a = await join(A, "Shelf A");
await join(B, "Shelf B");

const demo = (await guest("/api/popular?kinds=shelves")).json?.items?.map((i) => i.shelf).find((s) => s.bookIds.length > 4);
expect("demo shelves are there (npm run db:seed-demo)", demo);
const books = demo.bookIds.slice(0, 4);
const id = randomUUID();
const put = (call, patch = {}, opt = {}) =>
  call(`/api/me/shelves/${id}`, { name: "Smoke", isPublic: true, color: "#2e3192", bookIds: books, notes: { [books[1]]: "কারণ আছে" }, view: "list", numbered: true, coverStyle: "fan", ...patch }, { method: "PUT", ...opt });

let r = await put(A);
expect("make a shelf with a note", r.status === 200, r);
r = await guest(`/api/shelves/${id}`);
expect("a signed-out visitor sees books, note, view and numbering", r.json?.shelf.bookIds.join() === books.join() && r.json.shelf.notes[books[1]] === "কারণ আছে" && r.json.shelf.view === "list" && r.json.shelf.numbered && r.json.owner.handle === a.handle && !r.json.mine, r);
r = await put(A, { bookIds: [...books].reverse() });
r = await guest(`/api/shelves/${id}`);
expect("a new order keeps the note", r.json?.shelf.bookIds[0] === books[3] && r.json.shelf.notes[books[1]] === "কারণ আছে", r);
expect("a note over 280 is refused", (await put(A, { notes: { [books[0]]: "x".repeat(281) } })).status === 400);
expect("an unknown view falls back to covers", (await put(A, { view: "x" })).status === 200 && (await guest(`/api/shelves/${id}`)).json?.shelf.view === "covers");
expect("more than 200 books is refused", (await put(A, { bookIds: Array.from({ length: 201 }, () => randomUUID()), notes: {} })).status === 400);
expect("a new cover style is kept", (await put(A, { coverStyle: "spotlight" })).status === 200 && (await guest(`/api/shelves/${id}`)).json?.shelf.coverStyle === "spotlight");
const hits = (await guest(`/api/books?ids=${books.join()}`)).json.books;
const keys = hits.map((b) => b.coverUrl).filter(Boolean);
r = await guest(`/api/cover-colours?keys=${keys.join()},../../etc/passwd,zz/nope`);
expect("spine colours for real covers only", keys.length > 0 && Object.keys(r.json?.colours ?? {}).length === new Set(keys).size && Object.values(r.json.colours).every((c) => [c.bg, c.accent, c.fg].every((x) => /^#[0-9a-f]{6}$/.test(x))), r);
expect("B can't change A's shelf", (await put(B)).status === 404);

// Cover photo: a tiny real WebP.
const webp = Buffer.from("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA", "base64");
const photo = `/api/me/shelves/${id}/photo`;
expect("not a picture: refused", (await A(photo, undefined, { method: "POST", raw: Buffer.from("<svg onload=alert(1)>") })).status === 415);
expect("too big: refused", (await A(photo, undefined, { method: "POST", raw: Buffer.alloc(700_000) })).status === 413);
expect("someone else's shelf: refused", (await B(photo, undefined, { method: "POST", raw: webp })).status === 404);
expect("from another site: refused", (await A(photo, undefined, { method: "POST", raw: webp, origin: "https://evil.example" })).status === 403);
expect("signed out: refused", (await guest(photo, undefined, { method: "POST", raw: webp })).status === 401);
r = await A(photo, undefined, { method: "POST", raw: webp });
expect("upload a photo", r.status === 200 && r.json.photo.includes("?v=1"), r);
expect("visitors get the photo", (await guest(r.json.photo)).type === "image/webp");
expect("the cover is now the photo", (await guest(`/api/shelves/${id}`)).json?.shelf.coverStyle === "photo");
expect("remove it: back to the collage", (await A(photo, undefined, { method: "DELETE" })).status === 200 && (await guest(`/api/shelves/${id}`)).json?.shelf.coverStyle === "collage");

// The shared link.
expect("link preview picture", (await guest(`/api/shelves/${id}/preview`)).type === "image/jpeg");
r = await guest(`/shelf/${id}`);
expect("link preview tags", r.text.includes('property="og:title" content="Smoke · Shelf A"') && r.text.includes(`/api/shelves/${id}/preview`), r.status);

// Hearts and comments.
const on = { type: "shelf", id };
expect("heart", (await B("/api/me/talk/hearts", { ...on, on: true })).json?.hearts === 1);
expect("heart twice is one", (await B("/api/me/talk/hearts", { ...on, on: true })).json?.hearts === 1);
expect("not your own", (await A("/api/me/talk/hearts", { ...on, on: true })).status === 400);
expect("signed out can't", (await guest("/api/me/talk/hearts", { ...on, on: true })).status === 401);
const [c1, c2] = [randomUUID(), randomUUID()];
await B("/api/me/talk/comments", { type: "shelf", targetId: id, id: c1, text: "ভালো শেলফ" });
await A("/api/me/talk/comments", { type: "shelf", targetId: id, id: c2, parentId: c1, text: "ধন্যবাদ" });
r = await guest(`/api/talk/shelf/${id}`);
expect("comment and reply", r.json?.comments.length === 1 && r.json.comments[0].replies?.length === 1, r);
expect("counted", (await guest(`/api/shelves/${id}`)).json?.shelf.comments === 2);
const kinds = ((await A("/api/me/notifications")).json ?? []).map((n) => n.kind);
expect("A is told of the heart and the comment", kinds.includes("shelf_heart") && kinds.includes("shelf_comment"), kinds);
expect("B is told of the reply", ((await B("/api/me/notifications")).json ?? []).some((n) => n.kind === "shelf_reply"));
expect("B can't delete A's reply", (await B(`/api/me/talk/comments/${c2}`, undefined, { method: "DELETE" })).status === 404);
expect("A deletes B's comment, its reply goes too", (await A(`/api/me/talk/comments/${c1}`, undefined, { method: "DELETE" })).status === 200 && (await guest(`/api/shelves/${id}`)).json?.shelf.comments === 0);

// Reports.
expect("report", (await B("/api/me/reports", { ...on, reason: "spam" })).status === 200);
expect("no reason: refused", (await B("/api/me/reports", { ...on })).status === 400);
expect("one report from a new account hides nothing", (await guest(`/api/shelves/${id}`)).status === 200);

// Private.
await put(A, { isPublic: false });
expect("private: gone for others", (await B(`/api/shelves/${id}`)).status === 404 && (await guest(`/api/shelves/${id}/preview`)).status === 404 && (await guest(`/api/talk/shelf/${id}`)).status === 404);
expect("private: still mine", (await A(`/api/shelves/${id}`)).json?.mine === true);
expect("private: the link's page doesn't name it", !(await guest(`/shelf/${id}`)).text.includes("Smoke"));
await A(`/api/me/shelves/${id}`, undefined, { method: "DELETE" });
expect("deleted", (await A(`/api/shelves/${id}`)).status === 404);

console.log(failures ? `\n${failures} failed` : "\nall passed");
process.exit(failures ? 1 : 0);
