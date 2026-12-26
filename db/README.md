# App database

Everything readers write lives in PostgreSQL, in the same database as the book catalog but in its own
schemas. Plan and reasons: [docs/08-data-architecture.md](../docs/08-data-architecture.md), decisions D-024 and D-036.

| Path | What |
|---|---|
| `migrations/NNNN_name.sql` | The real schema, applied in order by `npm run db:migrate`. Forward-only |
| `schema/app-v0-draft.sql` | The full design (81 tables). Tables move from here into a migration when a feature needs them |

## Everyday commands
| Task | Command |
|---|---|
| Start the database | `docker compose -f catalog/docker-compose.yml up -d` |
| Apply new migrations | `npm run db:migrate` (`npm run db:migrate status` lists them) |
| Regenerate query types after a migration | `npm run db:types` (writes `src/server/db-types.ts`) |
| Copy old JSON accounts in (once per server) | `npm run db:import-users` (dry run), then `node scripts/db/import-users.mjs --apply` |
| Add or remove the demo readers | `npm run db:seed-demo` / `npm run db:seed-demo -- --remove` |
| Give demo readers their characters, or update them (D-110) | `npm run db:seed-demo -- --characters` |
| Load more characters (`db/characters/*.tsv`, D-108) | `npm run db:characters` |
| After a catalog load (merged books) | `SELECT ops.reconcile_catalog_ids();` |
| Do the lists stay fast with 50,000 readers? (throwaway database `boio_scale`, about 3 minutes) | `npm run scale`; after a change to `src/server/reader/` |
| Account journey test (dev server running, Applink mock on) | `npm run smoke` |
| Reader journey test: library, reviews, follows, blocks, shelves, hearts, comments, notifications, highlights (needs demo readers) | `npm run smoke:reader` |

## Rules
- Never edit a migration that has been applied anywhere: the runner stops on a changed checksum. Add a new file.
- Every rule the database can enforce goes in the migration (CHECK, UNIQUE, foreign keys); the app adds friendly messages.
- No foreign keys into `catalog.*`: the catalog is swapped on each snapshot load (docs/08 §3).
- Phone numbers are never stored: `credential.phone_hash` is a keyed hash (`PHONE_HASH_KEY`, never changed once set).
- Code reads and writes app tables only through `src/server/db.ts` (Kysely, typed).

## Connection
`APP_DATABASE_URL`, default the local container (`postgresql://boio:…@127.0.0.1:5433/boio_catalog`).
