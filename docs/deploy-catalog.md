# Deploying the book catalog

How the catalog ([D-023](01-decisions.md), [`catalog/`](../catalog/README.md)) gets from the build machine to production, and back again for what people decided in production. Code: [`catalog/boio_catalog/snapshot.py`](../catalog/boio_catalog/snapshot.py).

## The idea

The catalog is **built** on the build machine (raw sources, the pipeline and AI curation need far more than the server has). Production only **serves** it, and **collects** what people decide there (reports, claims, librarian decisions, owner edits).

```
build machine                                              production (EC2 t4g.micro, Postgres 17 in Docker)
─────────────                                              ──────────────────────────────────────────────────
1  snapshot pull  ◄──── user tables (3-way merge) ──────── catalog.suggestion, claim, owner, override,
                                                             decision, edit_log, curation_*, review_queue
2  crawls, build, slugs, curation
3  snapshot export  →  snap_<ts>.tar  (~170 MB)
4                      scp  ──────────────────────────────►  snapshot load: new schemas catalog__<ts> /
                                                             serving__<ts>, indexes, ANALYZE, push local
                                                             user-table changes, swap (≈50 ms), keep 1 previous
   snapshot rollback  (any time) ─────────────────────────►  previous snapshot live again
```

The app's SQL does not change: it reads `catalog.*` and `serving.*` as before.

## Production layout

| Schema | Holds |
|---|---|
| `catalog`, `serving` | The live snapshot: real tables with keys and indexes, the views (`serving.work_author`, `serving.work_translation`, `catalog.work_contained_in`), the functions (`catalog.norm`, `title_key`, `isbn13`, `series_fold`), and the **user tables** |
| `catalog__<name>`, `serving__<name>` | A snapshot that is not live: one being loaded, and the previous one kept for rollback |
| `snap_meta.version` | Every snapshot: `loading`, `ready`, `live`, `previous` or `dropped`, with its manifest and load stats |

`serving.book_search` is a plain table in production, shipped ready-made (it is a materialized view only on the build machine). Nothing in production refreshes it.

**The swap** (`activate`) is one transaction: `catalog` and `serving` are renamed to `catalog__<old>`/`serving__<old>`, the new pair is renamed to `catalog`/`serving`, and the user tables move into the new `catalog` with `ALTER TABLE … SET SCHEMA`. Nothing is copied. Queries already running finish on the old tables, and new ones see the new tables. Renaming a schema doesn't wait for readers. Moving a user table waits for queries on that table (lock timeout 2 s, up to 5 tries, and if it still can't get the lock nothing changes).

Real tables rather than views is deliberate. The book page's people query groups by `person.id` and relies on the primary key, which a view does not have.

## What a snapshot contains

Only what the app reads. The list was taken from `src/server/catalog/*.ts`, `src/middleware.ts` and `src/app/api/**`, and lives in `READ` in `snapshot.py`.

| Table | Rows shipped |
|---|---|
| `work` | not `hidden` (159 hidden works left out; their pages 404 anyway). `extra` keeps only `contents` |
| `edition`, `contribution`, `cover`, `offer` | of those works. `edition.extra` is emptied (only used to build `book_search`) |
| `person`, `publisher`, `series` | all |
| `alias` | person and publisher only (the admin pickers); work aliases are inside `book_search` |
| `identifier` | `isbn_claimed`, `isbn13_alt`, `wikidata` (13k of 409k rows) |
| `subject`, `series_entry`, `work_content`, `work_relation` | of included works |
| `slug`, `redirect` | for included entities (old ids of merged works included) |
| `key_map` | only the person/publisher keys named by review-queue items (the review page resolves them), 3.5k of 970k |
| `bundle` | all (if the build has it) |
| `piece`, `piece_in`, `piece_text`, `piece_audio`, `trivia` | live (not revoked) rows; texts and recordings of public-domain pieces only. Run `pieces apply` and `trivia apply` after a build, before the export |
| `serving.book_search` | not `hidden` |
| functions, the three views | as DDL |

**Not shipped:** `raw.*`, `build_stage.*`, `catalog.field_source`, `catalog.description` (unread, and Rokomari text is not cleared for publication), the rest of `key_map`. Indexes are rebuilt at load, not shipped.

