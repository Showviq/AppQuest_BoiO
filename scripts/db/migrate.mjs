#!/usr/bin/env node
// App database migrations (D-024, D-036). Applies db/migrations/NNNN_name.sql in order, each once, each in
// its own transaction, and records it in ops.schema_migration with a checksum. Forward-only: a migration
// that was applied and then edited stops the run (write a new file instead).
//
//   npm run db:migrate          apply pending migrations
//   npm run db:migrate status   list applied and pending
//
// Connection: APP_DATABASE_URL (env or .env.local), default the local catalog container.

import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DIR = path.join(ROOT, "db", "migrations");

export function loadEnv() {
  for (const f of [".env.local", ".env.production"]) {
    const file = path.join(ROOT, f);
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
    }
  }
}

export const databaseUrl = () =>
  process.env.APP_DATABASE_URL ?? "postgresql://boio:boio_local_only@127.0.0.1:5433/boio_catalog";

const checksum = (sql) => createHash("sha256").update(sql.replace(/\r\n/g, "\n")).digest("hex");

function files() {
  return readdirSync(DIR)
    .filter((f) => /^\d{4}_[a-z0-9_]+\.sql$/.test(f))
    .sort()
    .map((f) => ({ version: f.slice(0, 4), name: f, sql: readFileSync(path.join(DIR, f), "utf8") }));
}

async function main() {
  loadEnv();
  const status = process.argv[2] === "status";
  const client = new pg.Client({ connectionString: databaseUrl() });
  await client.connect();
  try {
    await client.query(`CREATE SCHEMA IF NOT EXISTS ops;
      CREATE TABLE IF NOT EXISTS ops.schema_migration (
        version text PRIMARY KEY, name text NOT NULL, checksum text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now())`);
    // One runner at a time (deploys and a developer at the same moment).
    await client.query("SELECT pg_advisory_lock(hashtext('boio_app_migrate'))");
    const applied = new Map((await client.query("SELECT version, name, checksum FROM ops.schema_migration")).rows.map((r) => [r.version, r]));
    let pending = 0;
    for (const m of files()) {
      const done = applied.get(m.version);
      if (done) {
        if (done.checksum !== checksum(m.sql)) throw new Error(`${m.name} was changed after it was applied. Add a new migration instead.`);
        if (status) console.log(`  applied  ${m.name}`);
        continue;
      }
      pending++;
      if (status) {
        console.log(`  pending  ${m.name}`);
        continue;
      }
      const t = Date.now();
      await client.query("BEGIN");
      try {
        await client.query(m.sql);
        await client.query("INSERT INTO ops.schema_migration (version, name, checksum) VALUES ($1, $2, $3)", [m.version, m.name, checksum(m.sql)]);
        await client.query("COMMIT");
      } catch (e) {
        await client.query("ROLLBACK");
        throw new Error(`${m.name} failed, nothing from it was applied: ${e.message}`);
      }
      console.log(`  applied  ${m.name} (${Date.now() - t} ms)`);
    }
    if (!pending) console.log("  up to date");
  } finally {
    await client.end();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(`✗ ${e.message}`);
    process.exit(1);
  });
}
