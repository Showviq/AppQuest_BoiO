#!/usr/bin/env node
// Do the readers' lists stay fast when there are many readers? (D-112)
//
//   npm run scale               make a database of made-up readers, check every list, drop it again
//   npm run scale -- --keep     leave the database, for the next run or for looking around
//   npm run scale -- --users 200000
//
// Two questions per list, neither of which depends on how busy this PC is:
//  * How much does it read? PostgreSQL reads 8 KB blocks; EXPLAIN counts them. A list that follows an index reads a
//    few hundred whatever the size of the table, one that lost its index reads all of it. Each list has a limit.
//  * Is it still the right list? The fast query is compared with a slow, obvious one that sorts everything.
//
// Its own database (boio_scale) beside the local one; the real one is only read, for book ids that exist.

import { spawnSync } from "node:child_process";
import pg from "pg";
import type { ActivityPage } from "@/lib/activity";
import { type BookCaps, bookType, capsOf } from "@/lib/book-types";
import { databaseUrl, loadEnv } from "./migrate.mjs";

const NAME = "boio_scale";
loadEnv();
const local = databaseUrl();
if (!/@(127\.0\.0\.1|localhost)[:/]/.test(local)) throw new Error("Only against the database on this PC.");
const scaleUrl = Object.assign(new URL(local), { pathname: `/${NAME}` }).toString();
process.env.CATALOG_DATABASE_URL ??= local;
process.env.APP_DATABASE_URL = scaleUrl;

const arg = (name: string) => process.argv.indexOf(`--${name}`);
const USERS = arg("users") > 0 ? Math.max(1000, Number(process.argv[arg("users") + 1]) || 0) : 50_000;
const KEEP = arg("keep") > 0;

const main = new pg.Client({ connectionString: local });
await main.connect();
const there = (await main.query("SELECT 1 FROM pg_database WHERE datname = $1", [NAME])).rowCount;
if (!there) await main.query(`CREATE DATABASE ${NAME}`);
const works = (await main.query("SELECT work_id::text AS id FROM serving.book_search ORDER BY work_id LIMIT 5000")).rows.map((r) => r.id as string);

const sc = new pg.Client({ connectionString: scaleUrl });
await sc.connect();
// App queries join a few catalog tables: the same tables, empty, are enough.
const shapes = (await main.query(`SELECT c.relname AS name, string_agg(format('%I %s', a.attname, CASE WHEN t.typnamespace = 'pg_catalog'::regnamespace THEN format_type(a.atttypid, a.atttypmod) ELSE 'text' END), ', ' ORDER BY a.attnum) AS cols
  FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped JOIN pg_type t ON t.oid = a.atttypid
  WHERE c.relnamespace = 'catalog'::regnamespace AND c.relkind IN ('r', 'v', 'm') GROUP BY 1`)).rows as { name: string; cols: string }[];
await sc.query(["CREATE SCHEMA IF NOT EXISTS catalog", ...shapes.map((x) => `CREATE TABLE IF NOT EXISTS catalog."${x.name}" (${x.cols})`)].join(";"));
const migrated = spawnSync(process.execPath, ["scripts/db/migrate.mjs"], { env: process.env, encoding: "utf8" });
if (migrated.status) throw new Error(migrated.stdout + migrated.stderr);

