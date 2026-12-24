#!/usr/bin/env node
// A publisher's own page (D-089): who may change what, the limits, an offer that ends, the pictures.
// Against a running local app with the Applink mock; ownership is put straight in the local database
// and everything is removed at the end.
//
//   node scripts/smoke/publisher-page.mjs [base URL]

import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import pg from "pg";
import { databaseUrl, loadEnv } from "../db/migrate.mjs";

const BASE = process.argv[2] ?? "http://localhost:3000";
const ORIGIN = new URL(BASE).origin;
if (!["localhost", "127.0.0.1"].includes(new URL(BASE).hostname)) throw new Error("Local app only: this gives test accounts a publisher page.");
loadEnv();
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(databaseUrl())) throw new Error("Local database only.");
const db = new pg.Client({ connectionString: databaseUrl() });
await db.connect();
let failures = 0;

function reader() {
  const cookies = {};
  async function call(path, body, { method = body === undefined ? "GET" : "POST", origin = ORIGIN } = {}) {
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
  }
  call.raw = (path, body, type) =>
    fetch(BASE + path, { method: "POST", headers: { Cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join("; "), Origin: ORIGIN, "Content-Type": type }, body });
  return call;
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
const [a, b, c] = [await join(A, "Smoke Admin"), await join(B, "Smoke Editor"), await join(C, "Smoke Other")];
if (!a || !b || !c) throw new Error("Could not make test accounts (OTP limit?)");
const pub = (await db.query(`SELECT p.id::text, s.slug FROM catalog.publisher p JOIN catalog.slug s ON s.entity_type = 'publisher' AND s.entity_id = p.id AND s.is_primary
  WHERE p.visibility <> 'hidden' AND NOT EXISTS (SELECT 1 FROM catalog.owner o WHERE o.entity_id = p.id) AND NOT EXISTS (SELECT 1 FROM community.publisher_page x WHERE x.publisher_id = p.id)
    AND (SELECT count(DISTINCT w.work_id) FROM catalog.edition e JOIN serving.book_search w ON w.work_id = e.work_id AND w.visibility = 'listed' WHERE e.publisher_id = p.id) BETWEEN 25 AND 60 LIMIT 1`)).rows[0];
const own = (await db.query(`SELECT DISTINCT w.work_id::text AS id, w.title FROM catalog.edition e JOIN serving.book_search w ON w.work_id = e.work_id AND w.visibility = 'listed' WHERE e.publisher_id = $1 LIMIT 22`, [pub.id])).rows;
const foreign = (await db.query(`SELECT work_id::text AS id FROM serving.book_search w WHERE visibility = 'listed' AND NOT EXISTS (SELECT 1 FROM catalog.edition e WHERE e.work_id = w.work_id AND e.publisher_id = $1) LIMIT 1`, [pub.id])).rows[0].id;
const url = `/api/me/publishers/${pub.id}/page`;
const page = async (call = guest) => (await call(`/publisher/${pub.slug}`)).text;
const picture = (which) => `/api/publishers/${pub.id}/picture/${which}`;
// The smallest WebP, as the cropper would send one.
const webp = Buffer.from("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA", "base64");
const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

try {
  await db.query(`INSERT INTO catalog.owner (entity_type, entity_id, user_id) VALUES ('publisher', $1, $2)`, [pub.id, a.id]);
  await db.query(`INSERT INTO community.publisher_editor (publisher_id, user_id) VALUES ($1, $2)`, [pub.id, b.id]);
  const put = (call, body) => call(url, body, { method: "PUT" });
  const picks = { kind: "books", title: "Smoke picks", note: "Smoke note", books: [own[1].id, own[0].id] };

  let r = await A(url);
  expect("an untouched page is empty", r.status === 200 && r.json.version === 0 && r.json.admin && !r.json.sections.length, r);
  expect("a stranger can't read or change it", (await C(url)).status === 404 && (await put(C, { version: 0, sections: [] })).status === 404);
  expect("signed out neither", (await guest(url)).status === 401 && (await put(guest, { version: 0, sections: [] })).status === 401);
  expect("another site can't either", (await A(url, { version: 0, sections: [] }, { method: "PUT", origin: "https://evil.example" })).status === 403);

  r = await put(B, { version: 0, sections: [picks, { kind: "new", title: "Smoke new" }] });
  expect("an editor adds sections", r.status === 200 && r.json.version === 1 && r.json.sections.length === 2 && !r.json.admin, r);
  expect("the books keep their order", r.json.sections[0].books.join() === picks.books.join(), r.json);
  const saved = r.json.sections;
  expect("an editor can't change the look", (await put(B, { version: 1, colours: { main: "#112233", second: "#445566" } })).status === 403);
  expect("a save over someone's newer one is refused", (await put(A, { version: 0, sections: [] })).status === 409);
  let html = await page();
  expect("readers see the sections", html.includes("Smoke picks") && html.includes("Smoke note") && html.includes("Smoke new") && html.includes(own[0].title));

  expect("nine sections are too many", (await put(A, { version: 1, sections: Array.from({ length: 9 }, () => ({ kind: "new", title: "x" })) })).status === 400);
  expect("twenty-one books are too many", (await put(A, { version: 1, sections: [{ ...picks, books: own.slice(0, 21).map((x) => x.id) }] })).status === 400);
  expect("a book of another publisher is refused", (await put(A, { version: 1, sections: [{ ...picks, books: [foreign] }] })).status === 400);
  expect("no title, no books, a bad date: refused", (await Promise.all([{ ...picks, title: " " }, { ...picks, books: [] }, { ...picks, until: "tomorrow" }].map((s) => put(A, { version: 1, sections: [s] })))).every((x) => x.status === 400));

  r = await put(A, { version: 1, sections: [{ ...saved[0], title: "Smoke offer", until: day(-2) }, { ...saved[1], until: day(5) }] });
  expect("an offer with a last day", r.status === 200 && r.json.sections[0].id === saved[0].id, r);
  html = await page();
  expect("past it, readers no longer see it", !html.includes("Smoke offer") && html.includes("Smoke new"));
  expect("the team still does", (await page(A)).includes("Smoke offer"));

  expect("a bad colour is refused", (await put(A, { version: 2, colours: { main: "red", second: "#445566" } })).status === 400);
  r = await put(A, { version: 2, colours: { main: "#a32616", second: "#f2a33a" } });
  expect("an admin sets the colours", r.status === 200 && r.json.look.colours.main === "#a32616", r);
  expect("the page wears them", (await page()).includes("--pub-main:#a32616"));

  expect("an unknown pattern is refused", (await put(A, { version: 3, colours: { main: "#a32616", second: "#f2a33a", pattern: "x" } })).status === 400);
  r = await put(A, { version: 3, colours: { main: "#a32616", second: "#f2a33a", pattern: "alpona", background: "#123524" } });
  expect("a pattern and a background are kept with the colours", r.json?.look?.colours?.pattern === "alpona" && r.json.look.colours.background === "#123524", r);
  expect("the page wears the background", (await page()).includes("pub-ground"));
  expect("a bad background is refused", (await put(A, { version: 4, colours: { main: "#a32616", second: "#f2a33a", background: "url(x)" } })).status === 400);
  r = await A(`/api/me/posts/${randomUUID()}`, { publisherId: pub.id, kind: "update", body: "Smoke update" }, { method: "PUT" });
  const feed = (await guest(`/api/posts?by=${pub.id}`)).json?.posts?.[0];
  expect("an update wears the publisher's colours", feed?.author.colours?.main === "#a32616" && !feed.author.logo, { r, feed });

  const send = (call, which, body, type = "image/webp") => call.raw(`/api/me/publishers/${pub.id}/picture/${which}`, body, type);
  expect("an editor can't change the cover", (await send(B, "cover", webp)).status === 403);
  expect("a file that is no picture is refused", (await send(A, "cover", Buffer.from("<svg onload=alert(1)>"))).status === 415);
  expect("too large a logo is refused", (await send(A, "logo", Buffer.concat([webp, Buffer.alloc(210_000)]))).status === 413);
  expect("an admin sets cover and logo", (await send(A, "cover", webp)).status === 200 && (await send(A, "logo", webp)).status === 200);
  expect("everyone sees them", (await guest(picture("cover"))).status === 200 && (await page()).includes(picture("logo")));
  expect("only cover and logo exist", (await A(`/api/me/publishers/${pub.id}/picture/x`, undefined, { method: "DELETE" })).status === 404 && (await guest(picture("cover"))).status === 200);
  await A(`/api/me/publishers/${pub.id}/picture/logo`, undefined, { method: "DELETE" });
  expect("a removed logo is gone", (await guest(picture("logo"))).status === 404);

  await db.query(`INSERT INTO identity.user_role (user_id, role) VALUES ($1, 'admin')`, [c.id]);
  r = await C("/api/admin/catalog/owners", { type: "publisher", id: pub.id, userId: a.id, reason: "smoke test" });
  expect("staff remove the owner, and what the owner made", r.status === 200 && !(await db.query(`SELECT 1 FROM community.publisher_page WHERE publisher_id = $1`, [pub.id])).rowCount, r);
  html = await page();
  expect("without an owner the page is plain again", !html.includes("Smoke new") && !html.includes("--pub-main") && (await guest(picture("cover"))).status === 404);
} finally {
  await db.query(`DELETE FROM catalog.owner WHERE entity_type = 'publisher' AND entity_id = $1 AND user_id = $2`, [pub.id, a.id]);
  await db.query(`DELETE FROM community.author_post WHERE publisher_id = $1`, [pub.id]);
  await db.query(`DELETE FROM community.publisher_editor WHERE publisher_id = $1 AND user_id = $2`, [pub.id, b.id]);
  await db.query(`DELETE FROM community.publisher_page WHERE publisher_id = $1`, [pub.id]);
  await db.query(`DELETE FROM catalog.edit_log WHERE action = 'remove_owner' AND actor = $1`, [`staff:${c.id}`]);
  for (const f of ["cover", "logo"]) await rm(`.data/publisher-pictures/${pub.id}-${f}.webp`, { force: true });
  await db.query(`DELETE FROM identity.app_user WHERE id = ANY($1::uuid[])`, [[a.id, b.id, c.id]]).catch((e) => console.log("accounts left:", e.message));
  await db.end();
}
console.log(failures ? `\n${failures} failed` : "\nAll passed");
process.exit(failures ? 1 : 0);
