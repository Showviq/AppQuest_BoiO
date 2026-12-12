#!/usr/bin/env node
// One-off: copy accounts from the old JSON store (.data/users.json, D-010) into identity.* (D-036 chunk A).
// Safe to run twice: users already in the database are skipped. The JSON file is left in place (renamed
// to users.json.imported once every account is in) so nothing is lost.
//
//   node scripts/db/import-users.mjs            dry run: counts only
//   node scripts/db/import-users.mjs --apply    write
//
// Needs PHONE_HASH_KEY (env or .env.local / .env.production): the stored sha256 phone digests become keyed hashes.

import { createHmac } from "node:crypto";
import { existsSync, readFileSync, renameSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import { databaseUrl, loadEnv } from "./migrate.mjs";

loadEnv();
const apply = process.argv.includes("--apply");
const FILE = path.join(process.cwd(), ".data", "users.json");
if (!existsSync(FILE)) {
  console.log("  no .data/users.json: nothing to import");
  process.exit(0);
}
const key = process.env.PHONE_HASH_KEY;
if (!key || key.length < 32) {
  console.error("✗ PHONE_HASH_KEY must be set (32+ chars)");
  process.exit(1);
}
const keyed = (shaHex) => createHmac("sha256", key).update(shaHex).digest("hex");
const users = JSON.parse(readFileSync(FILE, "utf8"));
const AVATAR_EXT = { "image/webp": "webp", "image/jpeg": "jpg" };

const client = new pg.Client({ connectionString: databaseUrl() });
await client.connect();
let added = 0;
let skipped = 0;
try {
  await client.query("BEGIN");
  for (const u of users) {
    const exists = await client.query("SELECT 1 FROM identity.app_user WHERE id = $1", [u.id]);
    if (exists.rowCount) {
      skipped++;
      continue;
    }
    added++;
    await client.query(
      `INSERT INTO identity.app_user (id, display_name, bio, avatar_key, avatar_version, created_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [u.id, u.name ?? null, u.bio ?? null, u.avatar ? `${u.id}.${AVATAR_EXT[u.avatar.type]}` : null, u.avatar?.v ?? 0, u.createdAt]
    );
    await client.query(
      `INSERT INTO identity.credential (user_id, phone_hash, phone_last3, password_hash, session_version)
       VALUES ($1, $2, $3, $4, $5)`,
      [u.id, keyed(u.phoneHash), u.phoneLast3, u.passwordHash ?? null, u.sessionVersion ?? 0]
    );
    await client.query(
      `INSERT INTO identity.membership (user_id, provider, subscriber_ref, status, status_at, status_source)
       VALUES ($1, 'applink', $2, $3, $4, $5)`,
      [u.id, u.subscriberId, u.subscriptionStatus, u.statusAt ?? u.createdAt, u.statusSource ?? "import"]
    );
    for (const c of [...(u.consentHistory ?? []), u.consent].filter(Boolean)) {
      await client.query(
        `INSERT INTO identity.consent (user_id, kind, granted, channel, amount, frequency, at)
         VALUES ($1, 'membership', true, $2, $3, $4, $5)`,
        [u.id, c.channel ?? "web", c.amount ?? null, c.frequency ?? null, c.at]
      );
    }
    if (u.role === "admin" || u.role === "librarian") {
      await client.query(`INSERT INTO identity.user_role (user_id, role) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [u.id, u.role]);
    }
  }
  if (apply) await client.query("COMMIT");
  else await client.query("ROLLBACK");
} catch (e) {
  await client.query("ROLLBACK");
  console.error(`✗ import failed, nothing written: ${e.message}`);
  process.exit(1);
} finally {
  await client.end();
}
console.log(`  ${users.length} in the file: ${added} ${apply ? "imported" : "to import"}, ${skipped} already in the database${apply ? "" : " (dry run)"}`);
if (apply && added + skipped === users.length) {
  renameSync(FILE, `${FILE}.imported`);
  console.log("  .data/users.json renamed to users.json.imported (the app no longer reads it)");
}