**User tables** are not part of the read data. The file carries the rows changed locally since the last pull (the AI curator's decisions, new review-queue items from the build). `load` applies a row only if production still holds the version that was pulled.

**Format:** one uncompressed `.tar`, with `manifest.json` first (DDL, row counts, SHA-256 per file) and then `COPY` text, gzip-compressed per table. `load` streams it, so it is never unpacked on disk and uses little RAM, and it checks every checksum and row count. The same Postgres major version (17) is needed on both sides. The format is plain text, so the CPU architecture doesn't matter (x86 build machine, ARM server).

### Measured (2026-12-10, 285k works, build machine)

| | |
|---|---|
| Export | **32 s**, file **170 MB** (599 MB uncompressed; `book_search` is 311 MB → 63 MB of it) |
| Load into a 768 MB-capped Postgres 17 container | **116–137 s**: COPY 20–29 s, keys and indexes 79–98 s (`book_search`'s 10 indexes 52–69 s), ANALYZE 8 s, user tables 1 s |
| On disk per snapshot | **1.07 GB** (`book_search` 578 MB with its indexes). Live + previous = 2.05 GB; **3.1 GB at peak** while a third one loads |
| Swap transaction | **30–60 ms**. 522 ms with a 4 s query running on `catalog.work`. If a query holds a user table, one retry, then 87 ms |
| Pushing user tables, first deploy | 10.3k rows (mostly `review_queue`) in under 1 s |

On a t4g.micro, expect index builds 2–4× slower (2 burstable ARM vCPUs, gp3): plan **5–10 minutes** per load, ideally at night. The app keeps serving the old snapshot the whole time.

Query times with `work_mem = 4MB` (768 MB container, shared with other jobs, so noisy):

| App query | Warm | Cold |
|---|---|---|
| ISBN scan (`isbns @>`) | 2–3 ms | 3–6 ms |
| Book page (`getWork`: work, editions, people, translations, offers; each query) | 1–13 ms | ≤ 115 ms |
| Series page | 1–3 ms | ≤ 27 ms |
| Search (`listWorks` with `q`) | 95–350 ms | 0.2–2.2 s (a common word such as আলী is the worst) |
| Browse / rails, no query (sorts all listed works) | 95–700 ms | 0.2–1.3 s |

Measured on the server (2026-12-22): fresh searches 65–250 ms (a two-word name ~750 ms). Two fixes cut the slow pages:
`/browse` (popular, newest) sorted all 143k listed works from disk (2.7 s); `book_search_popular` / `book_search_newest`
(002_serving.sql) read 21 rows in order (< 1 ms). A person's subjects, book counts and sets used `$1 = ANY(author_ids)`,
which cannot use the GIN index (2.4 s per query, on every book and author page); `author_ids @> ARRAY[$1]` uses it (15 ms).
A person's book counts per role joined their works to all of `book_search` (hash join, 1.6 s); looking their works
up by key takes 0.12 s.

Discover rails are cached for 5 minutes by the app. The `/browse` pages are not, and an index matching their `ORDER BY` would make them instant (see "For the pipeline" at the end).

## Setting up the server (t4g.micro, Ubuntu 24.04)

The box has 1 GB RAM and 16 GB gp3. Next.js (`boio` systemd service), Caddy and Postgres share it.

**Swap.** Keep the 2 GB swap file (D-014) and make the kernel reluctant to use it:

```bash
sudo sysctl vm.swappiness=10 && echo 'vm.swappiness=10' | sudo tee /etc/sysctl.d/90-swap.conf
```

**Postgres** in Docker, `/opt/boio-db/docker-compose.yml`:

```yaml
services:
  db:
    image: postgres:17-alpine            # multi-arch: pulls arm64 on Graviton
    container_name: boio-pg
    restart: unless-stopped
    env_file: .env                       # POSTGRES_PASSWORD=<choose one>; chmod 600 .env
    environment:
      POSTGRES_USER: boio
      POSTGRES_DB: boio_catalog
    ports:
      - "127.0.0.1:5432:5432"            # never on a public interface
    volumes:
      - pgdata:/var/lib/postgresql/data
      - ./postgresql.conf:/etc/postgresql/postgresql.conf:ro
    command: postgres -c config_file=/etc/postgresql/postgresql.conf
    shm_size: 128m
    mem_limit: 600m                      # Next.js needs the rest; swap absorbs load-time peaks
    memswap_limit: 1200m
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U boio -d boio_catalog"]
      interval: 30s
volumes:
  pgdata:
```

`/opt/boio-db/postgresql.conf`:

```ini
listen_addresses = '*'                   # inside the container; the port is published on 127.0.0.1 only
max_connections = 30                     # app pools: 5 (db.ts) + 2 (middleware) + loads, psql
shared_buffers = 128MB
effective_cache_size = 384MB
work_mem = 4MB
maintenance_work_mem = 64MB              # `snapshot load --mwm` sets it per session too
autovacuum_work_mem = 32MB
max_parallel_workers_per_gather = 0      # 2 burstable vCPUs: parallelism only adds memory
max_parallel_maintenance_workers = 0
jit = off                                # short queries; saves memory
random_page_cost = 1.1                   # gp3 SSD
effective_io_concurrency = 200
wal_level = minimal                      # no replicas: CREATE + COPY in one transaction writes no WAL
max_wal_senders = 0
max_wal_size = 1GB
checkpoint_timeout = 15min
log_min_duration_statement = 1000        # log queries slower than 1 s
```

With `wal_level = minimal` there is no point-in-time recovery, so backups are dumps (below). On RDS this setting is not available.

```bash
cd /opt/boio-db && docker compose up -d
```

**The app:** in `/opt/boio/.env.production` (mode 600):

```
CATALOG_DATABASE_URL=postgresql://boio:<password>@127.0.0.1:5432/boio_catalog
```

**The loader on the box:** `scripts/deploy.sh` already ships `catalog/` to `/opt/boio/catalog`. The loader needs Python and psycopg, nothing else:

```bash
sudo apt-get install -y python3-venv
cd /opt/boio/catalog && python3 -m venv .venv && .venv/bin/pip install "psycopg[binary]==3.3.10"
```

**Never run `migrate` or `build` in production.** They create the build machine's layout. `load` refuses a database that has `raw.record`, or that has a `catalog.work` no snapshot put there.

## First deploy

On a fresh, empty `boio_catalog` database:

```bash
# build machine (catalog/), after a build + slugs
.venv/Scripts/python -m boio_catalog snapshot export --out ../.data/catalog/snapshots/first.tar
scp -i ~/.ssh/<key>.pem ../.data/catalog/snapshots/first.tar ubuntu@<server>:/var/lib/boio/snapshots/

# server
cd /opt/boio/catalog
CATALOG_PROD_DATABASE_URL=postgresql://boio:<password>@127.0.0.1:5432/boio_catalog \
  .venv/bin/python -m boio_catalog snapshot load /var/lib/boio/snapshots/first.tar
sudo systemctl restart boio
```

The first load creates the extensions (`pg_trgm`, `unaccent`), the user tables (with their sequences starting at 1 000 000 000 000), and pushes every local user-table row, including the review queue.

## The monthly flow

Reach the production database from the build machine through SSH. Put the URL in your shell, not in a file in the repo:

```bash
ssh -i ~/.ssh/<key>.pem -N -L 6543:127.0.0.1:5432 ubuntu@<server> &
export CATALOG_PROD_DATABASE_URL=postgresql://boio:<password>@127.0.0.1:6543/boio_catalog
cd catalog
```

| Step | Command | Notes |
|---|---|---|
| 1. Pull | `.venv/Scripts/python -m boio_catalog snapshot pull` (`--dry` to preview) | Before `build`, so prod's decisions and overrides are applied. Prints per table what came from prod, what stayed local, and conflicts (prod wins) |
| 2. Sources | `nanl-crawl`, `ol-fetch` + `ol-load`, `wiki-fetch`, `wikidata-fetch` … | [README "Keeping it updated"](../catalog/README.md) |
| 3. Build | `build`, then `slugs` | One heavy job at a time |
| 4. Curate | `/catalog-curation` sessions | Their decisions travel with the next export |
| 5. Export | `snapshot export` | Into `.data/catalog/snapshots/snap_<ts>.tar`. If the newest covers could not be uploaded: `--covers-until <time of the last covers push>`, or their pictures break |
| 6. Copy | `scp …/snap_<ts>.tar ubuntu@<server>:/var/lib/boio/snapshots/` | Keep the last two files on the server, delete older ones |
| 7. Load + swap | on the server: `.venv/bin/python -m boio_catalog snapshot load /var/lib/boio/snapshots/snap_<ts>.tar` | 5–10 min; the app keeps serving. Prints push counts and conflicts, replayed overrides and the swap time. `--no-swap` stages only, then `snapshot activate <name>` |
| 7b. Demo pages | on the server, in `/opt/boio`: `npm run db:demo-pages` | While the site is a demo (D-102): a load replaces the tables the test accounts' invented pages live in |
| 7c. Merged books | on the server, in `/opt/boio`: `npm run db:characters` | Runs `ops.reconcile_catalog_ids()`, so readers' rows follow books merged since the last load. A deploy does it too (`scripts/deploy.sh`), a load alone does not |
| 8. Check | `snapshot status`; open a book, an author, a series, search, scan an ISBN | |

`load` can also run from the build machine through the tunnel. It's slower, because the data crosses the tunnel uncompressed (`ssh -C` helps).

`load` also replays overrides made in production after the pull onto the new snapshot (an owner edits a description while you build), so the edit stays visible.

### Suggestions only

`snapshot pull-suggestions` (`--dry` to preview) fetches just the "Suggest an edit" rows; `/catalog-curation` runs it at
the start of every session. It reads over SSH with the host and key of `scripts/deploy.sh`, so it needs no tunnel or database URL. A report
already decided here stays decided, and that decision reaches production with the next load. It does not replace step 1:
approvals, claims and owner edits made in production still need the full pull before a build.

### Rollback

```bash
.venv/bin/python -m boio_catalog snapshot rollback      # previous snapshot live again (≈50 ms)
.venv/bin/python -m boio_catalog snapshot rollback      # again = roll forward
.venv/bin/python -m boio_catalog snapshot status
```

One previous snapshot is kept (`load --keep N` for more; each costs ~1.1 GB). Rollback swaps the read data only. User tables stay as they are, since they're one set of rows whichever snapshot is live. A review item pushed with the newer build may then name an entity the older snapshot lacks, and the review page shows it as not found.

### How the user-table sync works

Both sides write the same tables. The AI curator and the build write locally. Staff, readers and owners write in production.

- **Ids never collide.** Rows created in production get ids from `1 000 000 000 000` up (`load` sets the sequences). Local ids stay below. That's still far below `Number.MAX_SAFE_INTEGER`, so `Number(id)` in the app is fine.
- **Merge base.** `pull` stores production's rows as it read them (`snapshot_sync.base`, build machine only).
  - **pull:** prod changed and local didn't → prod's row. Local changed and prod didn't → kept, pushed by the next load. Both changed differently → prod wins, listed.
  - **load:** a locally changed row is applied only if prod still has the pulled version. Otherwise prod keeps its row, listed.
- **`review_queue`.** Its rows come from the build (new items, open items it no longer produces are deleted) and its status from people on either side. A dedupe key held by another id is left alone in prod, and replaced locally (prod wins).
- **Idempotent.** Running `pull` or `load` twice changes nothing the second time.
- **Schema changes.** `load` creates missing user tables and adds missing columns to the production user tables from the build machine's definitions. It never drops anything.

## Backups

- **Read data:** the snapshot files. Keep the last two on the server, and all of them on the build machine or in S3.
- **User tables:** these are the only data that exist only in production. Dump them nightly. It's small and fast. `/etc/cron.d/boio-catalog-backup`:

  ```
  15 3 * * * ubuntu docker exec boio-pg pg_dump -U boio -d boio_catalog -Fc -t 'catalog.suggestion' -t 'catalog.claim' -t 'catalog.owner' -t 'catalog.override' -t 'catalog.decision' -t 'catalog.edit_log' -t 'catalog.curation_*' -t 'catalog.review_queue' > /var/backups/boio/catalog-user-$(date +\%F).dump && find /var/backups/boio -name 'catalog-user-*' -mtime +14 -delete
  ```

  Copy them off the box, for example `aws s3 cp … s3://<bucket>/catalog/` with an instance role. No keys go on the box.
- **Restore drill:** empty database → `CREATE SCHEMA catalog` → `pg_restore -d boio_catalog <dump>` (the user tables with their sequences) → `snapshot load <last file>`. The load treats the restored tables as production's rows, merges in the file's changes, sets the sequences, and moves the tables into the new live `catalog`.
- An EBS snapshot of the volume, weekly (Data Lifecycle Manager), covers the rest of the box.

## Disk budget (16 GB gp3)

OS ~3 GB, app (`node_modules` + `.next`) ~1 GB, Docker images ~0.5 GB, catalog 2.1 GB (3.2 GB while loading), WAL ≤ 1 GB, two snapshot files 0.35 GB. That leaves room, but check `df -h` before a load. `load --keep 0` drops the previous snapshot right after the swap if space gets tight (no rollback then).

## Alternative: Amazon RDS

The same tool works against RDS for PostgreSQL 17. Only `--db` changes.

- **Instance:** db.t4g.micro (1 GB) with gp3 storage, 20 GB, in the same VPC and AZ as the EC2 box. Its security group allows 5432 from the EC2 security group only, and it's not publicly accessible.
- **Parameter group:** `shared_buffers` is set by RDS (about 25 % of RAM). Set `work_mem 4096` (kB), `maintenance_work_mem 65536`, `max_parallel_workers_per_gather 0`, `jit 0`, `random_page_cost 1.1`. `wal_level` cannot be `minimal`, so the load writes WAL and takes a little longer.
- **Extensions:** `pg_trgm` and `unaccent` are allowed. The master user can create them, and `load` does.
- **Load from the EC2 box** (same VPC): `snapshot load <file> --db postgresql://boio:<password>@<rds-endpoint>:5432/boio_catalog?sslmode=require`. From the build machine it goes through the EC2 box as a jump host.
- **Backups:** automated backups with point-in-time recovery replace the nightly dump. Keep the snapshot files anyway.
- **Trade-off:** it frees ~600 MB on the app box and gives managed backups, but costs extra per month (check current RDS pricing) and adds a network hop of about 1 ms per query. The app runs several queries per page, so a few ms per page.

## Covers (D-061)

Cover thumbnails are files, not database rows: the snapshot ships only their keys (`catalog.cover.file`).
Files are named by checksum and never change, so uploads only add files.

- **Launch setup (one time):** an S3 bucket (private, Block Public Access on) in the deploy AWS profile, and a
  CloudFront distribution in front of it with Origin Access Control. Build the app with
  `NEXT_PUBLIC_COVER_BASE=https://<distribution>.cloudfront.net`.
- **After each `covers mirror`:** `.venv/Scripts/python -m boio_catalog covers push --bucket <bucket> --profile <profile>`
  (`--dry` first), before loading the snapshot that refers to the new files.
- **After a cover is taken down (D-078):** pages stop showing it at once, but its files stay reachable until the next
  `covers push`, which deletes them from the bucket and prints the paths to invalidate on CloudFront. Pull the live
  decisions first (`snapshot pull`).
- **Without a CDN:** run `covers serve`, then copy `.data/covers_serve_new` to the server as `covers_serve` (what readers get) and `.data/covers` to the
  server's `.data/` (or set `COVER_SERVE_DIR` and `COVER_DIR`); the app's `/covers` route serves them with a
  one-year cache. About 1 GB each.

## Extending

- **A new table or column the app reads:** add the table to `READ` in `snapshot.py` (with a row filter if only some rows matter). New columns of shipped tables, and new indexes, travel automatically.
- **A new table people write in production:** add it to `USER` (primary key, foreign-key order). Never put it in `READ`, or a swap would hide its rows.
- **Not shipped on purpose:** `catalog.description`. If the app starts reading it, add it with a filter that excludes `source = 'rokomari'`.

## For the app and the pipeline

- **App: nothing needs to change.** It needs `CATALOG_DATABASE_URL` set in production. `isCatalogUnavailable` already covers the rare 2 s lock wait during a swap (`55P03`).
- **Hidden works** are not in production, and their pages 404 as before. Staff cannot un-hide one from the production admin. Do that on the build machine, or ship them with `export --include-hidden`.
- **Owner and librarian edits** write `catalog.work` / `person` / `publisher` directly in production and are kept as overrides. The next snapshot includes them, through pull + build, or through the replay at load. Lists and search (`book_search`) catch up at the next build, as today.
- **Pipeline (suggestion):** an index matching browse's order would make `/browse` and the rails instant:
  `CREATE INDEX book_search_popular ON serving.book_search ((authors IS NOT NULL) DESC, popularity DESC NULLS LAST, edition_count DESC, (cover_url IS NOT NULL) DESC, year DESC NULLS LAST) WHERE visibility = 'listed';`
  Added to `002_serving.sql`, it ships with the next snapshot without further changes.
