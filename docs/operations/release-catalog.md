# Releasing the catalog

For whoever puts a new state of the catalog on the live site. Only when the owner says so. The app: [release-app](release-app.md). The machine: [server](server.md).

The catalog is worked on here; the live site only serves it, and collects what people decide there. Each release is a snapshot: a file with what the app reads, loaded beside the running one and switched in an instant.
The release before stays, so going back takes a moment. Code: `catalog/boio_catalog/snapshot.py`.

**Never run `migrate` or an import on the live database.** `load` refuses a database that holds raw sources.

## Steps

From `catalog/` with `PY=.venv/Scripts/python`. Reach the live database through an SSH tunnel, with its URL in the shell as `CATALOG_PROD_DATABASE_URL`, never in a file of the repository.

1. **Nothing in hand:** no round running, the last `close_session.sh` finished without a failure.
2. **Take in what people did on the live site:** `$PY -m boio_catalog snapshot pull` (`--dry` first: hundreds of conflicts are a fault, not people's work; stop and look), then `$PY -m boio_catalog.desk intake`, then `bash close_session.sh`. Without this their decisions are missing in the release.
3. **Covers,** before the snapshot that names them. Both folders must be named, or the wrong copies go out, some with the shop's mark:

   ```bash
   export COVER_CLEAN_DIR=../.data/covers_recovered COVER_SERVE_DIR=../.data/covers_serve_new   # in a worktree: the main checkout's .data
   $PY -m boio_catalog covers apply
   $PY -m boio_catalog covers serve
   $PY -m boio_catalog covers push --bucket <bucket> --profile <profile> --dry     # read it, then without --dry
   ```

   Then **compare the bucket's whole list with every file `catalog.cover` names**, not a sample. Changed files with the same name need an invalidation at the CDN; `push` prints the paths.
   When an upload could not finish: export with `--covers-until "<time of the last full upload>"`.
4. **Export:** `$PY -m boio_catalog snapshot export`. It writes `.data/catalog/snapshots/snap_<time>.tar` and prints the counts: compare them with the last release.
5. **Dump** the app schemas and the catalog's user tables on the server ([server](server.md) "Backups").
6. **Copy** the file to the server. Look at the free disk first: a third release beside two needs about half as much again.
7. **Load without switching,** on the server in the app's `catalog/`: `.venv/bin/python -m boio_catalog snapshot load <file> --no-swap`. The site goes on meanwhile. Read the conflicts it lists: the live row wins.
8. **Switch:** `snapshot activate <name>`, then `snapshot status`.
9. **After every load,** in the app's folder:

   | Command | Why |
   |---|---|
   | `npm run db:characters` | readers' rows follow merged books; characters find their books |
   | `npm run db:demo-pages` | while the site is a demo: a load replaces the tables the invented pages live in |
   | `npm run db:boio-shelves` | when Boi-O's own shelves changed |
   | `npm run db:shelf-themes` | shelves follow changed genres and topics |

10. **Look:** a book, an author, a series, a search, an ISBN scan, a cover. The first page after a switch may be slow; the app fills its lists itself (`src/instrumentation.ts`), so give it a few minutes, and do not deploy the app in between.
11. Write the release into `internal/active-work.md`: name, counts, what waits.

**Back:** `snapshot rollback` makes the release before live again; once more goes forward. It changes only what is read: people's decisions stay. The app version must fit the release.

## What travels

- **Only what the app reads:** the list `READ` in `snapshot.py`. Hidden works, held-back works, raw sources, `core`, `desk`, `ref` and shop texts stay here. Texts and recordings of pieces only while they are public domain.
- A new table or column the app reads: into `READ`. New columns of listed tables and new indexes travel by themselves.
- **People's tables** go both ways: suggestions, claims, owners, overrides, decisions, edit log, curation, review queue (`USER` in `snapshot.py`). Never put one of them into `READ`: a switch would hide its rows.
- A row is changed on the live side only if it is still as we pulled it. Both changed: the live one wins, and it is listed. Ids made there start at 1,000,000,000,000, so they never meet ours.
- An edit made there after the pull is laid over the new release, so it stays visible.
- Both databases have the same major version of PostgreSQL. The file is checked by checksum and row count.

`snapshot pull-suggestions` fetches only readers' suggestions, without a tunnel; the curation skill uses it. It does not replace step 2.

## Taking a cover off the live site

Pages stop showing a blocked cover at once, but the file answers until the next `covers push`, which deletes it and prints the path for the CDN. Do that on the same day when a rights holder asked.
