# Project Status

_Updated: 2026-12-12._ Short on purpose: the details live where they are checked.

| Question | Where the answer is |
|---|---|
| What is real and what is a Demo page? | `demoPaths` / `guestDemoPaths` in [routes.ts](src/components/routes.ts): every page listed there carries the Demo label |
| Why is it built this way? | [Decision log](docs/01-decisions.md), newest first |
| Does it work? | `npm run check` (types, lint, guard scripts), `npm run smoke` (sign-up), `npm run smoke:reader` (reader journey), catalog tests ([catalog/README.md](catalog/README.md)) |
| What is the database? | [db/README.md](db/README.md) and `db/migrations/` |

## Now
- **Real:** sign-up and sign-in (Applink OTP), subscription status, the Bangla catalog, and for signed-in readers: library, logs, reviews, follows, blocks, shelves, hearts, comments, highlights, notifications (PostgreSQL).
- **Demo:** marketplace, reading, play, events, groups and clubs (D-035, D-036); every page for signed-out visitors.
- **Not built:** CaaS (Pro, tips) and SMS opt-in offers.

## Known limitations
- The live server still runs the 29 November build, with no database, until the next deploy.
- One request loads every reader a viewer can see (up to 300 readers, 600 reviews): fine for the demo, needs paging before launch.
- No CI yet: checks run by hand before each commit.
