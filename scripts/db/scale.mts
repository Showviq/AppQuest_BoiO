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
import { randomUUID } from "node:crypto";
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
const series = (await main.query("SELECT id::text AS id FROM catalog.series ORDER BY id LIMIT 2000")).rows.map((r) => r.id as string);
const works = (await main.query("SELECT work_id::text AS id FROM serving.book_search ORDER BY work_id LIMIT 5000")).rows.map((r) => r.id as string);

const sc = new pg.Client({ connectionString: scaleUrl });
await sc.connect();
// App queries join a few catalog tables: the same tables, empty, are enough.
const shapes = (await main.query(`SELECT format('%I.%I', c.relnamespace::regnamespace, c.relname) AS name, string_agg(format('%I %s', a.attname, CASE WHEN t.typnamespace = 'pg_catalog'::regnamespace THEN format_type(a.atttypid, a.atttypmod) ELSE 'text' END), ', ' ORDER BY a.attnum) AS cols
  FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped JOIN pg_type t ON t.oid = a.atttypid
  WHERE c.relnamespace IN ('catalog'::regnamespace, 'serving'::regnamespace) AND c.relkind IN ('r', 'v', 'm') GROUP BY 1`)).rows as { name: string; cols: string }[];
await sc.query(["CREATE SCHEMA IF NOT EXISTS catalog", "CREATE SCHEMA IF NOT EXISTS serving", ...shapes.map((x) => `CREATE TABLE IF NOT EXISTS ${x.name} (${x.cols})`)].join(";"));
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
  await run("INSERT INTO social.activity (actor_id, verb, work_id, object_id, created_at) SELECT user_id, 'reviewed', work_id, id, created_at FROM library.log WHERE review IS NOT NULL");
  await run(`INSERT INTO social.follow (follower_id, followee_id, status, created_at)
    SELECT a, b, 'accepted', at FROM (SELECT (SELECT id FROM u WHERE u.n = 1 + floor(${USERS} * r.a)::int) AS a, ${user} AS b, ${ago} AS at FROM ${rows(USERS * 8)}) x WHERE a <> b ON CONFLICT DO NOTHING`);
  // Reader 1 follows many people, and looks at everything below.
  await run("INSERT INTO social.follow (follower_id, followee_id, status, created_at) SELECT (SELECT id FROM u WHERE n = 1), id, 'accepted', now() - n * interval '1 minute' FROM u WHERE n BETWEEN 2 AND 501 ON CONFLICT DO NOTHING");
  await run("INSERT INTO social.block (blocker_id, blocked_id) SELECT id, (SELECT id FROM u WHERE n = 1) FROM u WHERE n BETWEEN 600 AND 620");
  await run(`INSERT INTO social.shelf (owner_id, name, description, themes, save_count, created_at) SELECT ${user}, 'Shelf ' || r.i, 'Books for the ' || CASE WHEN r.i % 100 = 0 THEN 'rainy' ELSE 'long' END || ' evenings', CASE WHEN r.i % 1000 = 0 THEN '{horror}' WHEN r.i % 3 = 0 THEN '{novel,classics}' ELSE '{poetry}' END::text[], floor(power(r.e, 12) * 400)::int, ${ago} FROM ${rows(USERS)}`);
  await run(`INSERT INTO social.shelf_item (shelf_id, work_id, position) SELECT s.id, w.id, k FROM (SELECT id, floor(random() * ${W - 10})::int AS at FROM social.shelf) s, generate_series(1, 6) k JOIN LATERAL (SELECT 1) l ON true JOIN public.w w ON true WHERE w.n = s.at + k`);

  // Diary, hearts, comments, notifications.
  await run(`INSERT INTO library.reading_session (user_id, work_id, read_at, pages) SELECT ${user}, ${work}, ${ago}, CASE WHEN r.i % 2 = 0 THEN 10 ELSE 25 END FROM ${rows(USERS * 4)}`);
  await run(`INSERT INTO library.note (user_id, work_id, created_at, body) SELECT ${user}, ${work}, ${ago}, 'A private thought, number ' || r.i FROM ${rows(USERS)}`);
  const ofReview = "(SELECT id, created_at, random() AS b, random() AS c FROM library.log WHERE review IS NOT NULL) r";
  await run(`INSERT INTO library.log_heart (user_id, log_id, created_at) SELECT ${user}, r.id, r.created_at FROM ${ofReview} ON CONFLICT DO NOTHING`);
  await run(`INSERT INTO library.highlight_heart (user_id, highlight_id, created_at) SELECT ${user}, r.id, r.created_at FROM (SELECT id, created_at, random() AS c FROM library.highlight WHERE visibility = 'public') r ON CONFLICT DO NOTHING`);
  await run(`INSERT INTO community.comment (id, target_type, target_id, author_id, body, created_at) SELECT gen_random_uuid(), 'log', r.id, ${user}, 'A comment', ${ago} FROM ${ofReview}`);
  await run(`INSERT INTO community.comment (id, target_type, target_id, author_id, body, created_at) SELECT gen_random_uuid(), 'log', (SELECT id FROM library.log WHERE review IS NOT NULL ORDER BY heart_count DESC, id LIMIT 1), ${user}, 'One of many', ${ago} FROM ${rows(2000)}`);
  await run(`INSERT INTO community.comment (id, target_type, target_id, parent_id, author_id, body, created_at)
    SELECT gen_random_uuid(), 'log', r.target_id, r.id, ${user}, 'A reply', now() FROM (SELECT id, target_id, random() AS c FROM community.comment WHERE random() < 0.3) r`);
  await run(`INSERT INTO ops.notification (user_id, kind, actor_id, object_id, created_at, read_at) SELECT ${user}, 'heart', (SELECT id FROM u WHERE u.n = 1 + floor(${USERS} * r.a)::int), gen_random_uuid(), ${ago}, CASE WHEN r.b > 0.2 THEN now() END FROM ${rows(USERS * 10)}`);
  // One question to everybody, pieces by readers, hearts on series.
  await run("INSERT INTO community.poll (id, question_en, question_bn, created_by) SELECT gen_random_uuid(), 'Morning or night?', 'সকাল না রাত?', id FROM u WHERE n = 1");
  await run("INSERT INTO community.poll_option (poll_id, n, label, label_bn) SELECT id, k, 'Option ' || k, 'উত্তর ' || k FROM community.poll, generate_series(1, 4) k");
  await run("INSERT INTO community.poll_vote (poll_id, user_id, n) SELECT p.id, u.id, 1 + u.n % 4 FROM community.poll p, u");
  await run(`INSERT INTO community.author_post (id, user_id, kind, title, body, form, written_on, created_at)
    SELECT gen_random_uuid(), (SELECT id FROM u WHERE u.n = 2 + floor(3000 * r.c)::int), 'piece', 'A poem, number ' || r.i, repeat('A line of it. ', 20), 'poem', '2026-01-01', ${ago} FROM ${rows(Math.round(USERS * 0.6))}`);
  await run(`INSERT INTO library.series_heart (series_id, user_id, created_at) SELECT ($1::uuid[])[1 + floor(${series.length} * power(r.a, 3))::int], ${user}, ${ago} FROM ${rows(USERS * 2)} ON CONFLICT DO NOTHING`, [series]);
  await run("INSERT INTO catalog.series (id) SELECT unnest($1::uuid[])", [series]);
  await run("INSERT INTO catalog.work (id) SELECT id FROM public.w");
  await run("CREATE UNIQUE INDEX ON catalog.work (id)");
  await run("INSERT INTO catalog.series_entry (series_id, work_id) SELECT $1::uuid, id FROM public.w WHERE n <= 60", [series[0]]);
  // 300 channels with 100 posts each (reader 1 follows 60), and 30 groups reading the same book.
  await run("CREATE TEMP TABLE g AS SELECT i AS n, gen_random_uuid() AS id FROM generate_series(1, 330) i");
  await run("INSERT INTO community.reading_group (id, name, who_posts, member_count) SELECT id, 'Group ' || n, CASE WHEN n <= 300 THEN 'mods' ELSE 'members' END, n FROM g");
  await run("INSERT INTO community.group_member (group_id, user_id, role) SELECT g.id, u.id, 'owner' FROM g JOIN u ON u.n = 1000 + g.n");
  await run("INSERT INTO community.group_member (group_id, user_id) SELECT g.id, u.id FROM g, u WHERE u.n = 1 AND g.n % 5 = 0");
  await run(`INSERT INTO community.thread (id, group_id, author_id, title, body, created_at, last_active_at)
    SELECT gen_random_uuid(), g.id, u.id, 'Post ' || k, 'Something about a book', now() - k * interval '3 days', now() - k * interval '3 days' FROM g JOIN u ON u.n = 1000 + g.n, generate_series(1, 100) k WHERE g.n <= 300`);
  await run("INSERT INTO community.group_read (id, group_id, work_id, starts_on) SELECT gen_random_uuid(), g.id, w.id, current_date FROM g, public.w WHERE g.n > 300 AND w.n = 1");
  await run("INSERT INTO community.group_read_part (read_id, n, label, due_on) SELECT id, k, 'Week ' || k, current_date + 7 * k FROM community.group_read, generate_series(1, 6) k");
  await run("INSERT INTO community.thread (id, group_id, title, part_id) SELECT gen_random_uuid(), r.group_id, p.label, p.id FROM community.group_read_part p JOIN community.group_read r ON r.id = p.read_id");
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
/** The PC may be busy with something else: a statement that ran out of time is asked again. */
async function patient<T>(run: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await run();
    } catch (e) {
      if ((e as { code?: string }).code !== "57014" || i === 4) throw e;
    }
  }
}
/** once: what the server keeps for a minute, or a write; a write is asked again inside a transaction that is undone. */
async function measure<T>(name: string, max: number, run: () => Promise<T>, { once = false } = {}): Promise<T> {
  if (!once) await patient(run); // connections and first plans are not what is measured
  let from = 0;
  const out = await patient(() => {
    sent = [];
    from = performance.now();
    return run();
  });
  const took = performance.now() - from;
  const queries = sent!.filter((x) => !/^(begin|commit|rollback|start transaction)/i.test(x.text));
  sent = null;
  await sc.query("BEGIN");
  let blocks = 0;
  let worst = { blocks: 0, text: "" };
  for (const q of queries) {
    const { rows } = await sc.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${q.text}`, q.values);
    const p = rows[0]["QUERY PLAN"][0].Plan as Plan;
    const b = p["Shared Hit Blocks"] + p["Shared Read Blocks"];
    blocks += b;
    if (b > worst.blocks) worst = { blocks: b, text: q.text };
  }
  await sc.query("ROLLBACK");
  say(blocks <= max, `${name.padEnd(42)} ${String(blocks).padStart(7)} blocks (limit ${max}) · ${queries.length} queries · ${Math.round(took)} ms`);
  if (blocks > max) console.log(`    most in: ${worst.text.replace(/\s+/g, " ").slice(0, 600)}`);
  return out;
}

const { browseBooks, browseOf, browsePage } = await import("@/server/reader/browse");
const { activityPage } = await import("@/server/reader/feed");
const { profileItems, readerProfile } = await import("@/server/reader/profile");
const { followList, namesOf } = await import("@/server/reader/people");
const { findShelves, moreShelves, exploreShelves, popularShelves, shelvesWith, savedShelves } = await import("@/server/reader/shelf-lists");
const { findReaders, popularReviewers, readerMatches } = await import("@/server/reader/match");
const { sql } = await import("kysely");
const { db } = await import("@/server/db");
const { myState } = await import("@/server/reader/state");
const talk = await import("@/server/reader/talk");
const { boioPolls } = await import("@/server/reader/polls");
const { readingOnBook } = await import("@/server/reader/groups");
const { lovedSeries, seriesSocial } = await import("@/server/reader/series");
const { listPosts, savePost } = await import("@/server/reader/posts");
const { putShelf, removeShelf } = await import("@/server/reader/shelves");
const { putHighlight } = await import("@/server/reader/highlights");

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
    const page = await patient(() => ask(next));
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

// What one reader has: grows with that reader (here the most active and most followed of all), never with the others.
const mine = await measure("my own state, loaded with a page", 12000, () => myState({ id: me, handle: "reader1", isPrivate: false, createdAt: "2026-01-01T00:00:00Z" } as Parameters<typeof myState>[0]));
console.log(`    ${Math.round(JSON.stringify(mine).length / 1024)} KB: ${Object.entries(mine).flatMap(([k, v]) => (v && typeof v === "object" ? [`${k} ${Math.round(JSON.stringify(v).length / 1024)}`] : [])).join(", ")}`);
await measure("unread notifications", 1000, () => sql`SELECT ${talk.unreadCount(me)} AS n`.execute(db));
await measure("notifications", 4000, () => talk.notifications(me));
await measure("the Readers tab", 90000, () => readerMatches(me));
await measure("popular reviewers", 12000, () => popularReviewers(me));
await measure("a poll everyone answered", 1000, () => boioPolls(me, 1));
const book1 = await one("SELECT id FROM public.w WHERE n = 1");
await measure("groups reading a book (30)", 4000, () => readingOnBook(me, book1));
const talked = await one("SELECT target_id AS id FROM community.comment GROUP BY 1 ORDER BY count(*) DESC LIMIT 1");
await measure("comments of a review with 2,600", 12000, () => talk.comments(me, talked));
await measure("posts by people I follow", 30000, () => listPosts(me, { who: "following" }));
await measure("a series of 60 books, once a minute", 90000, () => seriesSocial(me, series[0]), { once: true });
await measure("a series of 60 books, after that", 4000, () => seriesSocial(me, series[0]));
await measure("most loved series, once a minute", 8000, () => lovedSeries(), { once: true });

console.log("\nHow much a change reads");
const quiet = await one(`SELECT id FROM identity.app_user WHERE handle = 'reader${USERS - 1}'`);
await sc.query("DELETE FROM community.author_post WHERE user_id = $1", [quiet]); // from an earlier run
await measure("save a highlight", 600, () => putHighlight(quiet, randomUUID(), { bookId: book1, text: "A new line worth keeping" }), { once: true });
await measure("post a poem", 600, () => savePost(quiet, randomUUID(), { kind: "piece", form: "poem", title: "New", body: "One line", written: "2026-01-02" }), { once: true });
const said = (await sc.query("SELECT id, author_id FROM community.comment WHERE parent_id IS NULL AND deleted_at IS NULL LIMIT 1")).rows[0];
await measure("delete a comment", 600, () => talk.removeComment(said.author_id, said.id), { once: true });
const shelf = { name: "Two hundred", bookIds: works.slice(0, 200) };
const shelfId = randomUUID();
await putShelf(quiet, shelfId, shelf);
await measure("change one book on shelves of 200", 9000, () => putShelf(quiet, shelfId, { ...shelf, bookIds: [...works.slice(0, 199), works[300]] }), { once: true });
await measure("delete shelves", 600, () => removeShelf(quiet, shelfId), { once: true });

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
const without = { reviews: allBooks.filter((id) => !hasCard.get(id)?.review), highlights: allBooks.filter((id) => !hasCard.get(id)?.highlight), any: allBooks.filter((id) => !hasCard.has(id)),
  // Read in private (D-121, D-135): others see nothing of it.
  private: allBooks.filter((id) => !hasCard.get(id)?.shared) };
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
    UNION ALL SELECT s.id, s.created_at FROM social.shelf s JOIN who ON who.id = s.owner_id WHERE s.is_public AND s.deleted_at IS NULL AND s.hidden_at IS NULL
    UNION ALL SELECT p.id, p.created_at FROM community.author_post p JOIN who ON who.id = p.user_id WHERE p.deleted_at IS NULL AND p.hidden_at IS NULL
    UNION ALL SELECT t.id, t.created_at FROM community.thread t JOIN community.reading_group g ON g.id = t.group_id AND g.who_posts = 'mods'
      JOIN community.group_member m ON m.group_id = g.id AND m.user_id = $1 AND m.status = 'active' WHERE t.deleted_at IS NULL AND social.can_view(t.author_id, $1)) x
  ORDER BY at DESC, id DESC LIMIT 1000`, [me, without.reviews, without.highlights, without.private])).rows.map((r) => r.id as string);
