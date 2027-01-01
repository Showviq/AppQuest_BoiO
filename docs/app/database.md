# The app database

For anybody who adds a table, a query or a migration. Commands: [db/README](../../db/README.md). Lists of readers, reviews and shelves: also [scaling](scaling.md).
The real schema is `db/migrations/`, the types `src/server/db-types.ts`. Old migrations name a first draft, `app-v0-draft.sql`: it is gone, git has it.

**When goals conflict:** right and private first, then fast to read, then fast to write, then cheap. Fast reading is paid for with stored counts and indexes, never with weaker rules.

## Decisions

1. **One PostgreSQL, a schema for each area:** `identity`, `library`, `social`, `community`, `billing`, `ops`, beside the catalog, so that one query joins reviews to books. Code for an area stays in its module under `src/server/`.
2. **No foreign keys into the catalog:** a release swaps its schemas. Catalog ids are plain `uuid`, and never change. After each load `ops.reconcile_catalog_ids()` moves readers' rows of merged books; where a reader has rows on both, the newer wins. Every column with a catalog id stands in `ops.id_ref`: **a new one must be added there.**
3. **Ids are UUIDv7, made by the app:** in order of time, known before the insert, and they tell no counts. Addresses use handles and slugs.
4. **The database enforces the rules:** CHECK, UNIQUE, partial unique indexes. The app gives the friendly words.
5. **Short lists of values are `text` with a CHECK,** not enum types: one line to add one.
6. **Counts are stored and kept by triggers** in the same transaction (`library.work_stats`, `library.user_stats`). `library.recount_work_stats()` makes them again.
7. **JSON only for what is read whole** and never searched. What is joined, filtered or counted gets a column.
8. **Only added to, never changed:** consents, provider events, charges.
9. **Public things are hidden by `deleted_at`, private ones really deleted.**
10. **Lists continue after the last row seen,** never by `OFFSET`; the index has the list's order.
11. **SQL first:** numbered migrations, forward only, and Kysely with generated types.
12. **Two pools:** the catalog's reads only and gives up quickly during a load; the app's (`src/server/db.ts`) is the only one that writes reader data.

## How things are modelled

| Question | Rule |
|---|---|
| Status, diary, stars, reading again | [reading](reading.md) |
| Stars of a private account | count, without a name; the text only for accepted followers |
| Block | both ways; `social.can_view()` applies it |
| "Friends" | people I follow and who accepted, not both ways |
| Dislikes | on authors' posts only, seen by the writer only |
| Highlights | `visibility` public or private; `highlight_count` counts public ones |
| Hidden after reports | `hidden_at`; then cleared, or `deleted_at` |
| A type that allows no stars | checked in the API against `src/lib/book-types.ts`; what exists stays, unshown and uncounted |
| Characters | the list is in `src/lib/characters.ts`; hearts, traits and the latest quiz result in `library`; more characters are rows in `library.book_character` |
| Phone number | never stored: a keyed hash (`PHONE_HASH_KEY`) and the last three digits |
| Roles | `identity.user_role` |
| A recording hosted by us | would be a title of its own, tied to the book ([decisions](../decisions.md) C5). Not built |

## Fast queries

| Page | Served by |
|---|---|
| Book card, head of a profile | one row of `work_stats`, `user_stats` |
| Reviews and highlights of a book | `log_work_reviews`, `review_work_popular` and the same for highlights |
| Everyone's, newest or popular | `review_recent`, `review_week`, `review_popular`, `review_user`; `review_video…` with a video |
| Which book has the most | `work_stats_reviews`, `work_stats_highlights`, counted exactly up to a limit |
| My books by status, Favourite 10 | `entry_user_status`, `entry_favourite_slot` |
| Activity | `log_feed`, `activity_want`, `highlight_user`, `shelf_recent`: the newest few of each person followed, merged |
| Shelves: popular, new, by theme, with this book | `shelf_popular`, `shelf_new`, `shelf_themes`, `shelf_item_work` |
| Finding readers, shelves, groups | trigram indexes on names |

1. The first page of a list reads about as many rows as it shows. Its index leaves out what no list shows.
2. `can_view` is asked for the rows about to be shown, never for a table.
3. A value that decides how many rows match (a famous book, a busy week) is written into the query, so that the planner knows.
4. Titles and covers come from `serving.book_search` in the same query, never a call a book.
5. `npm run scale` holds each list to a number of blocks, and compares it with a slow, simple version.

**Kept ready:** only Home's and Discover's popular rows, 60 seconds in memory; who may see each is asked each time. Nothing of one reader is ever in a shared cache.

**A very popular book** is one row in `work_stats` that many readers change at once. That holds for hundreds a second. Beyond it: small difference rows, added up every few seconds.

## Privacy and access

- Every list goes through `social.can_view()` ([safety](safety.md)).
- Wanted for the launch: a database role for the app without the right to change tables, a log of staff actions, export and deletion of an account. Deleting removes private rows and keeps public ones without a name.

## When to add what

By measured point, not by date.

| When | Then |
|---|---|
| The public launch | a managed PostgreSQL with recovery to a point in time; pictures in object storage |
| A second app server | a load balancer; `identity.ephemeral` and the kept rows to Redis; a connection pooler |
| Database above 60% CPU, or far more reads than writes | a read replica; what a reader just wrote is read from the main one |
| Activity over 50 ms (95 of 100) | copy new activity to followers as it happens; writers with very many followers stay merged at reading |
| One `work_stats` row over about 200 changes a second | difference rows, as above |
| `log`, `activity` or `notification` over about 50 million rows | tables by month |
| Search over 150 ms, or filters across kinds of things | a search engine fed from PostgreSQL |
| Heavy analysis | a copy elsewhere, never on the main database |
| Recommendations | `pgvector` in the same database |

One database with a replica is far more than the plan for the first year needs. PostgreSQL stays the one place of truth; whatever stands beside it can be made again from it.
