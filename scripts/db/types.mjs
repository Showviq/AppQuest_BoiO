#!/usr/bin/env node
// Regenerate src/server/db-types.ts (Kysely table types) from the live app schemas.
// Run after every new migration: npm run db:types   (CI checks the file is current).
import { spawnSync } from "node:child_process";
import { databaseUrl, loadEnv } from "./migrate.mjs";

loadEnv();
const SCHEMAS = ["identity", "library", "social", "ops", "community", "billing"]; // add each app schema as its migration lands
// Run the CLI with node directly (no shell): the pattern's "|" must not reach cmd.exe.
const r = spawnSync(
  process.execPath,
  ["node_modules/kysely-codegen/dist/cli/bin.js", "--dialect", "postgres", "--url", databaseUrl(), "--include-pattern", `(${SCHEMAS.join("|")}).*`, "--out-file", "src/server/db-types.ts"],
  { stdio: "inherit" }
);
process.exit(r.status ?? 1);