async function fill() {
  console.log(`Filling ${NAME}: ${USERS.toLocaleString("en")} readers …`);
  const run = (sql: string, args: unknown[] = []) => sc.query(sql, args);
  await run("CREATE TABLE IF NOT EXISTS public.w (n int PRIMARY KEY, id uuid)");
  await run("TRUNCATE public.w");
  await run("INSERT INTO public.w SELECT n, id FROM unnest($1::uuid[]) WITH ORDINALITY t(id, n)", [works]);
  // Same made-up numbers every time. Triggers are off while filling; the counters are worked out after.
  await run("SELECT setseed(0.42)");
  await run("SET session_replication_role = replica");
  const W = works.length;
  // A few books and readers get most of everything, as in life: random() ^ 3 crowds towards 1.
  const work = `(SELECT id FROM public.w WHERE n = 1 + floor(${W} * power(r.a, 3))::int)`;
  const ago = "now() - power(r.b, 2) * interval '700 days'";
  await run(`CREATE TEMP TABLE u AS SELECT i AS n, gen_random_uuid() AS id FROM generate_series(1, ${USERS}) i`);
  await run("CREATE UNIQUE INDEX ON u (n)");
  await run("ANALYZE u");
  const user = `(SELECT id FROM u WHERE u.n = 1 + floor(${USERS} * power(r.c, 2))::int)`;
  await run(`INSERT INTO identity.app_user (id, handle, display_name, is_private, created_at)
    SELECT id, 'reader' || n, 'Reader ' || n, n > 1 AND n % 20 = 0, now() - n * interval '1 minute' FROM u`);
  const rows = (n: number) => `(SELECT i, random() AS a, random() AS b, random() AS c, random() AS d, random() AS e FROM generate_series(1, ${n}) i) r`;
  await run(`INSERT INTO library.log (user_id, work_id, rating, review, has_spoiler, finished_on, created_at, heart_count, is_earlier, video_id)
    SELECT ${user}, ${work}, 1 + floor(r.d * 10)::int, CASE WHEN r.i % 3 = 0 THEN 'A review, number ' || r.i || repeat(' and more to say', 20) END, r.i % 30 = 0,
           CASE WHEN r.i % 5 > 0 THEN (${ago})::date END, ${ago}, CASE WHEN r.i % 3 = 0 THEN floor(power(r.e, 12) * 400)::int ELSE 0 END, true,
           CASE WHEN r.i % 300 = 0 THEN 'dQw4w9WgXcQ' END
    FROM ${rows(USERS * 10)}`);
  await run(`INSERT INTO library.highlight (id, user_id, work_id, body, created_at, heart_count, visibility, has_spoiler)
    SELECT gen_random_uuid(), ${user}, ${work}, 'A line worth keeping, number ' || r.i, ${ago}, floor(power(r.e, 12) * 400)::int, CASE WHEN r.i % 7 = 0 THEN 'private' ELSE 'public' END, r.i % 30 = 0
    FROM ${rows(USERS * 3)}`);
  await run(`INSERT INTO library.entry (user_id, work_id, status, rating, updated_at)
    SELECT ${user}, ${work}, (ARRAY['want','reading','read','read','read'])[1 + r.i % 5], 1 + floor(r.d * 10)::int, ${ago} FROM ${rows(USERS * 6)} ON CONFLICT DO NOTHING`);
  await run(`INSERT INTO social.activity (actor_id, verb, work_id, created_at)
    SELECT e.user_id, 'want', e.work_id, e.updated_at FROM library.entry e WHERE e.status = 'want'`);
  await run(`INSERT INTO social.follow (follower_id, followee_id, status, created_at)
    SELECT a, b, 'accepted', at FROM (SELECT (SELECT id FROM u WHERE u.n = 1 + floor(${USERS} * r.a)::int) AS a, ${user} AS b, ${ago} AS at FROM ${rows(USERS * 8)}) x WHERE a <> b ON CONFLICT DO NOTHING`);
  // Reader 1 follows many people, and looks at everything below.
  await run("INSERT INTO social.follow (follower_id, followee_id, status, created_at) SELECT (SELECT id FROM u WHERE n = 1), id, 'accepted', now() - n * interval '1 minute' FROM u WHERE n BETWEEN 2 AND 501 ON CONFLICT DO NOTHING");
  await run("INSERT INTO social.block (blocker_id, blocked_id) SELECT id, (SELECT id FROM u WHERE n = 1) FROM u WHERE n BETWEEN 600 AND 620");
  await run(`INSERT INTO social.shelf (owner_id, name, description, themes, save_count, created_at) SELECT ${user}, 'Shelf ' || r.i, 'Books for the ' || CASE WHEN r.i % 100 = 0 THEN 'rainy' ELSE 'long' END || ' evenings', CASE WHEN r.i % 1000 = 0 THEN '{horror}' WHEN r.i % 3 = 0 THEN '{novel,classics}' ELSE '{poetry}' END::text[], floor(power(r.e, 12) * 400)::int, ${ago} FROM ${rows(USERS)}`);
  await run(`INSERT INTO social.shelf_item (shelf_id, work_id, position) SELECT s.id, w.id, k FROM (SELECT id, floor(random() * ${W - 10})::int AS at FROM social.shelf) s, generate_series(1, 6) k JOIN LATERAL (SELECT 1) l ON true JOIN public.w w ON true WHERE w.n = s.at + k`);
  await run("SET session_replication_role = origin");
  await run("ANALYZE");
  await run("SELECT library.recount_work_stats()");
  await run(`INSERT INTO library.user_stats (user_id, books_read, reviews, followers, following)
    SELECT u.id, coalesce(e.n, 0), coalesce(l.n, 0), coalesce(a.n, 0), coalesce(b.n, 0) FROM u
    LEFT JOIN (SELECT user_id AS id, count(*) AS n FROM library.entry WHERE status = 'read' GROUP BY 1) e USING (id)
    LEFT JOIN (SELECT user_id AS id, count(*) AS n FROM library.log WHERE review IS NOT NULL GROUP BY 1) l USING (id)
    LEFT JOIN (SELECT followee_id AS id, count(*) AS n FROM social.follow GROUP BY 1) a USING (id)
    LEFT JOIN (SELECT follower_id AS id, count(*) AS n FROM social.follow GROUP BY 1) b USING (id)`);
  await run("CREATE TABLE public.filled AS SELECT $1::int AS n", [USERS]);
  await run("VACUUM ANALYZE");
}
// Written last: a database whose filling was interrupted is not used.
const have = (await sc.query("SELECT to_regclass('public.filled') IS NOT NULL AS ok")).rows[0].ok ? (await sc.query("SELECT n FROM public.filled")).rows[0].n : 0;
if (have !== USERS) {
  const some = (await sc.query("SELECT 1 FROM identity.app_user LIMIT 1")).rowCount;
  if (some) throw new Error(`${NAME} holds ${have || "an unfinished set of"} readers. Drop it first (DROP DATABASE ${NAME})${have ? `, or pass --users ${have}` : ""}.`);
  const from = Date.now();
  await fill();
  console.log(`  ${Math.round((Date.now() - from) / 1000)} s`);
}

