// Documents that stay true: links, names of documents and headings in comments, commands, tables, sizes, decision numbers.
// Each function returns a list of "file:line message" strings; scripts/guards/run.mjs runs them with the others.
// On its own: node scripts/guards/docs.mjs

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SELF = "scripts/guards/docs.mjs";
const at = (f) => path.join(ROOT, f);
const kept = new Map();
const read = (f) => kept.get(f) ?? (kept.set(f, readFileSync(at(f), "utf8").replace(/\r\n/g, "\n")), kept.get(f));
const lines = (f) => read(f).split("\n");
const lineOf = (text, index) => text.slice(0, index).split("\n").length;

/** Files git knows, and new ones in our own folders. Somebody's loose files elsewhere are not ours to judge. */
const git = (...args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 26 }).split("\0").filter(Boolean);
const FILES = [...new Set([...git("ls-files", "-z"), ...git("ls-files", "-z", "-o", "--exclude-standard", "--", "docs/app", "docs/catalog", "docs/operations", "docs/product", "catalog", "scripts", "src", ".claude/skills")])].filter((f) => existsSync(at(f)));
const DOCS = FILES.filter((f) => f.endsWith(".md"));
const DECISIONS = "docs/decisions.md";
/** Applied migrations cannot be edited (checksums), so they keep old names; docs/README.md "Old names" says where those went. */
const CODE = FILES.filter((f) => /\.(ts|tsx|mts|mjs|js|py|sql|sh|css|txt)$/.test(f) && /^(src|scripts|catalog|\.githooks)\/|^[^/]+$/.test(f) && f !== SELF);

/** Relative links lead to files that exist. */
export function docLinksResolve() {
  const found = [];
  for (const f of DOCS)
    lines(f).forEach((l, i) => {
      for (const m of l.matchAll(/\]\(([^)\s]+)\)/g)) {
        const target = m[1].split("#")[0];
        if (!target || /^[a-z]+:/i.test(target)) continue;
        if (!existsSync(path.resolve(path.dirname(at(f)), decodeURI(target)))) found.push(`${f}:${i + 1} broken link ${m[1]}`);
      }
    });
  return found;
}

const headings = (f) => lines(f).filter((l) => /^#{1,6} /.test(l)).map((l) => l.replace(/^#+ /, "").replace(/[`*]/g, "").toLowerCase());
/** Where a name in a text may point: as written from the root, or a document beside the one that names it. */
const findDoc = (name, from) => [name, path.posix.join(path.posix.dirname(from), name), `catalog/${name}`].find((p) => existsSync(at(p)));

/**
 * A document named in code or in a document exists, and a heading named after it in quotes is the start of a heading there:
 *   docs/catalog/types.md "Genres"      [types](types.md) "Scripture"
 * The quoted name may go on in the next comment line.
 */
export function namedDocsExist() {
  const found = [];
  const NAME = /(?<![\w/.-])((?:docs|briefs|catalog\/briefs|db)\/[\w./-]*\.md)\b[`)]*(?:,? "([^"\n]{2,70}(?:\n[^"\n]{1,60})?)")?/g;
  const LINK = /\]\(([^)\s#:]+\.md)\) "([^"\n]{2,70})"/g;
  const check = (f, text, m, name, heading) => {
    const doc = findDoc(name, f);
    if (!doc) return found.push(`${f}:${lineOf(text, m.index)} names ${name}, which does not exist`);
    const want = heading?.replace(/\n\s*(?:#|\/\/|--|\*)?\s*/g, " ").replace(/[`*]/g, "").trim().toLowerCase();
    if (want && !headings(doc).some((h) => h.startsWith(want))) found.push(`${f}:${lineOf(text, m.index)} ${doc} has no heading "${heading.replace(/\s+/g, " ")}"`);
  };
  for (const f of [...CODE, ...DOCS]) {
    const text = read(f);
    for (const m of text.matchAll(NAME)) check(f, text, m, m[1], m[2]);
    if (f.endsWith(".md")) for (const m of text.matchAll(LINK)) check(f, text, m, m[1], m[2]);
  }
  return found;
}

