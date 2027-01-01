# The server and its backups

For whoever looks after the live machine. Address, account, keys and bucket names are in `internal/`, never here: the repository is public. This page writes `<site>`.

**This describes how it is meant to be. Before you rely on it, compare it with what the server really runs** (`crontab -l`, `/etc/cron.d/`, the compose file, the size and date of the newest dump), and correct what differs.

## What runs

One small machine with a fixed address, which Applink has on its list. On it:

- the app (a systemd service, Node), behind a web server that handles HTTPS;
- PostgreSQL 17 in Docker, reachable only from the machine itself;
- in the app's folder: `.env.production` (mode 600), `.data/` with uploaded pictures, `catalog/` with a small Python environment (`psycopg` only) for loading releases.

Covers come from a private bucket behind a CDN. Without one the app's `/covers` route serves `COVER_SERVE_DIR`.

**PostgreSQL is set for little memory:** 128 MB shared buffers, 4 MB `work_mem`, no parallel workers, no `jit`, at most 30 connections, a memory limit on the container, and slow statements logged. The machine has a swap file it should rarely use (`vm.swappiness=10`).
`wal_level = minimal` makes loads cheap, and means that **there is no recovery to a point in time: the dumps are all there is.**

Disk: two catalog releases, a third while loading, two release files. Look at `df -h` before a load; delete older release files.

## Backups

What exists **only** on the live site:

| What | Where |
|---|---|
| Everything readers, authors and publishers write | the schemas `identity`, `library`, `social`, `community`, `billing`, `ops` |
| What people decided about the catalog | in `catalog`: `suggestion`, `claim`, `owner`, `override`, `decision`, `edit_log`, `curation_*`, `review_queue` |
| Uploaded pictures (profiles, shelves, groups, pages, proofs) | the app's `.data/` |
| `PHONE_HASH_KEY` and the other secrets | `.env.production`. Without the phone key nobody can sign in again: keep a copy in a safe place outside the server |

The catalog's read data need no dump: the release files are their backup.

Each night, and before every migration or release:

```bash
docker exec <db> pg_dump -U <user> -d <database> -Fc \
  -n identity -n library -n social -n community -n billing -n ops > app-<date>.dump
docker exec <db> pg_dump -U <user> -d <database> -Fc \
  -t catalog.suggestion -t catalog.claim -t catalog.owner -t catalog.override -t catalog.decision \
  -t catalog.edit_log -t 'catalog.curation_*' -t catalog.review_queue > catalog-user-<date>.dump
tar -czf data-<date>.tgz .data          # the app's folder; leave out covers, they are in the bucket
```

- Keep 14 days, and **copy them off the machine** the same night; a backup on the same disk is none.
- Dumps hold personal data: a private place, encrypted, deleted on time.
- A new app schema goes into the first line. A nightly job that fails must say so to somebody.

### Restore drill

Twice a year, and before the public launch. On an empty PostgreSQL 17, never on the live one:

1. `pg_restore` the app dump.
2. `CREATE SCHEMA catalog`, `pg_restore` the user tables.
3. `snapshot load <last release file>`: it takes the restored rows as the live ones and builds the rest around them.
4. Unpack `.data`, start the app against it with a copy of `.env.production`.
5. Sign in with a test account; open its library, a shelf with a picture, a book with reviews. Compare the counts of `identity.app_user`, `library.log` and `library.entry` with the live ones.
6. Write down the date, how long it took and what was missing.

## Later

At the public launch: a managed PostgreSQL with recovery to a point in time, in the same zone as the app. `snapshot load --db <url>` works against it; `wal_level` cannot be minimal there, so a load takes longer. Other steps and when: [database](../app/database.md) "When to add what".
