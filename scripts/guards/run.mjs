#!/usr/bin/env node
// Project rules that a script can check (D-036: checks over comments).
// Run: npm run guard   (part of npm run check and CI). Each guard prints its findings; any finding fails.
// To add a rule: add a function to GUARDS that returns a list of "file:line message" strings.

import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import path from "node:path";

import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const rel = (f) => path.relative(ROOT, f).split(path.sep).join("/");

function walk(dir, exts, out = []) {
  for (const name of readdirSync(dir)) {
    const f = path.join(dir, name);
    if (statSync(f).isDirectory()) walk(f, exts, out);
    else if (exts.some((e) => name.endsWith(e))) out.push(f);
  }
  return out;
}

const read = (f) => readFileSync(f, "utf8");
const lines = (f) => read(f).split(/\r?\n/);
const SRC = walk(path.join(ROOT, "src"), [".ts", ".tsx"]);

/** Browser code never touches server modules or server secrets. */
function clientCodeStaysClient() {
  const found = [];
  for (const f of SRC) {
    const text = read(f);
    if (!/^\s*["']use client["']/m.test(text)) continue;
    lines(f).forEach((l, i) => {
      // Type-only imports are erased at build time and are fine.
      if (/from\s+["']@\/server\//.test(l) && !/^\s*import\s+type\b/.test(l)) found.push(`${rel(f)}:${i + 1} client component imports server code`);
      const env = l.match(/process\.env\.([A-Z0-9_]+)/);
      if (env && !env[1].startsWith("NEXT_PUBLIC_") && env[1] !== "NODE_ENV")
        found.push(`${rel(f)}:${i + 1} client component reads server env ${env[1]}`);
    });
  }
  return found;
}

/** No "coming soon" wording on screens: unbuilt features carry the shared Demo label instead (D-036). */
function noComingSoonWording() {
  const WORDS = /coming soon|["'>]soon["'<]|not (?:yet )?(?:live|implemented)|isn['’]t live|শীঘ্রই|শিগগির/i;
  const found = [];
  for (const f of SRC) {
    lines(f).forEach((l, i) => {
      const code = l.replace(/\/\/.*$/, "").replace(/^\s*\*.*$/, "").replace(/\/\*.*?\*\//g, "");
      if (WORDS.test(code)) found.push(`${rel(f)}:${i + 1} "${code.trim().slice(0, 90)}"`);
    });
  }
  return found;
}

/**
 * API routes that change data go through src/server/http.ts: jsonBody/readJson (same-origin check + size limit)
 * or crossSiteResponse (no body), or readerWrite (src/server/reader/route.ts, which calls them). Never req.json() directly.
 */
function apiWritesAreChecked() {
  const found = [];
  for (const f of SRC.filter((f) => /[\\/]app[\\/]api[\\/].*route\.ts$/.test(f))) {
    const text = read(f);
    lines(f).forEach((l, i) => {
      if (/\breq(uest)?\.json\(\)/.test(l)) found.push(`${rel(f)}:${i + 1} use jsonBody() from @/server/http`);
    });
    if (/export\s+(async\s+)?function\s+(POST|PUT|PATCH|DELETE)\b/.test(text) && !/\b(jsonBody|readJson|crossSiteResponse|readerWrite)\(/.test(text))
      found.push(`${rel(f)} write handler without a same-origin check (jsonBody / crossSiteResponse / readerWrite)`);
  }
  return found;
}

/** Relative links in the docs point to files that exist. */
function docLinksResolve() {
  const docs = [
    ...walk(path.join(ROOT, "docs"), [".md"]),
    ...["README.md", "PROJECT_STATUS.md", "CLAUDE.md", "catalog/README.md", "catalog/RULES.md"].map((f) => path.join(ROOT, f)),
  ].filter(existsSync);
  const found = [];
  for (const f of docs) {
    lines(f).forEach((l, i) => {
      for (const m of l.matchAll(/\]\(([^)\s]+)\)/g)) {
        const target = m[1].split("#")[0];
        if (!target || /^[a-z]+:/i.test(target)) continue;
        if (!existsSync(path.resolve(path.dirname(f), decodeURI(target)))) found.push(`${rel(f)}:${i + 1} broken link ${m[1]}`);
      }
    });
  }
  return found;
}

const GUARDS = { clientCodeStaysClient, noComingSoonWording, apiWritesAreChecked, docLinksResolve };

let failed = 0;
for (const [name, guard] of Object.entries(GUARDS)) {
  const found = guard();
  if (found.length) {
    failed += found.length;
    console.log(`✗ ${name} (${found.length})`);
    for (const x of found) console.log(`  ${x}`);
  } else console.log(`✓ ${name}`);
}
process.exit(failed ? 1 : 0);
