#!/usr/bin/env node
// Test accounts to see Boi-O from each side (D-086): reader, author, publisher, staff, and one person who
// manages two pages. Local app and local database only; it needs the Applink mock (APPLINK_DEV_MOCK), so no
// message is ever sent. The catalog snapshot never ships these owners (snapshot.py, verified_by).
//
//   npm run test-accounts -- [base URL]   make them (again: puts name, handle, pages and role back)
//   npm run test-accounts -- --remove     delete them and everything they wrote

import { randomUUID } from "node:crypto";
import pg from "pg";
import { databaseUrl, loadEnv } from "./migrate.mjs";

const PASSWORD = "boio-test-1";
const VERIFIED_BY = "test-account";
const ACCOUNTS = [
  { phone: "01900000001", handle: "test_reader", name: "Test Reader", bio: "Reads, reviews and writes a little." },
  { phone: "01900000002", handle: "test_author", name: "Test Author", person: true },
  { phone: "01900000003", handle: "test_publisher", name: "Test Publisher", publisher: true },
  { phone: "01900000004", handle: "test_staff", name: "Test Staff", role: "admin" },
  { phone: "01900000005", handle: "test_both", name: "Test Two Pages", person: true, publisher: true },
];
const HANDLES = ACCOUNTS.map((a) => a.handle);

const remove = process.argv.includes("--remove");
const BASE = process.argv.slice(2).find((a) => a.startsWith("http")) ?? "http://localhost:3000";
if (!["localhost", "127.0.0.1"].includes(new URL(BASE).hostname)) throw new Error("Local app only.");
loadEnv();
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(databaseUrl())) throw new Error("Local database only.");
const db = new pg.Client({ connectionString: databaseUrl() });
await db.connect();
const one = async (sql, values) => (await db.query(sql, values)).rows[0];

async function call(jar, path, body, method = "POST") {
  const res = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json", Origin: new URL(BASE).origin, Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join("; ") },
    body: JSON.stringify(body),
  });
  for (const c of res.headers.getSetCookie()) {
    const [k, v] = c.split(";")[0].split("=");
    jar[k] = v;
  }
  return { ok: res.ok, json: await res.json().catch(() => null) };
}

/** A living author with a dozen or so books of their own and no owner: a small page, the same one each time. */
const freeAuthor = () =>
  one(`SELECT p.id, p.name_bn AS name FROM catalog.person p
       WHERE p.name_bn IS NOT NULL AND p.died IS NULL AND p.profile->>'living' = 'true' AND NOT coalesce(p.profile ? 'died', false)
         AND NOT EXISTS (SELECT 1 FROM catalog.owner o WHERE o.entity_type = 'person' AND o.entity_id = p.id)
         AND (SELECT count(DISTINCT e.work_id) FROM catalog.contribution c JOIN catalog.edition e ON e.id = c.edition_id
              JOIN catalog.work w ON w.id = e.work_id AND w.visibility = 'listed' WHERE c.person_id = p.id AND c.role = 'author'
                AND NOT EXISTS (SELECT 1 FROM catalog.contribution x WHERE x.edition_id = e.id AND x.role = 'author' AND x.person_id <> p.id)) BETWEEN 10 AND 25
       ORDER BY md5(p.id::text) LIMIT 1`);
const freePublisher = () =>
  one(`SELECT b.id, b.name_bn AS name FROM catalog.publisher b
       WHERE b.name_bn IS NOT NULL AND b.visibility IS DISTINCT FROM 'hidden'
         AND NOT EXISTS (SELECT 1 FROM catalog.owner o WHERE o.entity_type = 'publisher' AND o.entity_id = b.id)
         AND (SELECT count(DISTINCT e.work_id) FROM catalog.edition e WHERE e.publisher_id = b.id) BETWEEN 150 AND 400
       ORDER BY md5(b.id::text) LIMIT 1`);

async function own(userId, type, find) {
  const table = type === "person" ? "person" : "publisher";
  const had = await one(`SELECT x.id, x.name_bn AS name FROM catalog.owner o JOIN catalog.${table} x ON x.id = o.entity_id
                         WHERE o.entity_type = $1 AND o.user_id = $2 AND o.verified_by = $3`, [type, userId, VERIFIED_BY]);
  if (had) return had.name;
  const page = await find();
  if (!page) throw new Error(`No free ${type} page found.`);
  await db.query("INSERT INTO catalog.owner (entity_type, entity_id, user_id, verified_by) VALUES ($1, $2, $3, $4)", [type, page.id, userId, VERIFIED_BY]);
  return page.name;
}

try {
  if (remove) {
    const ids = (await db.query("SELECT id::text FROM identity.app_user WHERE handle = ANY($1)", [HANDLES])).rows.map((r) => r.id);
    await db.query("BEGIN");
    await db.query("DELETE FROM catalog.owner WHERE verified_by = $1 OR user_id = ANY($2)", [VERIFIED_BY, ids]);
    await db.query("DELETE FROM catalog.claim WHERE user_id = ANY($1)", [ids]);
    await db.query("DELETE FROM community.comment WHERE author_id = ANY($1::uuid[]) OR target_id IN (SELECT id FROM community.author_post WHERE user_id = ANY($1::uuid[]))", [ids]);
    await db.query("DELETE FROM identity.app_user WHERE id = ANY($1::uuid[])", [ids]);
    await db.query("COMMIT");
    console.log(`Removed ${ids.length} test accounts.`);
  } else {
    for (const a of ACCOUNTS) {
      const jar = {};
      let r = await call(jar, "/api/auth/login", { phone: a.phone, password: PASSWORD });
      if (!r.ok) {
        r = await call(jar, "/api/auth/otp/request", { phone: a.phone, consent: true });
        if (r.ok) r = await call(jar, "/api/auth/otp/verify", { otp: "123456" });
        if (r.ok) r = await call(jar, "/api/auth/profile", { name: a.name, password: PASSWORD });
      }
      if (!r.ok) throw new Error(`${a.handle}: ${r.json?.error ?? "could not sign in"}`);
      const id = r.json.user.id;
      await db.query("UPDATE identity.app_user SET handle = $2, display_name = $3, bio = $4 WHERE id = $1", [id, a.handle, a.name, a.bio ?? null]);
      const pages = [a.person && (await own(id, "person", freeAuthor)), a.publisher && (await own(id, "publisher", freePublisher))].filter(Boolean);
      if (a.role) await db.query("INSERT INTO identity.user_role (user_id, role) VALUES ($1, $2) ON CONFLICT DO NOTHING", [id, a.role]);
      // One piece by the reader, so the Writing tab of a casual writer has something in it.
      if (a.handle === "test_reader" && !(await one("SELECT 1 FROM community.author_post WHERE user_id = $1", [id])))
        await call(jar, `/api/me/posts/${randomUUID()}`, { kind: "piece", form: "poem", title: "পরীক্ষার কবিতা", body: "জানালার পাশে একটা বই,\nবৃষ্টি এসে পাতা উল্টায়।", written: "2026-12-20", place: "ঢাকা" }, "PUT");
      console.log(`${a.handle.padEnd(15)} ${a.phone}  ${pages.join(" + ") || a.role || "reader who writes"}`);
    }
    console.log(`Password for all: ${PASSWORD}`);
  }
} finally {
  await db.end();
}
