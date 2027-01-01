# App database

For anybody who adds a table or runs a migration. Everything readers write lives in PostgreSQL, in the same database as the catalog but in schemas of its own.
How it is designed and why: [docs/app/database.md](../docs/app/database.md).

| Path | What |
|---|---|
| `migrations/NNNN_name.sql` | the real schema, applied in order |
| `characters/*.tsv` | more characters of books |

| Task | Command |
|---|---|
| Start the database | `docker compose -f catalog/docker-compose.yml up -d` |
| Apply new migrations | `npm run db:migrate`; `npm run db:migrate status` lists them |
| Types after a migration | `npm run db:types` (writes `src/server/db-types.ts`) |
| Demo readers, add or remove | `npm run db:seed-demo`, `npm run db:seed-demo -- --remove` |
| Characters, and readers' rows after merged books | `npm run db:characters` |
| Lists with 50,000 readers | `npm run scale`, after a change to `src/server/reader/` |
| Journeys, with `npm run dev` and the mock on | `npm run smoke` (accounts), `npm run smoke:reader` and the other `smoke:…` (need demo readers) |

## Rules

- **Never edit a migration that was applied anywhere:** the runner stops on a changed checksum. Add a new file.
- Write it so that the app version before it still runs.
- Every rule the database can enforce goes into the migration.
- No foreign keys into `catalog.*`. A new column with a catalog id also goes into `ops.id_ref`.
- Phone numbers are never stored, only a keyed hash. `PHONE_HASH_KEY` never changes once accounts exist.
- Code reads and writes these tables only through `src/server/db.ts`.

`APP_DATABASE_URL` names the database; without it, the local container.