same("Activity", feed.ids, slowFeed);

console.log("\nDo changes keep their promises?");
const count = async (text: string, args: unknown[] = []) => Number((await sc.query(`SELECT count(*) AS n FROM ${text}`, args)).rows[0].n);
/** 0 = done, else why not. */
const refusal = (run: Promise<unknown>) => run.then(() => 0, (e: { status?: number; code?: string }) => e.status ?? e.code ?? -1);
{
  const { follow, unfollow } = await import("@/server/reader/follows");
  const { saveBook } = await import("@/server/reader/library");
  const { actOnMember, membership } = await import("@/server/reader/groups");
  const people = (await sc.query("SELECT id, handle::text AS handle FROM identity.app_user WHERE NOT is_private ORDER BY created_at LIMIT 70")).rows as { id: string; handle: string }[];
  const [a, b, c, d, e, writer] = people.slice(60);
  await sc.query("DELETE FROM identity.ephemeral");
  await unfollow(a.id, b.handle);
  await unfollow(b.id, a.handle);
  const both = [];
  for (let i = 0; i < 15; i++) {
    both.push(...(await Promise.all([refusal(follow(a.id, b.handle)), refusal(follow(b.id, a.handle))])));
    both.push(...(await Promise.all([refusal(unfollow(a.id, b.handle)), refusal(unfollow(b.id, a.handle))])));
  }
  say(both.every((x) => x === 0), `two readers follow each other 15 times at once: refused ${both.filter((x) => x !== 0).join() || "none"}`);
  say((await count("ops.notification WHERE user_id = $1 AND actor_id = $2 AND kind = 'new_follower'", [b.id, a.id])) === 1, "told once about the same follower");
  const many = [];
  for (const p of people) {
    await unfollow(a.id, p.handle);
    many.push(await refusal(follow(a.id, p.handle)));
  }
  say(many.includes(429), "too many follows in an hour: refused");

  const id = randomUUID();
  const w = works;
  await putShelf(a.id, id, { name: "Kept days", bookIds: w.slice(0, 5) });
  await sc.query("UPDATE social.shelf_item SET added_at = now() - interval '9 days' WHERE shelf_id = $1", [id]);
  const order = [w[7], w[3], w[0], w[1], w[2]];
  await putShelf(a.id, id, { name: "Kept days", bookIds: order });
  const items = (await sc.query("SELECT i.work_id::text AS id, i.added_at < now() - interval '8 days' AS old, s.book_count AS n FROM social.shelf_item i JOIN social.shelf s ON s.id = i.shelf_id WHERE s.id = $1 ORDER BY i.position", [id])).rows;
  say(items.map((x) => x.id).join() === order.join() && items.every((x, i) => x.old === i > 0 && x.n === 5), "shelves: new order, one book swapped, the others keep their day, count right");
  await sc.query("UPDATE social.shelf SET hidden_at = now() WHERE id = $1", [id]);
  say((await refusal(talk.setShelfSaved(b.id, id, true))) === 404 && (await refusal(talk.setShelfSaved(b.id, id, false))) === 0, "hidden shelves can't be saved, but can be let go");

  const known = (await sc.query("SELECT id::text AS id FROM catalog.work LIMIT 5")).rows.map((r) => r.id as string);
  await sc.query("UPDATE library.entry SET favourite_pos = NULL WHERE user_id = $1", [c.id]);
  const slots = await Promise.all(known.map((k) => refusal(saveBook(c.id, k, { entry: { shelf: "read", page: 0, favourite: true } }))));
  say((await count("library.entry WHERE user_id = $1 AND favourite_pos IS NOT NULL", [c.id])) === 5, `five favourites at once, each its own place: refused ${slots.filter((x) => x !== 0).join() || "none"}`);
  say((await refusal(saveBook(a.id, known[0], { sessions: [{ id: randomUUID(), pages: 10_001 }] }))) === 400, "more than 10,000 pages in a day: refused with a reason");
  await sc.query("UPDATE library.highlight SET deleted_at = now(), created_at = now() - interval '9 days' WHERE user_id = $1", [d.id]);
  const quotes = await Promise.all(Array.from({ length: 40 }, () => refusal(putHighlight(d.id, randomUUID(), { bookId: known[1], text: "One of forty at once" }))));
  say(quotes.filter((x) => x === 0).length === 30 && quotes.filter((x) => x === 429).length === 10, "forty highlights at once: thirty saved, ten refused");

  const group = (await sc.query("SELECT g.id, m.user_id AS owner FROM community.reading_group g JOIN community.group_member m ON m.group_id = g.id AND m.role = 'owner' WHERE g.who_posts = 'members' LIMIT 1")).rows[0];
  const join = (on: boolean) => membership(e.id, group.id, { join: on });
  const muted = () => count("community.group_member WHERE group_id = $1 AND user_id = $2 AND muted_until > now()", [group.id, e.id]);
  await join(true);
  await actOnMember(group.owner, group.id, { action: "mute", handle: e.handle });
  await join(false);
  await join(true);
  say((await muted()) === 1, "a mute outlives leaving and joining again");
  await actOnMember(group.owner, group.id, { action: "unmute", handle: e.handle });
  await join(false);
  await join(true);
  say((await muted()) === 0, "… and ends when it is lifted");

  // Posts of an author, a publisher and a story I follow, as Activity finds them and as the Posts list does.
  const [page, publisher, story] = [randomUUID(), randomUUID(), randomUUID()];
  await sc.query("INSERT INTO catalog.owner (entity_type, entity_id, user_id) VALUES ('person', $1, $3::text), ('publisher', $2, $3::text)", [page, publisher, writer.id]);
  await sc.query("INSERT INTO community.story (id, user_id, title, form) VALUES ($1, $2, 'In parts', 'story')", [story, writer.id]);
  await sc.query(`INSERT INTO community.author_post (id, user_id, person_id, publisher_id, story_id, part_no, kind, title, body, form, created_at)
    SELECT gen_random_uuid(), $4, CASE WHEN n % 3 = 0 THEN $1::uuid END, CASE WHEN n % 3 = 1 THEN $2::uuid END, CASE WHEN n % 3 = 2 THEN $3::uuid END, CASE WHEN n % 3 = 2 THEN n END,
           CASE n % 3 WHEN 0 THEN 'note' WHEN 1 THEN 'update' ELSE 'piece' END, 'Title', 'Text', CASE WHEN n % 3 = 2 THEN 'story' END, now() - n * interval '1 minute' FROM generate_series(1, 30) n`, [page, publisher, story, writer.id]);
  await sc.query("INSERT INTO social.entity_follow (user_id, entity_type, entity_id) VALUES ($1, 'person', $2), ($1, 'publisher', $3)", [me, page, publisher]);
  await sc.query("INSERT INTO community.story_follow (user_id, story_id) VALUES ($1, $2)", [me, story]);
  await unfollow(me, writer.handle);
  const seen: string[] = [];
  let next: string | null = null;
  do {
    const p: ActivityPage = await activityPage(me, next, 50);
    seen.push(...p.items.filter((x) => x.kind === "post").map((x) => x.id));
    next = p.next;
  } while (next && seen.length < 100);
  const plain: string[] = [];
  for (let before: number | null = null; plain.length < 100; ) {
    const { posts } = await listPosts(me, { who: "following", before, limit: 50 });
    if (!posts.length) break;
    plain.push(...posts.map((p) => p.id));
    before = posts.at(-1)!.created;
  }
  say(plain.length >= 90 && plain.slice(0, 90).every((x) => seen.includes(x)), "posts of the authors, publishers, stories and people I follow are in Activity");
  // For the next run with --keep: the list checks above know only posts of people.
  await sc.query("DELETE FROM community.author_post WHERE person_id = $1 OR publisher_id = $2 OR story_id = $3", [page, publisher, story]);
  await sc.query("DELETE FROM community.story WHERE id = $1", [story]);
  await sc.query("DELETE FROM social.entity_follow WHERE entity_id IN ($1, $2)", [page, publisher]);
}

