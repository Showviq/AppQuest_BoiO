# Releasing the app

For whoever puts a new version of the app on the live site. Only when the owner says so. The catalog has a release of its own: [release-catalog](release-catalog.md).

The app is built and tried in a container **on the PC**, never on the server, whose memory is shared with the database. The server unpacks the finished build beside the running app, changes folders and restarts; readers notice some seconds.

## Before

1. `npm run check` is green, the work is committed and merged. Only `HEAD` is shipped: no uncommitted edits, no `.env*`, no `.data/`.
2. Look at the live site and `internal/active-work.md`: several sessions may release.
3. Docker Desktop runs. Host and key come from `BOIO_HOST` and `BOIO_KEY`, or `internal/deploy.env` (never committed).
4. A migration in this version: dump the app schemas first ([server](server.md) "Backups").
5. Does the new code need catalog tables that the live release does not have yet? Then load the catalog first.

## Run

`bash scripts/deploy.sh` (Git Bash). It:

1. takes the `NEXT_PUBLIC_*` values from the server, because they are written into the browser's code at build time;
2. builds, starts the build and opens a page and its script;
3. uploads, unpacks beside the running app, installs packages when `package-lock.json` changed;
4. runs new migrations and `characters.mjs`, which also moves readers' rows of merged books;
5. changes the folders, restarts, asks `/login`. **No answer: the old version goes back by itself.**
6. opens the main pages once, so no visitor waits for the lists that are kept ready.

## After

- Open a book, an author, a search, and sign in. Write the version into `internal/active-work.md`.
- Migrations only go forward: a version that goes back keeps the new tables. Write them so that the version before still runs.
- The version before stays in `.previous` on the server until the next release.
