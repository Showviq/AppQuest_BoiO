#!/usr/bin/env node
// Invented author and publisher pages for the test accounts on the live demo site (D-102): no real writer
// or publisher gets a page run by us, or words they never wrote (D-080). Names, bios and titles say Demo.
//
//   npm run db:demo-pages              make them, or put them back (fixed ids)
//   npm run db:demo-pages -- --remove  take them away; the accounts keep their pieces
//
// On the server only, and after EVERY `snapshot load`: a load replaces the catalog tables these pages live in.
// On the build machine book_search is a view the build makes, so the script refuses there.

import pg from "pg";
import { databaseUrl, loadEnv } from "./migrate.mjs";

const id = (n) => `dededede-0000-4000-8000-${String(n).padStart(12, "0")}`;
const PEOPLE = [
  {
    id: id(1), bn: "ডেমো লেখক", en: "Demo Author", slug: "demo-author", owner: "test_author",
    bioBn: "ডেমো পাতা। বাস্তবে এমন কোনো লেখক নেই; লেখকেরা এখানে কী কী করতে পারেন, তা দেখানোর জন্য বানানো।",
    bioEn: "A demo page. This writer is not a real person; the page shows what authors can do on Boi-O.",
  },
  {
    id: id(2), bn: "ডেমো কবি", en: "Demo Poet", slug: "demo-poet", owner: "test_both",
    bioBn: "ডেমো পাতা। বাস্তবে এমন কোনো কবি নেই।", bioEn: "A demo page. This poet is not a real person.",
  },
];
const PUBLISHERS = [
  { id: id(11), bn: "ডেমো প্রকাশনী", en: "Demo Publisher", slug: "demo-publisher", owner: "test_publisher" },
  { id: id(12), bn: "ডেমো বইঘর", en: "Demo Book House", slug: "demo-book-house", owner: "test_both" },
];
// [number, title, title in English letters, person, publisher, year, pages, subject]
const BOOKS = [
  [101, "নীল খাম (ডেমো)", "Neel Kham (Demo)", 1, 11, 2024, 176, "Novel"],
  [102, "শেষ ট্রেন (ডেমো)", "Shesh Train (Demo)", 1, 11, 2025, 144, "Short stories"],
  [103, "কুয়াশার বাড়ি (ডেমো)", "Kuashar Bari (Demo)", 1, 11, 2025, 208, "Novel"],
  [104, "ছাদবাগানের খাতা (ডেমো)", "Chhadbaganer Khata (Demo)", 1, 11, 2026, 112, "Essays"],
  [105, "লাল সাইকেল (ডেমো)", "Lal Cycle (Demo)", 1, 11, 2026, 96, "Short stories"],
  [106, "নদীর নাম (ডেমো)", "Nodir Nam (Demo)", 2, 12, 2025, 80, "Poetry"],
  [107, "শ্রাবণের চিঠি (ডেমো)", "Srabaner Chithi (Demo)", 2, 12, 2026, 72, "Poetry"],
].map(([n, title, rom, person, publisher, year, pages, subject]) => ({
  id: id(n), edition: id(n + 100), title, rom, person: id(person), publisher: id(publisher), year, pages, subject,
}));
// Posts of the two accounts that need a page to stand on: [id, account, kind, text, person, publisher, book, hours ago]
const POSTS = [
  ["7a445e54-37b4-4a4c-b788-6362acfae4c8", "test_author", "update", "বইমেলায় শুক্রবার বিকেলে স্টলে থাকব।", id(1), null, null, 30],
  ["9df87a1f-c3a3-43a8-90cd-5e0b01e506a9", "test_author", "note", "প্রথম খসড়াটা লিখেছিলাম ট্রেনে বসে, তাই গল্পে এত স্টেশনের নাম।", id(1), null, id(102), 40],
  ["a26908f7-8035-4be3-ab1f-c0aa001f9557", "test_author", "excerpt", "নদীর ওপারে আলো জ্বললে সে বুঝত, কেউ এখনো জেগে আছে।", id(1), null, id(101), 50],
  ["dddddddd-0000-4000-8000-000000000005", "test_publisher", "update", "বইমেলায় আমাদের নতুন তিনটি বই আসছে।", null, id(11), null, 60],
];
const SECTIONS = [
  { id: "38dd293c-804c-4a81-8cad-b10bb34ee610", kind: "books", title: "25% off", note: "At our stall and on our site", until: "2027-01-15", books: [id(101), id(102), id(103)] },
  { id: "b2c0f830-4f41-44e6-9bff-37ce3cbe5dd2", kind: "books", title: "Staff picks", books: [id(104), id(105), id(102)] },
  { id: "e35c77ca-ca3f-4529-8445-2e7b58d4fafb", kind: "new", title: "New books", books: [] },
];
const works = BOOKS.map((b) => b.id);
const pages = [...PEOPLE, ...PUBLISHERS].map((p) => p.id);

