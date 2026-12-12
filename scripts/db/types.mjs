#!/usr/bin/env node
// Regenerate src/server/db-types.ts (Kysely table types) from the live app schemas.
// Run after every new migration: npm run db:types   (CI checks the file is current).
import { spawnSync } from "node:child_process";
import { databaseUrl, loadEnv } from "./migrate.mjs";

loadEnv();
const SCHEMAS = ["identity"]; // add each app schema as its migration lands
const r = spawnSync(
  "npx",
  ["kysely-codegen", "--dialect", "postgres", "--url", databaseUrl(), "--include-pattern", `(${SCHEMAS.join("|")}).*`, "--out-file", "src/server/db-types.ts"],
  { stdio: "inherit", shell: process.platform === "win32" }
);
process.exit(r.status ?? 1);
