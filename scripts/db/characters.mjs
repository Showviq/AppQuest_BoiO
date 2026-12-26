#!/usr/bin/env node
// Load db/characters/*.tsv into library.book_character (D-108): the files are the truth, the table follows them.
// Safe to run again at any time; only what changed is written, and readers' hearts are never touched.
//
//   npm run db:characters
//
// A file: a header line, then id, bn, en, aka (a|b), line_bn, line_en, in (w:<work>,s:<series>), source.
// The order of the lines is the order on a book's page. An id is for ever: hearts hang on it.

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { databaseUrl, loadEnv } from "./migrate.mjs";

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../db/characters");
const COLUMNS = ["id", "bn", "en", "aka", "line_bn", "line_en", "in", "source"];

export function readCast(dir = DIR) {
  const rows = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".tsv")).sort()) {
    const [head, ...lines] = readFileSync(path.join(dir, f), "utf8").split(/\r?\n/).filter(Boolean);
    if (head !== COLUMNS.join("\t")) throw new Error(`${f}: the first line must name the columns`);
    lines.forEach((line, i) => {
      const cells = line.split("\t");
      if (cells.length !== COLUMNS.length) throw new Error(`${f}:${i + 2}: ${cells.length} columns, not ${COLUMNS.length}`);
      rows.push({ ...Object.fromEntries(COLUMNS.map((c, k) => [c, cells[k]])), at: `${f}:${i + 2}` });
    });
  }
  return rows;
}

async function main() {
  loadEnv();
  const rows = readCast();
  const places = rows.flatMap((r, pos) => r.in.split(",").map((x) => ({ entity_type: x[0] === "s" ? "series" : "work", entity_id: x.slice(2), character_id: r.id, pos })));
  const client = new pg.Client({ connectionString: databaseUrl() });
  await client.connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM library.book_character WHERE NOT (id = ANY($1::text[]))", [rows.map((r) => r.id)]);
    const { rowCount } = await client.query(
      `INSERT INTO library.book_character AS c (id, bn, en, aka, line_bn, line_en, source)
       SELECT id, bn, en, aka, line_bn, line_en, source FROM jsonb_to_recordset($1::jsonb) AS x(id text, bn text, en text, aka text, line_bn text, line_en text, source text)
       ON CONFLICT (id) DO UPDATE SET bn = excluded.bn, en = excluded.en, aka = excluded.aka, line_bn = excluded.line_bn, line_en = excluded.line_en, source = excluded.source
       WHERE (c.bn, c.en, c.aka, c.line_bn, c.line_en, c.source) IS DISTINCT FROM (excluded.bn, excluded.en, excluded.aka, excluded.line_bn, excluded.line_en, excluded.source)`,
      [JSON.stringify(rows)],
    );
    await client.query("DELETE FROM library.book_character_in");
    await client.query("INSERT INTO library.book_character_in SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(entity_type text, entity_id uuid, character_id text, pos smallint)", [JSON.stringify(places)]);
    await client.query("SELECT ops.reconcile_character_ids()");
    // A place that is not on the site shows its people nowhere: say so.
    const lost = await client.query(`SELECT DISTINCT entity_type, entity_id FROM library.book_character_in i
      WHERE NOT EXISTS (SELECT 1 FROM serving.book_search b WHERE i.entity_type = 'work' AND b.work_id = i.entity_id AND b.visibility = 'listed')
        AND NOT EXISTS (SELECT 1 FROM catalog.series s WHERE i.entity_type = 'series' AND s.id = i.entity_id)`);
    await client.query("COMMIT");
    console.log(`characters: ${rows.length} in the files, ${rowCount} written, ${places.length} places`);
    for (const x of lost.rows) console.warn(`  not on the site: ${x.entity_type} ${x.entity_id}`);
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    await client.end();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(`✗ ${e.message}`);
    process.exit(1);
  });
}