loadEnv();
const db = new pg.Client({ connectionString: process.env.CATALOG_DATABASE_URL ?? databaseUrl() });
await db.connect();
const q = (text, values = []) => db.query(text, values);

async function clear() {
  await q("DELETE FROM serving.book_search WHERE work_id = ANY($1)", [works]);
  await q("DELETE FROM catalog.subject WHERE work_id = ANY($1)", [works]);
  // Named one by one: a loaded snapshot has no foreign keys, so nothing cascades.
  await q("DELETE FROM catalog.contribution WHERE edition_id = ANY($1)", [BOOKS.map((b) => b.edition)]);
  await q("DELETE FROM catalog.edition WHERE work_id = ANY($1)", [works]);
  await q("DELETE FROM catalog.work WHERE id = ANY($1)", [works]);
  await q("DELETE FROM catalog.slug WHERE entity_id = ANY($1)", [[...works, ...pages]]);
  await q("DELETE FROM catalog.alias WHERE entity_id = ANY($1)", [pages]);
  await q("DELETE FROM catalog.owner WHERE entity_id = ANY($1)", [pages]);
  await q("DELETE FROM catalog.person WHERE id = ANY($1)", [pages]);
  await q("DELETE FROM catalog.publisher WHERE id = ANY($1)", [pages]);
}

async function own(type, page) {
  const r = await q(
    `INSERT INTO catalog.owner (entity_type, entity_id, user_id, verified_by)
     SELECT $1, $2::uuid, id::text, 'test-account' FROM identity.app_user WHERE handle = $3`,
    [type, page.id, page.owner],
  );
  if (r.rowCount !== 1) throw new Error(`No account ${page.owner}.`);
}
const slug = (type, key, entity) => q("INSERT INTO catalog.slug (entity_type, slug, entity_id) VALUES ($1, $2, $3)", [type, key, entity]);

/** The spellings search looks names up by: a page without them opens only by its address. */
const alias = (type, page) =>
  q("INSERT INTO catalog.alias (entity_type, entity_id, text, norm) SELECT $1, $2::uuid, t, catalog.norm(t) FROM unnest($3::text[]) t ON CONFLICT DO NOTHING", [
    type,
    page.id,
    [page.bn, page.en],
  ]);