// The stored counters against the rows they count, on the real local database (read only). Triggers keep them: a
// difference means that a trigger is wrong or that something wrote around it.
console.log("\nDo the counters match? (your local database)");
const live = "deleted_at IS NULL AND hidden_at IS NULL";
const COUNTERS: [table: string, key: string, column: string, rows: string][] = [
  ["library.user_stats", "user_id", "books_read", "SELECT user_id AS id FROM library.entry WHERE status = 'read' OR read_before"],
  ["library.user_stats", "user_id", "reviews", "SELECT user_id AS id FROM library.log WHERE review IS NOT NULL AND deleted_at IS NULL"],
  ["library.user_stats", "user_id", "followers", "SELECT followee_id AS id FROM social.follow WHERE status = 'accepted'"],
  ["library.user_stats", "user_id", "following", "SELECT follower_id AS id FROM social.follow WHERE status = 'accepted'"],
  ["library.user_stats", "user_id", "pending_requests", "SELECT followee_id AS id FROM social.follow WHERE status = 'pending'"],
  ["library.work_stats", "work_id", "rating_count", "SELECT work_id AS id FROM library.entry WHERE rating IS NOT NULL"],
  ["library.work_stats", "work_id", "reading_now", "SELECT work_id AS id FROM library.entry WHERE status = 'reading'"],
  ["library.work_stats", "work_id", "want_count", "SELECT work_id AS id FROM library.entry WHERE status = 'want'"],
  ["library.work_stats", "work_id", "review_count", "SELECT work_id AS id FROM library.log WHERE review IS NOT NULL AND deleted_at IS NULL"],
  ["library.work_stats", "work_id", "highlight_count", `SELECT work_id AS id FROM library.highlight WHERE visibility = 'public' AND ${live}`],
  ["library.log", "id", "heart_count", "SELECT log_id AS id FROM library.log_heart"],
  ["library.log", "id", "comment_count", `SELECT target_id AS id FROM community.comment WHERE target_type = 'log' AND ${live}`],
  ["library.highlight", "id", "heart_count", "SELECT highlight_id AS id FROM library.highlight_heart"],
  ["social.shelf", "id", "book_count", "SELECT shelf_id AS id FROM social.shelf_item"],
  ["social.shelf", "id", "heart_count", "SELECT shelf_id AS id FROM social.shelf_heart"],
  ["social.shelf", "id", "save_count", "SELECT shelf_id AS id FROM social.shelf_save"],
  ["social.shelf", "id", "comment_count", `SELECT target_id AS id FROM community.comment WHERE target_type = 'shelf' AND ${live}`],
  ["community.thread", "id", "heart_count", "SELECT thread_id AS id FROM community.thread_heart"],
  ["community.thread", "id", "comment_count", `SELECT target_id AS id FROM community.comment WHERE target_type = 'thread' AND ${live}`],
  ["community.author_post", "id", "comment_count", `SELECT target_id AS id FROM community.comment WHERE target_type = 'author_post' AND ${live}`],
  ["community.reading_group", "id", "member_count", "SELECT group_id AS id FROM community.group_member WHERE status = 'active'"],
];
await main.query("BEGIN READ ONLY");
const wrong: string[] = [];
for (const [table, key, column, rows] of COUNTERS) {
  const n = Number((await main.query(`SELECT count(*) AS n FROM ${table} t LEFT JOIN (SELECT id, count(*) AS n FROM (${rows}) r GROUP BY id) c ON c.id = t.${key} WHERE t.${column} <> coalesce(c.n, 0)`)).rows[0].n);
  if (n) wrong.push(`${table}.${column} ${n}`);
}
await main.query("ROLLBACK");
say(!wrong.length, `${COUNTERS.length} counters${wrong.length ? `; wrong rows: ${wrong.join(", ")}` : ""}`);

await sc.end();
await db.destroy();
if (!KEEP) await main.query(`DROP DATABASE ${NAME} WITH (FORCE)`);
await main.end();
console.log(failures ? `\n${failures} failed` : "\nAll good");
process.exit(failures ? 1 : 0);