/** Commands in documents exist: npm scripts, sub-commands and modules of the catalog's tools. */
export function namedCommandsExist() {
  const scripts = JSON.parse(read("package.json")).scripts;
  const main = read("catalog/boio_catalog/__main__.py");
  const subs = new Set([...main.matchAll(/add_parser\(\s*"([\w-]+)"|cmd == "([\w-]+)"|argv\[1\] == "([\w-]+)"/g)].map((m) => m[1] ?? m[2] ?? m[3]));
  for (const m of main.matchAll(/argv\[1(?::2)?\] in [([]([^)\]]+)[)\]]/g)) for (const s of m[1].matchAll(/"([\w-]+)"/g)) subs.add(s[1]);
  const found = [];
  for (const f of DOCS)
    lines(f).forEach((l, i) => {
      for (const m of l.matchAll(/\bnpm run (?:--silent )?([a-z][\w:-]*[\w])/g)) if (!scripts[m[1]]) found.push(`${f}:${i + 1} npm run ${m[1]} is not in package.json`);
      for (const m of l.matchAll(/-m boio_catalog\.([\w.]*\w)/g)) if (!existsSync(at(`catalog/boio_catalog/${m[1].replaceAll(".", "/")}.py`))) found.push(`${f}:${i + 1} boio_catalog.${m[1]} is not a module`);
      for (const m of l.matchAll(/-m boio_catalog ([a-z][\w-]*)/g))
        if (!subs.has(m[1]) && !existsSync(at(`catalog/boio_catalog/${m[1].replaceAll("-", "_")}.py`))) found.push(`${f}:${i + 1} boio_catalog ${m[1]} is not a command`);
    });
  return found;
}

/** Ways of working that are gone: no document may teach them again. docs/decisions.md tells their story. */
const GONE = [
  [/(?<!api)\/admin\/catalog/, "staff pages are under /staff"],
  [/boio_catalog (?:build|series)\b/, "the catalog is corrected (desk apply), never rebuilt"],
  [/\b(?:next|every|each) build\b|\bafter (?:a|the) build\b/i, "there is no catalog build any more"],
  [/PROJECT_STATUS|CATALOGING\.md|WORKPLAN\.md|RULES\.md|COVER-MARKS|docs\/\d\d-/, "an old document name"],
];
export function goneWaysStayGone() {
  const found = [];
  for (const f of DOCS.filter((f) => f !== DECISIONS))
    lines(f).forEach((l, i) => {
      for (const [word, why] of GONE) if (word.test(l)) found.push(`${f}:${i + 1} "${l.match(word)[0]}": ${why}`);
    });
  return found;
}

/** A document that is read before work is short. Longer ones are named here with the reason. */
const KB = 1024;
const SIZES = {
  "CLAUDE.md": [4 * KB, "read in every session"],
  [DECISIONS]: [40 * KB, "all decisions in one place"],
  "catalog/briefs/author-verifier.md": [15 * KB, "the only file its reader gets"],
};
export function docsStayShort() {
  const found = [];
  for (const f of DOCS) {
    const [max] = SIZES[f] ?? [12 * KB];
    const size = Buffer.byteLength(read(f));
    if (size > max) found.push(`${f} has ${(size / KB).toFixed(1)} KB, at most ${max / KB}: shorten it, or split it by task`);
  }
  for (const f of Object.keys(SIZES)) if (!existsSync(at(f))) found.push(`${SELF} SIZES names ${f}, which is gone`);
  return found;
}

/** Tables of the app that documents name in backticks exist (src/server/db-types.ts). Functions are written with (). */
const FUNCTIONS = new Set(["social.can_view"]);
export function namedTablesExist() {
  const types = read("src/server/db-types.ts");
  const tables = new Set([...types.slice(types.indexOf("export interface DB ")).matchAll(/"([a-z_]+\.[a-z_]+)"/g)].map((m) => m[1]));
  const found = [];
  for (const f of DOCS)
    lines(f).forEach((l, i) => {
      for (const m of l.matchAll(/`((?:identity|library|social|community|billing|ops)\.[a-z_]+)(\.[a-z_]+)?`/g))
        if (!tables.has(m[1]) && !FUNCTIONS.has(m[1])) found.push(`${f}:${i + 1} there is no table ${m[1]}`);
    });
  return found;
}