async function make() {
  for (const p of PEOPLE) {
    await q(
      `INSERT INTO catalog.person (id, name_bn, name_rom, bio_bn, bio_en, bio_source, profile) VALUES ($1, $2, $3, $4, $5, 'boio', '{"living": true}')`,
      [p.id, p.bn, p.en, p.bioBn, p.bioEn],
    );
    await slug("person", p.slug, p.id);
    await alias("person", p);
    await own("person", p);
  }
  for (const p of PUBLISHERS) {
    const n = BOOKS.filter((b) => b.publisher === p.id).length;
    await q("INSERT INTO catalog.publisher (id, name_bn, name_en, works, listed_works, editions) VALUES ($1, $2, $3, $4, $4, $4)", [p.id, p.bn, p.en, n]);
    await slug("publisher", p.slug, p.id);
    await alias("publisher", p);
    await own("publisher", p);
  }
  for (const b of BOOKS) {
    const who = PEOPLE.find((p) => p.id === b.person);
    const house = PUBLISHERS.find((p) => p.id === b.publisher);
    await q("INSERT INTO catalog.work (id, title, title_rom, orig_lang, first_year) VALUES ($1, $2, $3, 'bn', $4)", [b.id, b.title, b.rom, b.year]);
    await q(
      "INSERT INTO catalog.edition (id, work_id, title, title_rom, publisher_id, pub_year, pages, lang) VALUES ($1, $2, $3, $4, $5, $6, $7, 'bn')",
      [b.edition, b.id, b.title, b.rom, b.publisher, b.year, b.pages],
    );
    await q("INSERT INTO catalog.contribution (edition_id, person_id, role) VALUES ($1, $2, 'author')", [b.edition, b.person]);
    await slug("work", `demo-${b.rom.toLowerCase().replace(" (demo)", "").replaceAll(" ", "-")}`, b.id);
    // backed = false keeps invented books out of Discover and the browse lists.
    await q(
      `INSERT INTO serving.book_search (work_id, title, title_rom, year, lang, pages, edition_count, verified, subjects, has_description, popularity, backed,
         author_ids, authors, publisher_bn, publisher_en, search_text, title_norm, rom_norm, author_norm, title_key, title_compact, orig_title, orig_lang, visibility)
       SELECT $1::uuid, $2::text, $3::text, $4::int, 'bn', $5::int, 1, false, ARRAY[$6::text], false, 0, false,
         ARRAY[$7::uuid], $8::text, $9::text, $10::text, catalog.norm(concat_ws(' ', $2::text, $3::text, $8::text, $11::text, $9::text, $10::text)),
         catalog.norm($2::text), catalog.norm($3::text), catalog.norm(concat_ws(' ', $8::text, $11::text)),
         catalog.title_key($2::text), catalog.title_key($2::text) || catalog.title_key($3::text), $2::text, 'bn', 'listed'`,
      [b.id, b.title, b.rom, b.year, b.pages, b.subject, b.person, who.bn, house.bn, house.en, who.en],
    );
  }
  const author = "(SELECT id FROM identity.app_user WHERE handle = 'test_author')";
  await q(`UPDATE community.author_post SET person_id = $1 WHERE kind = 'piece' AND user_id = ${author}`, [id(1)]);
  await q(`UPDATE community.story SET person_id = $1 WHERE user_id = ${author}`, [id(1)]);
  for (const [post, handle, kind, body, person, publisher, work, hours] of POSTS)
    await q(
      `INSERT INTO community.author_post (id, user_id, person_id, publisher_id, work_id, kind, body, created_at)
       SELECT $1, id, $3, $4, $5, $6, $7, now() - $8::int * interval '1 hour' FROM identity.app_user WHERE handle = $2 ON CONFLICT (id) DO NOTHING`,
      [post, handle, person, publisher, work, kind, body, hours],
    );
  await q(
    `INSERT INTO community.publisher_page (publisher_id, colour, colour_2, pattern, background, sections)
     VALUES ($1, '#0f5f73', '#7cc5b8', 'stitch', '#e2f1e8', $2) ON CONFLICT (publisher_id) DO NOTHING`,
    [id(11), JSON.stringify(SECTIONS)],
  );
}

async function forget() {
  await q("DELETE FROM community.publisher_page WHERE publisher_id = ANY($1)", [pages]);
  await q("DELETE FROM community.author_post WHERE publisher_id = ANY($1) OR (person_id = ANY($1) AND kind <> 'piece')", [pages]);
  await q("UPDATE community.author_post SET person_id = NULL WHERE person_id = ANY($1)", [pages]);
  await q("UPDATE community.story SET person_id = NULL WHERE person_id = ANY($1)", [pages]);
}

const remove = process.argv.includes("--remove");
try {
  const { rows } = await q("SELECT relkind FROM pg_class WHERE oid = 'serving.book_search'::regclass");
  if (rows[0].relkind !== "r") throw new Error("Server only: here book_search is a view the build makes.");
  await q("BEGIN");
  await clear();
  await (remove ? forget() : make());
  await q("COMMIT");
  console.log(remove ? "  demo pages removed" : `  ${PEOPLE.length} demo authors, ${PUBLISHERS.length} demo publishers, ${BOOKS.length} demo books`);
} catch (e) {
  await q("ROLLBACK");
  console.error(`✗ nothing written: ${e.message}`);
  process.exitCode = 1;
} finally {
  await db.end();
}