// ── Measuring: every query the server sends to the made-up database is asked again under EXPLAIN ──
type Sent = { text: string; values: unknown[] };
let sent: Sent[] | null = null;
const proto = pg.Client.prototype as unknown as { query: (...a: unknown[]) => unknown };
const send = proto.query;
proto.query = function (this: pg.Client, ...a: unknown[]) {
  if (sent && this !== sc && this.database === NAME && typeof a[0] === "string") sent.push({ text: a[0], values: (a[1] as unknown[]) ?? [] });
  return send.apply(this, a);
};
type Plan = { "Shared Hit Blocks": number; "Shared Read Blocks": number };

let failures = 0;
const say = (ok: boolean, line: string) => {
  console.log(`${ok ? "✓" : "✗"} ${line}`);
  if (!ok) failures++;
};
async function measure<T>(name: string, max: number, run: () => Promise<T>): Promise<T> {
  await run(); // connections and first plans are not what is measured
  sent = [];
  const from = performance.now();
  const out = await run();
  const took = performance.now() - from;
  const queries = sent;
  sent = null;
  let blocks = 0;
  let worst = { blocks: 0, text: "" };
  for (const q of queries) {
    const { rows } = await sc.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${q.text}`, q.values);
    const p = rows[0]["QUERY PLAN"][0].Plan as Plan;
    const b = p["Shared Hit Blocks"] + p["Shared Read Blocks"];
    blocks += b;
    if (b > worst.blocks) worst = { blocks: b, text: q.text };
  }
  say(blocks <= max, `${name.padEnd(42)} ${String(blocks).padStart(7)} blocks (limit ${max}) · ${queries.length} queries · ${Math.round(took)} ms`);
  if (blocks > max) console.log(`    most in: ${worst.text.replace(/\s+/g, " ").slice(0, 600)}`);
  return out;
}

const { browseBooks, browseOf, browsePage } = await import("@/server/reader/browse");
const { activityPage } = await import("@/server/reader/feed");
const { profileItems, readerProfile } = await import("@/server/reader/profile");
const { followList, namesOf } = await import("@/server/reader/people");
const { findShelves, moreShelves, exploreShelves, popularShelves, shelvesWith, savedShelves } = await import("@/server/reader/shelf-lists");
const { findReaders } = await import("@/server/reader/match");

const one = async (sql: string) => (await sc.query(sql)).rows[0].id as string;
const me = await one("SELECT id FROM identity.app_user WHERE handle = 'reader1'");
const topBook = await one("SELECT work_id AS id FROM library.work_stats ORDER BY review_count DESC LIMIT 1");
const topReader = await one("SELECT u.handle::text AS id FROM library.user_stats s JOIN identity.app_user u ON u.id = s.user_id WHERE NOT u.is_private AND u.handle <> 'reader1' ORDER BY s.followers DESC LIMIT 1");
const q = (s: string) => browseOf(new URLSearchParams(s));
const PAGE = 20;
/** The cursor `pages` further on, and the ids passed. */
async function walk(ask: (before: string | null) => Promise<ActivityPage>, pages: number) {
  const ids: string[] = [];
  let next: string | null = null;
  for (let i = 0; i < pages; i++) {
    const page = await ask(next);
    ids.push(...page.items.map((x) => x.id));
    next = page.next;
    if (!next) break;
  }
  return { ids, next };
}

console.log("\nHow much each list reads");
for (const [who, viewer] of [["signed in", me], ["signed out", null]] as const) {
  for (const kind of ["reviews", "highlights"]) {
    for (const sort of ["popular", "recent"]) {
      const b = q(`kind=${kind}&sort=${sort}`);
      await measure(`${kind}, ${sort}, ${who}`, 4000, () => browsePage(viewer, b, null, PAGE));
    }
  }
}
const shelfWalks: Record<string, string[]> = {};
const far = await walk((c) => browsePage(me, q("kind=reviews"), c, 100), 20);
await measure("reviews, popular, after 2,000 of them", 12000, () => browsePage(me, q("kind=reviews"), far.next, PAGE));
const farRecent = await walk((c) => browsePage(me, q("kind=reviews&sort=recent"), c, 100), 20);
await measure("reviews, recent, after 2,000 of them", 4000, () => browsePage(me, q("kind=reviews&sort=recent"), farRecent.next, PAGE));
await measure("reviews of the most reviewed book", 12000, () => browsePage(me, q(`kind=reviews&book=${topBook}`), null, PAGE));
await measure("reviews of an author's 60 books", 25000, () => browsePage(me, q(`kind=reviews&sort=recent&books=${works.slice(100, 160).join()}`), null, PAGE));
await measure("reviews with a video, popular", 4000, () => browsePage(me, q("kind=reviews&video=1"), null, PAGE));
await measure("reviews with a video, recent", 4000, () => browsePage(me, q("kind=reviews&video=1&sort=recent"), null, PAGE));
// Counts every video there is: fine while they are thousands, not hundreds of thousands.
await measure("which books have videos", 20000, () => browseBooks(me, q("kind=reviews&video=1")));
await measure("reviews, people I follow (500)", 30000, () => browsePage(me, q("kind=reviews&who=following"), null, PAGE));
await measure("which books have reviews", 60000, () => browseBooks(me, q("kind=reviews")));
// Grows with the people I follow (here 500 of the most active), not with how many readers there are.
await measure("Activity, 500 people followed", 50000, () => activityPage(me, null, PAGE));
await measure("a profile", 4000, () => readerProfile(me, topReader));
for (const list of ["diary", "reviews", "highlights", "shelves"] as const) await measure(`a profile's ${list}`, 4000, () => profileItems(me, topReader, list, null, PAGE));
await measure("followers of the most followed", 4000, () => followList(me, topReader, "followers", null, PAGE));
await measure("100 names", 4000, () => namesOf(me, Array.from({ length: 100 }, (_, i) => `reader${i + 2}`)));
await measure("most saved shelves", 4000, () => popularShelves(null));
await sc.query("INSERT INTO social.shelf_save (user_id, shelf_id) SELECT $1, id FROM (SELECT id FROM social.shelf ORDER BY save_count DESC LIMIT 200) s ON CONFLICT DO NOTHING", [me]);
await measure("shelves I saved (200)", 12000, () => savedShelves(me));
await measure("shelves found by name", 20000, () => findShelves(me, "rainy"));
for (const sort of ["popular", "new"] as const) {
  for (const theme of [null, "novel", "horror"]) await measure(`all shelves, ${sort}, ${theme ?? "every genre"}`, 6000, () => exploreShelves(me, { sort, theme, before: null, limit: PAGE }));
  const farShelf = await walk((c) => exploreShelves(me, { sort, theme: null, before: c, limit: 100 }), 20);
  await measure(`all shelves, ${sort}, after 2,000 of them`, 6000, () => exploreShelves(me, { sort, theme: null, before: farShelf.next, limit: PAGE }));
  shelfWalks[sort] = farShelf.ids;
}
await measure("shelves with the most shelved book", 12000, () => shelvesWith(me, topBook));
await measure("more shelves", 4000, async () => moreShelves(me, await one("SELECT id FROM social.shelf LIMIT 1")));
await measure("readers found by name", 20000, () => findReaders(me, "reader4999"));

console.log("\nIs it the right list?");
const same = (name: string, fast: string[], slow: string[]) => {
  const at = slow.findIndex((x, i) => x !== fast[i]);
  say(slow.length > 0 && fast.length >= slow.length && at < 0, `${name}: the same ${slow.length} in the same order${at < 0 ? "" : `, until ${at}`}`);
};
// A book the catalog doesn't show has no card, so what readers wrote about it is in no list. Nor is a review or a
// highlight of a book whose type takes none (lib/book-types.ts).
const { getWorkHitsAsAsked } = await import("@/server/catalog/db");
const allBooks = (await sc.query("SELECT id FROM public.w")).rows.map((r) => r.id as string);
const hasCard = new Map<string, BookCaps>();
for (let i = 0; i < allBooks.length; i += 1000) for (const h of await getWorkHitsAsAsked(allBooks.slice(i, i + 1000))) hasCard.set(h.work_id, capsOf(bookType(h.kind_hint)));
const without = { reviews: allBooks.filter((id) => !hasCard.get(id)?.review), highlights: allBooks.filter((id) => !hasCard.get(id)?.highlight), any: allBooks.filter((id) => !hasCard.has(id)) };
const asked = Number(far.next!.split("_")[3]);
for (const kind of ["reviews", "highlights"] as const) {
  const table = kind === "reviews" ? "library.log" : "library.highlight";
  // My own highlight of any book stays in my lists.
  const which = kind === "reviews" ? "x.review IS NOT NULL AND x.user_id <> $1 AND x.work_id <> ALL($3::uuid[])" : "x.visibility = 'public' AND (x.work_id <> ALL($3::uuid[]) OR (x.user_id = $1 AND x.work_id <> ALL($4::uuid[])))";
  const slow = async (now: number, extra = "true", order = "x.heart_count * CASE WHEN x.created_at >= $2::timestamptz THEN 4 ELSE 1 END DESC,") =>
    (await sc.query(`SELECT x.id FROM ${table} x WHERE ${which} AND x.deleted_at IS NULL AND x.hidden_at IS NULL AND $2::timestamptz IS NOT NULL AND $4::uuid[] IS NOT NULL AND ${extra} AND social.can_view($1, x.user_id)
      ORDER BY ${order} x.created_at DESC, x.id DESC LIMIT 1500`, [me, new Date(now - 30 * 86_400_000), without[kind], without.any])).rows.map((r) => r.id as string);
  const check = async (name: string, query: string, extra?: string, order?: string) => {
    const first = await browsePage(me, q(query), null, 1);
    const now = first.next ? Number(first.next.split("_")[3]) : asked;
    const rest = await walk((c) => browsePage(me, q(query), c ?? first.next, 97), 16);
    same(name, [...first.items.map((i) => i.id), ...rest.ids].slice(0, 1500), await slow(now, extra, order));
  };
  await check(`${kind}, popular`, `kind=${kind}`);
  await check(`${kind}, recent`, `kind=${kind}&sort=recent`, "true", "");
  await check(`${kind} of a book`, `kind=${kind}&book=${topBook}`, `x.work_id = '${topBook}'`);
  if (kind === "reviews") {
    await check("videos, popular", "kind=reviews&video=1", "x.video_id IS NOT NULL");
    await check("videos, recent", "kind=reviews&video=1&sort=recent", "x.video_id IS NOT NULL", "");
  }
  await check(`${kind} of people I follow, popular`, `kind=${kind}&who=following&sort=popular`, "x.user_id IN (SELECT followee_id FROM social.follow WHERE follower_id = $1 AND status = 'accepted')");
}
for (const [sort, order] of [["popular", "s.save_count DESC, s.id"], ["new", "s.created_at DESC, s.id DESC"]])
  same(`shelves, ${sort}`, shelfWalks[sort], (await sc.query(`SELECT s.id FROM social.shelf s WHERE s.is_public AND s.deleted_at IS NULL AND s.hidden_at IS NULL AND social.can_view($1, s.owner_id) ORDER BY ${order} LIMIT 1500`, [me])).rows.map((r) => r.id as string));
const feed = await walk((c) => activityPage(me, c, 97), 12);
const slowFeed = (await sc.query(`
  WITH who AS (SELECT f.followee_id AS id FROM social.follow f WHERE f.follower_id = $1 AND f.status = 'accepted' AND social.can_view($1, f.followee_id))
  SELECT id FROM (
    SELECT l.id, CASE WHEN l.review IS NOT NULL THEN l.created_at ELSE least(l.created_at, ((l.finished_on + 1)::timestamp AT TIME ZONE 'Asia/Dhaka') - interval '1 second') END AS at
      FROM library.log l JOIN who ON who.id = l.user_id WHERE l.deleted_at IS NULL AND l.hidden_at IS NULL AND l.work_id <> ALL($4::uuid[])
        AND ((l.review IS NOT NULL AND l.work_id <> ALL($2::uuid[])) OR (l.state = 'finished' AND l.finished_on IS NOT NULL))
    UNION ALL SELECT a.id, a.created_at FROM social.activity a JOIN who ON who.id = a.actor_id WHERE a.verb = 'want' AND a.deleted_at IS NULL AND a.work_id <> ALL($4::uuid[])
      AND EXISTS (SELECT 1 FROM library.entry e WHERE e.user_id = a.actor_id AND e.work_id = a.work_id AND e.status = 'want')
    UNION ALL SELECT h.id, h.created_at FROM library.highlight h JOIN who ON who.id = h.user_id WHERE h.visibility = 'public' AND h.deleted_at IS NULL AND h.hidden_at IS NULL AND h.work_id <> ALL($3::uuid[])
    UNION ALL SELECT s.id, s.created_at FROM social.shelf s JOIN who ON who.id = s.owner_id WHERE s.is_public AND s.deleted_at IS NULL AND s.hidden_at IS NULL) x
  ORDER BY at DESC, id DESC LIMIT 1000`, [me, without.reviews, without.highlights, without.any])).rows.map((r) => r.id as string);
same("Activity", feed.ids, slowFeed);

await sc.end();
const { db } = await import("@/server/db");
await db.destroy();
if (!KEEP) await main.query(`DROP DATABASE ${NAME} WITH (FORCE)`);
await main.end();
console.log(failures ? `\n${failures} failed` : "\nAll good");
process.exit(failures ? 1 : 0);
