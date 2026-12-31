#!/usr/bin/env tsx
// Work out again what every shelf is about (social.shelf.themes): after migration 0028, and after a change of the
// genre rules (src/lib/genres.ts).   npm run db:shelf-themes
import { loadEnv } from "./migrate.mjs";

loadEnv();
const { sql } = await import("kysely");
const { db } = await import("@/server/db");
const { themesOf } = await import("@/server/reader/shelf-themes");

let after = "00000000-0000-0000-0000-000000000000";
let seen = 0;
let changed = 0;
for (;;) {
  const { rows } = await sql<{ id: string; works: string[] }>`
    SELECT s.id, coalesce((SELECT array_agg(i.work_id::text) FROM social.shelf_item i WHERE i.shelf_id = s.id), '{}') AS works
    FROM social.shelf s WHERE s.id > ${after}::uuid AND s.deleted_at IS NULL ORDER BY s.id LIMIT 200`.execute(db);
  if (!rows.length) break;
  for (const s of rows) {
    const themes = await themesOf(s.works);
    const r = await sql`UPDATE social.shelf SET themes = ${themes}::text[] WHERE id = ${s.id}::uuid AND themes IS DISTINCT FROM ${themes}::text[]`.execute(db);
    changed += Number(r.numAffectedRows ?? 0);
  }
  seen += rows.length;
  after = rows.at(-1)!.id;
}
console.log(`${seen} shelves looked at, ${changed} changed`);
await db.destroy();
