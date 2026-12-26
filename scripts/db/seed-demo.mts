// Demo readers (D-036): the sample readers in src/lib/mock become real accounts marked is_demo, with no
// credentials (nobody can sign in as them). Their logs, ratings, shelves and follows are real rows, so
// book pages show real averages and Activity has something in it. Removed in one command.
//
//   npm run db:seed-demo              add them (refuses if they are already there)
//   npm run db:seed-demo -- --shelves add the shelves in seed-demo-shelves.ts to demo readers already there
//   npm run db:seed-demo -- --readers add the readers in seed-demo-readers.ts who are not there yet
//   npm run db:seed-demo -- --writers add or update the invented writers and their posts (seed-demo-writers.ts)
//   npm run db:seed-demo -- --groups  add the groups and channels in seed-demo-groups.ts that are not there yet
//   npm run db:seed-demo -- --characters  add or update the loved characters and quiz results in seed-demo-characters.ts
//   npm run db:seed-demo -- --remove  delete every demo reader and everything they wrote
//
// Runs with tsx (TypeScript, the app's @/ paths). Uses pg directly: server-only modules can't load here.

import pg from "pg";
import { logs as allLogs, type DemoLog } from "./seed-demo-data.ts";
import { friendListAdds } from "@/lib/mock/logs";
import { people } from "@/lib/mock/people";
import { publicShelves } from "@/lib/mock/public-shelves";
import { friendHighlights } from "@/lib/mock/highlights";
import { reviewComments } from "@/lib/mock/review-comments";
import { seedCharacters } from "./seed-demo-characters.ts";
import { seedGroups } from "./seed-demo-groups.ts";
import { seedReaders } from "./seed-demo-readers.ts";
import { seedShelves } from "./seed-demo-shelves.ts";
import { seedVideos } from "./seed-demo-videos.ts";
import { seedWriters } from "./seed-demo-writers.ts";
import { databaseUrl, loadEnv } from "./migrate.mjs";

loadEnv();
const remove = process.argv.includes("--remove");
const client = new pg.Client({ connectionString: databaseUrl() });
await client.connect();

const q = (text: string, values: unknown[] = []) => client.query(text, values);
const AGO: Record<string, number> = { m: 60_000, h: 3_600_000, d: 86_400_000, w: 7 * 86_400_000, mo: 30 * 86_400_000, y: 365 * 86_400_000 };
/** "2h", "3w", "2mo" → a time that long ago. */
const ago = (s: string) => {
  const m = /^(\d+)(mo|m|h|d|w|y)$/.exec(s);
  return new Date(Date.now() - (m ? Number(m[1]) * AGO[m[2]] : 0));
};
const COLORS = ["#2e3192", "#b4235a", "#0f766e", "#9a6500", "#5e2a84", "#c4672f"];

