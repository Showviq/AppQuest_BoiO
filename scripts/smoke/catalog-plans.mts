#!/usr/bin/env node
// Do the catalog's pages and searches still read little of it?
//
//   npm run smoke:plans
//
// Runs the app's own functions against the local catalog, read only, and counts the 8 KB blocks each of their queries
// reads (EXPLAIN). That does not depend on how busy this PC is. Over the limit: an index is no longer used, or a
// subquery reads a whole table. Under a minute; planner settings as on the server (docs/operations/release-catalog.md).

import { AsyncLocalStorage } from "node:async_hooks";
import pg from "pg";
import { databaseUrl, loadEnv } from "../db/migrate.mjs";

loadEnv();
const url = process.env.CATALOG_DATABASE_URL ?? databaseUrl();
if (!/@(127\.0\.0\.1|localhost)[:/]/.test(url)) throw new Error("Only against the database on this PC.");
process.env.CATALOG_DATABASE_URL = url;
process.env.PGOPTIONS =
  "-c default_transaction_read_only=on -c jit=off -c max_parallel_workers_per_gather=0 -c work_mem=4MB -c random_page_cost=1.1 -c effective_cache_size=384MB";
// Next's page cache outside Next: nothing is ever kept, so every query runs.
Object.assign(globalThis, { AsyncLocalStorage, __incrementalCache: { generateSimpleCacheKey: async (k: string) => k, get: async () => null, set: async () => {} } });

const db = await import("@/server/catalog/db");
const { listEntities } = await import("@/server/catalog/entities");

const own = new pg.Client({ connectionString: url, statement_timeout: 20_000 });
await own.connect();
await own.query("SET pg_trgm.word_similarity_threshold = 0.5; SET pg_trgm.similarity_threshold = 0.5");

// pool.query goes through a client as well, so watching the clients sees everything.
type Q = { sql: string; args: unknown[] };
let asked: Q[] = [];
db.catalogPool.on("connect", (client) => {
  const real = client.query.bind(client) as (...a: unknown[]) => unknown;
  (client as unknown as { query: unknown }).query = (...a: unknown[]) => {
    if (typeof a[0] === "string" && /^\s*(SELECT|WITH)\b/i.test(a[0])) asked.push({ sql: a[0], args: Array.isArray(a[1]) ? a[1] : [] });
    return real(...a);
  };
});

async function blocks({ sql, args }: Q): Promise<number> {
  const { rows } = await own.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sql}`, args);
  const top = rows[0]["QUERY PLAN"][0].Plan;
  return top["Shared Hit Blocks"] + top["Shared Read Blocks"];
}

const one = async (sql: string) => String((await own.query(sql)).rows[0].id);
const book = await one("SELECT work_id AS id FROM serving.book_search WHERE visibility = 'listed' AND kind_hint IS NULL ORDER BY edition_count DESC, work_id LIMIT 1");
const author = await one("SELECT author_ids[1] AS id FROM serving.book_search WHERE visibility = 'listed' AND author_ids IS NOT NULL GROUP BY 1 ORDER BY count(*) DESC LIMIT 1");
const publisher = await one("SELECT publisher_id AS id FROM catalog.edition WHERE publisher_id IS NOT NULL GROUP BY 1 ORDER BY count(*) DESC LIMIT 1");
const series = await one("SELECT series_id AS id FROM catalog.series_entry GROUP BY 1 ORDER BY count(*) DESC LIMIT 1");

// What each reads today is printed; the limit leaves the catalog room to grow, and is below what each read before 2027.
const CASES: [name: string, limit: number, run: () => Promise<unknown>][] = [
  ["book with most editions", 8_000, () => db.getWork(book)],
  ["author with most books", 45_000, () => db.getPerson(author)],
  ["author's list", 80_000, () => db.listWorksPage({ author }, 1)],
  ["author's poems", 15_000, () => db.authorPieces(author)],
  ["publisher's list", 80_000, () => db.listWorksPage({ publisher }, 1)],
  ["longest series", 30_000, () => db.getSeries(series)],
  ["popular books", 1_500, () => db.listWorks({ sort: "popular", limit: 16 })],
  ["new books", 1_500, () => db.listWorks({ sort: "newest", limit: 16 })],
  ["last page of all books", 30_000, () => db.listWorks({ offset: 9_980 })],
  ["novels", 4_000, () => db.listWorks({ genre: ["novel"] })],
  ["search: a title", 5_000, () => db.listWorks({ q: "পথের পাঁচালী" })],
  ["search: a typo", 5_000, () => db.listWorks({ q: "পথের পাচালি" })],
  ["search: a typo in English", 5_000, () => db.listWorks({ q: "humayun ahmd" })],
  ["search: a series", 8_000, () => db.listWorks({ q: "misir ali" })],
  ["search: a common word", 80_000, () => db.listWorks({ q: "গল্প" })],
  ["search: two letters", 60_000, () => db.listWorks({ q: "মা" })],
  ["search: nothing like it", 1_500, () => db.listWorks({ q: "zzqxv plmokn" })],
  ["search: a person", 4_000, () => listEntities("person", { q: "humaiun", limit: 4 })],
  ["search: a person, two letters", 8_000, () => listEntities("person", { q: "মা", limit: 4 })],
  ["search: a poem", 4_000, () => db.searchPieces("bidrohi")],
];

// What is kept in memory for everyone (columns, rankings, subjects, poem titles) is not part of any one page.
await Promise.all([db.genreSubjects(["novel"]), listEntities("person", {}), db.searchPieces("xx"), db.popularBooks()]);

let failed = 0;
for (const [name, limit, run] of CASES) {
  asked = [];
  await run();
  const sizes: number[] = [];
  for (const q of asked) sizes.push(await blocks(q));
  const sum = sizes.reduce((a, b) => a + b, 0);
  const ok = sum > 0 && sum <= limit;
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name.padEnd(32)} ${String(sum).padStart(7)} blocks (limit ${limit}) in ${asked.length} queries`);
  if (!ok) console.log(`     largest: ${asked[sizes.indexOf(Math.max(...sizes))]?.sql.replace(/\s+/g, " ").slice(0, 160)}`);
}
await own.end();
await db.catalogPool.end();
console.log(failed ? `${failed} over their limit` : "all within their limits");
process.exit(failed ? 1 : 0);
