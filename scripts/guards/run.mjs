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

/**
 * Every API write knows who is calling: a session check (readerWrite, getSession, getSessionUserId,
 * getStaff) or an entry here saying why it is open. An entry that no longer matches a public route fails too,
 * so this list can't go stale.
 */
const PUBLIC_WRITES = {
  "auth/login": "signs in; rate limited",
  "auth/logout": "clears the caller's own session cookie",
  "auth/otp/request": "starts sign-up; rate limited in otp-flow by phone and IP",
  "auth/otp/verify": "finishes sign-up; attempts limited in otp-flow",
  "auth/password/forgot": "starts a password reset; rate limited in otp-flow",
  "applink/subscription/notify": "Applink's server callback; only a hint, the status is read back from Applink",
  "applink/caas/charging-notification": "Applink's charging callback; matches a tip only by its server-only externalTrxId",
  "catalog/link-issue": "anonymous wrong-link report; rate limited",
  "dev/applink/[...path]": "local Applink mock; 404 in production",
};
function apiWritesKnowTheCaller() {
  const found = [];
  const open = new Set();
  for (const f of SRC.filter((f) => /[\\/]app[\\/]api[\\/].*route\.ts$/.test(f))) {
    const text = read(f);
    if (!/export\s+(async\s+)?function\s+(POST|PUT|PATCH|DELETE)\b/.test(text)) continue;
    const route = rel(f).replace(/^src\/app\/api\//, "").replace(/\/route\.ts$/, "");
    const checked = /\b(readerWrite|getSession|getSessionUserId|getStaff)\(/.test(text);
    if (checked) continue;
    if (PUBLIC_WRITES[route]) open.add(route);
    else found.push(`${rel(f)} write handler with no session check (add one, or list it in PUBLIC_WRITES with the reason)`);
  }
  for (const r of Object.keys(PUBLIC_WRITES)) if (!open.has(r)) found.push(`scripts/guards/run.mjs PUBLIC_WRITES lists ${r}, which is gone or now checks the session: remove it`);
  return found;
}

/**
 * Comments that go stale: a TODO names what it waits for (TODO(app DB): …), and code that already
 * talks to the database (imports me-data) doesn't say it stays on the device "until the backend".
 */
function commentsStayTrue() {
  const found = [];
  for (const f of SRC) {
    const text = read(f);
    const usesDb = /@\/components\/me-data|@\/server\/db\b/.test(text);
    lines(f).forEach((l, i) => {
      const c = l.match(/(\/\/|\/\*|^\s*\*)(.*)$/)?.[2] ?? "";
      if (/\b(TODO|FIXME|XXX)\b(?!\()/.test(c)) found.push(`${rel(f)}:${i + 1} TODO without what it waits for: TODO(<what>): …`);
      if (usesDb && /until the backend|until there is a backend|backend (does not|doesn't) exist/i.test(c))
        found.push(`${rel(f)}:${i + 1} says "until the backend" but this file already uses the database`);
    });
  }
  return found;
}

/**
 * Lists of what readers write are paged by cursor (src/server/reader/paging.ts, D-112): OFFSET reads and throws away
 * every row before the page, and repeats or skips rows when something is posted meanwhile.
 */
const OFFSET_ALLOWED = {
  "src/server/reader/match.ts": "one book's readers end at BOOK_POOL, undated books are one person's own",
  "src/server/reader/posts.ts": "only verified authors and publishers post: few rows",
  "src/server/reader/threads.ts": "one group's threads",
};
function listsPageByCursor() {
  const found = [];
  for (const f of SRC) {
    if (!rel(f).startsWith("src/server/reader/") || rel(f) in OFFSET_ALLOWED) continue;
    lines(f).forEach((l, i) => {
      if (/\bOFFSET\b|\.offset\(/.test(l.replace(/^\s*(\*|\/\/).*$/, ""))) found.push(`${rel(f)}:${i + 1} OFFSET: continue after the last row instead (paging.ts)`);
    });
  }
  return found;
}

/**
 * Which spelling of a writer's name is shown is decided in one place each (D-118): NAME in server/catalog/db.ts,
 * lib/names.ts and components/names.tsx on screen. A book's title is the same in both languages.
 */
const NAMES_ALLOWED = {
  "src/server/catalog/db.ts": "defines NAME",
  "src/server/catalog/review.ts": "staff pages show what is stored",
  "src/server/catalog/page-meta.ts": "link previews name both spellings",
  "src/server/reader/talk.ts": "a notice about a page, publisher or person alike",
  "src/server/reader/posts.ts": "authors who post here write in Bangla; the screen gets both spellings",
  "src/lib/names.ts": "defines the rule",
};
function namesDecidedOnce() {
  const found = [];
  for (const f of SRC) {
    if (rel(f) in NAMES_ALLOWED) continue;
    lines(f).forEach((l, i) => {
      if (/name_bn\s*\?\?\s*[\w.]*name_rom|coalesce\([\w.]*name_bn, ?[\w.]*name_rom\)/.test(l)) found.push(`${rel(f)}:${i + 1} picks a spelling itself: use useNames() or NAME()`);
      if (/\.tsx$/.test(f) && /\$\{(?:\w+\.)*(?:b|book|w|h)\??\.authors?\}|^\s*(?:\w+\.)*(?:b|book)\.author\s*$|>\{(?:\w+\.)*(?:b|book|w|h)\??\.authors?(?:\s*\?\?[^}]*)?\}/.test(l)) found.push(`${rel(f)}:${i + 1} shows the Bangla view's name in both languages: use <By b={…} /> or useNames().by()`);
      if (/\bt\(\s*[\w.?]*titleAlt\b|["'`][^"'`]*\$\{[\w.?]*titleAlt/.test(l) && !/lib\/search\.ts$/.test(rel(f))) found.push(`${rel(f)}:${i + 1} another title for the English view: a book's title is the same in both`);
    });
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

const GUARDS = { clientCodeStaysClient, noComingSoonWording, apiWritesAreChecked, apiWritesKnowTheCaller, commentsStayTrue, listsPageByCursor, namesDecidedOnce, docLinksResolve };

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