try {
  await q("BEGIN");
  if (remove) {
    // Comments point at reviews by id (no foreign key): take theirs and those on their reviews first.
    await q(`DELETE FROM community.comment c USING identity.app_user u
             WHERE u.is_demo AND (c.author_id = u.id OR c.target_id IN (SELECT id FROM library.log WHERE user_id = u.id)
                                  OR c.target_id IN (SELECT id FROM social.shelf WHERE owner_id = u.id)
                                  OR c.target_id IN (SELECT id FROM community.author_post WHERE user_id = u.id))`);
    await q(`DELETE FROM ops.report r USING community.author_post p, identity.app_user u WHERE r.target_id = p.id AND p.user_id = u.id AND u.is_demo`);
    await q(`DELETE FROM ops.report r USING social.shelf s, identity.app_user u WHERE r.target_id = s.id AND s.owner_id = u.id AND u.is_demo`);
    // Groups run by demo readers go with them; one a real reader helps run is handed to that reader (trigger).
    const theirs = `SELECT g.group_id FROM community.group_member g JOIN identity.app_user u ON u.id = g.user_id WHERE g.role = 'owner' AND u.is_demo
      AND NOT EXISTS (SELECT 1 FROM community.group_member m JOIN identity.app_user r ON r.id = m.user_id WHERE m.group_id = g.group_id AND m.role = 'mod' AND NOT r.is_demo)`;
    await q(`DELETE FROM community.comment WHERE target_type = 'thread' AND target_id IN (SELECT id FROM community.thread WHERE group_id IN (${theirs}))`);
    await q(`DELETE FROM ops.report WHERE target_type = 'group' AND target_id IN (${theirs})`);
    await q(`DELETE FROM community.reading_group WHERE id IN (${theirs})`);
    // In that kept group: demo moderators first, or one of them could be handed the group.
    await q("UPDATE community.group_member m SET role = 'member' FROM identity.app_user u WHERE u.id = m.user_id AND u.is_demo AND m.role = 'mod'");
    const r = await q("DELETE FROM identity.app_user WHERE is_demo");
    await q("COMMIT");
    console.log(`  removed ${r.rowCount} demo readers and everything they wrote`);
    process.exit(0);
  }
  if (process.argv.includes("--shelves")) {
    const there = await q("SELECT handle::text AS handle, id FROM identity.app_user WHERE is_demo ORDER BY handle");
    const made = await seedShelves(q, new Map(there.rows.map((u) => [u.handle, u.id])));
    await q("COMMIT");
    console.log(`  ${made} shelves added`);
    process.exit(0);
  }
  if (process.argv.includes("--readers")) {
    const made = await seedReaders(q);
    await q("COMMIT");
    console.log(`  ${made} readers added`);
    process.exit(0);
  }
  if (process.argv.includes("--writers")) {
    const made = await seedWriters(q);
    await q("COMMIT");
    console.log(`  ${made} posts by demo writers`);
    process.exit(0);
  }
  if (process.argv.includes("--characters")) {
    const made = await seedCharacters(q);
    await q("COMMIT");
    console.log(`  ${made} demo readers have characters`);
    process.exit(0);
  }
  if (process.argv.includes("--groups")) {
    const made = await seedGroups(q);
    await q("COMMIT");
    console.log(`  ${made} groups added`);
    process.exit(0);
  }
  const existing = await q("SELECT count(*)::int AS n FROM identity.app_user WHERE is_demo");
  if (existing.rows[0].n > 0) {
    console.log(`  ${existing.rows[0].n} demo readers already there (remove first: npm run db:seed-demo -- --remove)`);
    await q("ROLLBACK");
    process.exit(0);
  }

  // Readers (the mock's "me" is the signed-in reader, not a demo reader; blocked spammers are left out).
  const readers = people.filter((p) => p.handle !== "me");
  const id = new Map<string, string>();
  for (const p of readers) {
    const profile = { location: p.location, cover: p.cover, genres: p.genres, languages: p.languages, authors: p.authors, badges: p.badges, streak: p.stats.streak };
    const r = await q(
      `INSERT INTO identity.app_user (handle, display_name, bio, is_private, is_demo, profile) VALUES ($1, $2, $3, $4, true, $5) RETURNING id`,
      [p.handle, p.name, p.bio || null, !!p.private, JSON.stringify(profile)],
    );
    id.set(p.handle, r.rows[0].id);
  }
  const uid = (h: string) => id.get(h);

  // Logs and reviews, oldest first so "newest" reads right; the entry takes the newest rating.
  const logs = allLogs().filter((l) => uid(l.handle)).sort((a, b) => ago(b.ago).getTime() - ago(a.ago).getTime());
  const latest = new Map<string, DemoLog>();
  const reviewIds: { id: string; owner: string; sampleId?: string; at: Date }[] = [];
  for (const l of logs) {
    const at = ago(l.ago);
    const r = await q(
      `INSERT INTO library.log (user_id, work_id, rating, review, has_spoiler, is_reread, finished_on, created_at, is_earlier)
       -- One review per book (D-092): the sample data has a few second ones.
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $4::text IS NOT NULL AND EXISTS (
         SELECT 1 FROM library.log WHERE user_id = $1 AND work_id = $2 AND review IS NOT NULL AND NOT is_earlier AND deleted_at IS NULL)) RETURNING id`,
      [uid(l.handle), l.bookId, l.rating ? Math.round(l.rating * 2) : null, l.review ?? null, !!l.spoiler && !!l.review, !!l.reread, l.date || null, at],
    );
    await q(`INSERT INTO social.activity (actor_id, verb, work_id, object_id, created_at) VALUES ($1, $2, $3, $4, $5)`, [
      uid(l.handle),
      l.review ? "reviewed" : "logged",
      l.bookId,
      r.rows[0].id,
      at,
    ]);
    latest.set(`${l.handle} ${l.bookId}`, l);
    if (l.review) reviewIds.push({ id: r.rows[0].id, owner: l.handle, sampleId: (l as DemoLog & { id?: string }).id, at });
  }

  // Library: Favourite 10, read books, owned copies, and the ratings from their logs.
  for (const p of readers) {
    const books = new Map<string, { read: boolean; fav?: number; owned: boolean }>();
    p.featured.slice(0, 10).forEach((b, i) => books.set(b, { read: true, fav: i + 1, owned: false }));
    for (const b of p.shelf) books.set(b, { ...(books.get(b) ?? { owned: false }), read: true });
    for (const b of p.owned) books.set(b, { ...(books.get(b) ?? { read: false }), owned: true });
    for (const l of logs.filter((x) => x.handle === p.handle)) books.set(l.bookId, { ...(books.get(l.bookId) ?? { owned: false }), read: true });
    const per = Math.min(1000, Math.max(1, Math.round(p.stats.pages / Math.max(1, p.shelf.length))));
    for (const [work, b] of books) {
      const rating = latest.get(`${p.handle} ${work}`)?.rating;
      await q(
        `INSERT INTO library.entry (user_id, work_id, status, rating, favourite_pos, is_owned) VALUES ($1, $2, $3, $4, $5, $6)`,
        [uid(p.handle), work, b.read ? "read" : null, rating ? Math.round(rating * 2) : null, b.fav ?? null, b.owned],
      );
      if (b.read && p.shelf.includes(work)) {
        await q(`INSERT INTO library.reading_session (user_id, work_id, read_at, pages, minutes) VALUES ($1, $2, now() - interval '30 days', $3, $4)`, [
          uid(p.handle),
          work,
          per,
          Math.min(1440, Math.round(per * 1.5)),
        ]);
      }
    }
  }

  // Reading-list adds (Activity "added to Reading list").
  for (const a of friendListAdds.filter((x) => uid(x.handle))) {
    const r = await q(
      `INSERT INTO library.entry (user_id, work_id, status) VALUES ($1, $2, 'want') ON CONFLICT DO NOTHING RETURNING work_id`,
      [uid(a.handle), a.bookId],
    );
    if (r.rowCount) await q(`INSERT INTO social.activity (actor_id, verb, work_id, created_at) VALUES ($1, 'want', $2, $3)`, [uid(a.handle), a.bookId, ago(a.ago)]);
  }

  // Follows among demo readers (a private reader's followers are already approved).
  for (const p of readers) {
    for (const h of p.following) {
      if (!uid(h) || h === p.handle) continue;
      await q(`INSERT INTO social.follow (follower_id, followee_id, status, accepted_at) VALUES ($1, $2, 'accepted', now()) ON CONFLICT DO NOTHING`, [uid(p.handle), uid(h)]);
    }
  }

  // Public shelves; saves come from the other demo readers (real rows, not a made-up number).
  for (const [i, s] of publicShelves.entries()) {
    if (!uid(s.owner)) continue;
    const r = await q(
      `INSERT INTO social.shelf (owner_id, name, description, is_public, color, created_at) VALUES ($1, $2, $3, true, $4, now() - ($5 || ' days')::interval) RETURNING id`,
      [uid(s.owner), s.name, s.description ?? null, COLORS[i % COLORS.length], String(10 + i * 3)],
    );
    const shelfId = r.rows[0].id;
    for (const [pos, work] of s.bookIds.entries()) await q(`INSERT INTO social.shelf_item (shelf_id, work_id, position) VALUES ($1, $2, $3)`, [shelfId, work, pos + 1]);
    const savers = readers.filter((p, j) => p.handle !== s.owner && (i + j) % 3 !== 0).slice(0, Math.max(1, publicShelves.length - i));
    for (const p of savers) await q(`INSERT INTO social.shelf_save (user_id, shelf_id) VALUES ($1, $2)`, [uid(p.handle), shelfId]);
    await q(`INSERT INTO social.activity (actor_id, verb, object_id, created_at) VALUES ($1, 'shelf_created', $2, now() - ($3 || ' days')::interval)`, [
      uid(s.owner),
      shelfId,
      String(10 + i * 3),
    ]);
  }

  await seedShelves(q, id);
  await seedVideos(q, id);

  // Hearts: each review gets hearts from some of the other demo readers (real rows, a fixed pattern).
  for (const [i, rv] of reviewIds.entries()) {
    for (const [j, p] of readers.entries()) {
      if (p.handle === rv.owner || (i * 7 + j * 3) % 5 > 1) continue;
      await q(`INSERT INTO library.log_heart (user_id, log_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [uid(p.handle), rv.id]);
    }
  }
  // Comments: the sample threads, on the reviews they were written for, by the demo readers who wrote them.
  let comments = 0;
  for (const rv of reviewIds) {
    for (const c of (rv.sampleId && reviewComments[rv.sampleId]) || []) {
      if (!uid(c.handle)) continue;
      const top = await q(
        `INSERT INTO community.comment (id, target_type, target_id, author_id, body, created_at) VALUES (gen_random_uuid(), 'log', $1, $2, $3, $4) RETURNING id`,
        [rv.id, uid(c.handle), c.text, ago(c.ago)],
      );
      comments++;
      for (const rep of c.replies ?? []) {
        if (!uid(rep.handle)) continue;
        await q(
          `INSERT INTO community.comment (id, target_type, target_id, parent_id, author_id, body, created_at) VALUES (gen_random_uuid(), 'log', $1, $2, $3, $4, $5)`,
          [rv.id, top.rows[0].id, uid(rep.handle), rep.text, ago(rep.ago)],
        );
        comments++;
      }
    }
  }

  // Highlights: the sample passages by the demo readers who kept them, with hearts in a fixed pattern.
  let highlights = 0;
  for (const [i, h] of friendHighlights.entries()) {
    if (!uid(h.handle)) continue;
    const r = await q(
      `INSERT INTO library.highlight (id, user_id, work_id, page, body, note, has_spoiler, source, visibility, created_at, updated_at)
       VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $9) RETURNING id`,
      [uid(h.handle), h.bookId, h.page ?? null, h.text, h.note ?? null, h.spoiler, h.source, h.visibility, new Date(h.created)],
    );
    highlights++;
    if (h.visibility !== "public") continue;
    for (const [j, p] of readers.entries())
      if (p.handle !== h.handle && (i * 5 + j * 3) % 4 === 0)
        await q(`INSERT INTO library.highlight_heart (user_id, highlight_id) VALUES ($1, $2)`, [uid(p.handle), r.rows[0].id]);
  }

  const more = await seedReaders(q);
  await seedWriters(q);
  await seedGroups(q);
  await seedCharacters(q);

  // The sample data names some books by ids the catalog has since merged: move them to the survivors.
  await q("SELECT ops.reconcile_catalog_ids()");
  await q("COMMIT");
  const n = await q(`SELECT (SELECT count(*) FROM library.log l JOIN identity.app_user u ON u.id = l.user_id WHERE u.is_demo)::int AS logs,
                            (SELECT count(*) FROM social.shelf s JOIN identity.app_user u ON u.id = s.owner_id WHERE u.is_demo)::int AS shelves`);
  console.log(`  ${readers.length + more} demo readers, ${n.rows[0].logs} logs and reviews, ${n.rows[0].shelves} shelves, ${comments} comments, ${highlights} highlights`);
} catch (e) {
  await q("ROLLBACK");
  console.error(`✗ seed failed, nothing written: ${(e as Error).message}`);
  process.exitCode = 1;
} finally {
  await client.end();
}