/** Every setting the app reads stands in .env.example. */
const NOT_OURS = /^(NODE_ENV|PORT|NEXT_(?!PUBLIC_).*)$/;
export function envIsDocumented() {
  const example = read(".env.example");
  const seen = new Map();
  for (const f of FILES.filter((f) => /^src\/.*\.tsx?$|^next\.config\.ts$/.test(f)))
    for (const m of read(f).matchAll(/process\.env\.([A-Z][A-Z0-9_]*)|\b(?:required|optional)\("([A-Z][A-Z0-9_]*)"\)/g)) seen.set(m[1] ?? m[2], f);
  return [...seen].filter(([name]) => !NOT_OURS.test(name) && !new RegExp(`\\b${name}=`).test(example)).map(([name, f]) => `.env.example lacks ${name} (read in ${f})`);
}

/** Files that documents name in backticks exist. Patterns, folders made by a run and private folders are left alone. */
export function namedFilesExist() {
  const found = [];
  for (const f of DOCS.filter((f) => f !== DECISIONS))
    lines(f).forEach((l, i) => {
      for (const m of l.matchAll(/`((?:src|docs|db|scripts|catalog|public|\.claude|\.githooks)\/[^`\s:]*)`/g)) {
        if (/[*<>{}…]|NNNN/.test(m[1])) continue;
        if (!existsSync(at(m[1]))) found.push(`${f}:${i + 1} ${m[1]} does not exist`);
      }
    });
  return found;
}

/** Decision numbers in code lead somewhere: to the index of docs/decisions.md, or to a new entry; and the index leads to entries that exist. */
export function decisionNumbersLead() {
  const text = read(DECISIONS);
  const entries = new Set([...text.matchAll(/^### ([A-Z]\d+)\b/gm)].map((m) => m[1]));
  const index = new Map();
  for (const m of text.matchAll(/^- (D-\d{3})\b(.*)$/gm)) index.set(m[1], m[2]);
  const since = text.match(/^## Since the last review\n([\s\S]*?)^## /m)?.[1] ?? "";
  for (const m of since.matchAll(/^(?:#+ |\*\*).*?(D-\d{3})\b/gm)) index.set(m[1], "");
  const found = [];
  for (const [d, rest] of index) for (const m of rest.matchAll(/\b([PMRAUCKNSE]\d+)\b/g)) if (!entries.has(m[1])) found.push(`${DECISIONS} index: ${d} leads to ${m[1]}, which does not exist`);
  for (const f of CODE) {
    const code = read(f);
    for (const m of code.matchAll(/\bD-(\d{3})\b/g)) if (!index.has(m[0])) found.push(`${f}:${lineOf(code, m.index)} ${m[0]} is not in ${DECISIONS}`);
  }
  for (const f of [...CODE, ...DOCS]) {
    const code = read(f);
    for (const m of code.matchAll(/docs\/decisions\.md ([A-Z]\d+)\b|decisions\.md\) ([A-Z]\d+)\b/g)) if (!entries.has(m[1] ?? m[2])) found.push(`${f}:${lineOf(code, m.index)} ${DECISIONS} has no entry ${m[1] ?? m[2]}`);
  }
  return found;
}

export const DOC_GUARDS = { docLinksResolve, namedDocsExist, namedCommandsExist, goneWaysStayGone, docsStayShort, namedTablesExist, envIsDocumented, namedFilesExist, decisionNumbersLead };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let failed = 0;
  for (const [name, guard] of Object.entries(DOC_GUARDS)) {
    const found = guard();
    failed += found.length;
    console.log(`${found.length ? "✗" : "✓"} ${name}${found.length ? ` (${found.length})` : ""}`);
    for (const x of found) console.log(`  ${x}`);
  }
  process.exit(failed ? 1 : 0);
}
