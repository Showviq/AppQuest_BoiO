# Data architecture

_Draft, 2026-12-10. Decision: [D-024](01-decisions.md) (proposed). Schema: [`db/schema/app-v0-draft.sql`](../db/schema/app-v0-draft.sql) (applies cleanly on PostgreSQL 17; trigger, privacy, deal and merge checks pass)._

How Boi-O stores everything readers, clubs and partners write: what it must do, how fast it must be, the schema, and the path from the live demo to production.

## 1. Where we were (2026-12-11)

Before the app database (D-036, D-037). Readers' data is in PostgreSQL since; lists are paged since D-112.

| Data | Today | Problem |
|---|---|---|
| Book catalog (works, editions, people, publishers, series) | PostgreSQL 17, rebuilt from sources, swapped in as monthly snapshots ([deploy-catalog](deploy-catalog.md)) | ✅ Real. Read-only to the app. |
| Catalog reports, claims, curation | PostgreSQL (`catalog.suggestion`, `claim`, `owner` …) | ✅ Real |
| Users, passwords, membership | `.data/users.json` (D-010) | One process, whole file rewritten per change |
| OTP flows, rate limits | Process memory | Lost on restart; breaks with two app servers |
| Library, logs, reviews, shelves, follows | Browser `localStorage` | Not shared between readers or devices; no real ratings |
| Marketplace, partner applications | `localStorage` + seed data | Same |
| Comments, event sign-ups, blocks, quiz XP, follows of authors | Component state | Lost on reload |
| Magazine, audio, quizzes, events, Boi Mela | TypeScript seed files | Editorial data with no editor |

Inventory: 15 `localStorage` stores, 11 kinds of component-only state, and around 20 seed datasets. Books are already referenced everywhere by **catalog work id**, which the schema keeps.

## 2. Goals and priorities

### Functional goals

| # | Goal | Priority | Phase |
|---|---|---|---|
| F1 | One account across devices: profile, handle, private account, settings | P0 | Demo |
| F2 | Library per reader × book: Reading / Read / Reading list, progress, Owned, Favourite 10 | P0 | Demo |
| F3 | Logs and reviews (Letterboxd model), ratings in half stars, spoilers, re-reads | P0 | Demo |
| F4 | Real book aggregates: average, count, histogram, "reading now", review list | P0 | Demo |
| F5 | Follow (instant or request), followers/following, block | P0 | Demo |
| F6 | Activity: friends' logs and reviews, newest first, paged | P0 | Demo |
| F7 | Shelves (ordered lists), public or private, saves, popular shelves | P0 | Demo |
| F8 | Notifications: follow requests and accepts, deal updates, group requests | P1 | Demo |
| F9 | Search for readers and shelves (books already searchable) | P1 | Demo |
| F10 | Groups, channels, threads, comments, moderation reports | P1 | Done (D-083) |
| F11 | Reading together in a group: weekly parts, progress, suggestions with votes | P1 | Done (D-083) |
| F12 | Marketplace: listings, buy/offer/counter, one accepted deal, ratings | P1 | Launch |
| F13 | Partner verification, announcements, promotions, audit log | P1 | Launch |
| F14 | Reading sessions, notes, streak, goals, stats | P1 | Demo (sessions), launch (stats) |
| F15 | XP, badges, quizzes, leaderboards | P2 | Later |
| F16 | Editorial content in the database (magazine, audio, events, Boi Mela, picks, moods) | P2 | Before Boi Mela 2027 |
| F17 | Payments ledger (membership, tips, promotions) | P2 | When a paid feature ships |
| F18 | Export my data, delete my account | P1 | Launch |

### Non-functional goals

Targets are measured at the database (p95 over a day) unless stated otherwise.

| # | Quality | Demo target | Production target | Priority |
|---|---|---|---|---|
| N1 | **Fast reads.** Book page, profile, Activity, library | ≤ 30 ms DB time per page; ≤ 5 queries per page | ≤ 50 ms p95 at 50× demo load | P0 |
| N2 | **Fast writes.** Log, rate, follow, shelve | ≤ 20 ms; one transaction | ≤ 50 ms p95 | P0 |
| N3 | **Correctness.** Rules the database can enforce, it does (one entry per reader × book, one accepted deal per listing, ratings 0.5–5) | Constraints + tests | Same, plus nightly counter recount | P0 |
| N4 | **Privacy.** Private accounts, blocks, phone never stored in clear | Enforced in every list query | Same, plus audit of staff access | P0 |
| N5 | **Durability.** No lost writes | Nightly dump, 14 days (RPO 24 h) | Point-in-time recovery (RPO ≤ 5 min, RTO ≤ 1 h), tested restore | P0 |
| N6 | **Search.** Readers and shelves | ≤ 100 ms | ≤ 150 ms p95 | P1 |
| N7 | **Scales without redesign.** Stateless app; the schema works from 1 k to 1 M readers | — | 10× headroom over the 6-month plan (27 k readers) | P1 |
| N8 | **Availability** | Best effort (one box) | 99.5 % at launch, 99.9 % later | P1 |
| N9 | **Maintainability.** Typed queries, versioned migrations, one module per domain | Migrations from day one | Same, plus CI that runs them | P1 |
| N10 | **Cost.** Fits the current t4g.micro (1 GB RAM) next to the catalog | ~৳0 extra | Grows with use; managed DB when revenue allows | P1 |
| N11 | **Observability.** Slow-query log, `pg_stat_statements` | On | Plus dashboards and alerts | P2 |

**Priority order when goals conflict:** correctness and privacy, then read speed, then write speed, then cost. Fast reads are bought with extra writes (stored counters, extra indexes), never with weaker constraints.

## 3. Architecture decisions

1. **One PostgreSQL, one schema per domain.** `identity`, `library`, `social`, `community`, `market`, `partner`, `content`, `play`, `billing` and `ops` sit in the same database as the catalog, so a page can join reviews to book titles in one query. Schemas are module boundaries: each has one owner module in `src/server/<domain>/`, and other modules call it rather than its tables. This is a modular monolith: a domain could move to its own database later without rewriting the others.
2. **No foreign keys into the catalog.** The catalog's `catalog` and `serving` schemas are swapped on every snapshot load, so an FK would point at the old copy. App tables hold catalog ids as plain `uuid`s. Catalog ids never change (key map), and merges leave redirects, so after each load `ops.reconcile_catalog_ids()` moves app rows from old ids to new ones. Where a reader has rows on both ids, the newer row wins. Within the app's own schemas every reference is a real FK.
3. **UUIDv7 ids, generated by the app.** They are time-ordered, so inserts stay at the end of indexes; ids can be created before the insert (idempotent retries, offline sync later); and they don't reveal counts. Postgres 18 adds `uuidv7()`. Public URLs use handles and slugs, not ids.
4. **The database enforces the rules.** Constraints include CHECK, UNIQUE and partial unique indexes. Examples: one accepted deal per listing (`deal_one_accepted`), Favourite slots 1–10, one open partner application, ratings 1–10 in half stars, review ≤ 5000 characters. App validation gives friendly messages; the database guarantees the rule.
5. **Small vocabularies are `text` + `CHECK`, not Postgres ENUM types.** Adding a value is a one-line migration, with no type rewrites.
6. **Stored counters, kept by triggers.** Counters are kept for ratings (count, sum and histogram), reading now, review count, followers, pending requests, shelf saves and books on a shelf. A book card or profile header then reads one row, with no `COUNT(*)` over millions. Triggers run in the same transaction, so counters are never stale. A nightly job recounts and fixes drift.
7. **Read whole, write rarely → `jsonb`.** Quiz questions, audiobook chapters, story scenes, bilingual article text and UI preferences are never filtered inside, so they are JSON. Anything queried, joined or counted gets real columns.
8. **Append-only where history matters.** Consents, provider events, the XP ledger, the audit log, activity and charges are only ever added to. They are auditable, and totals can be recomputed from them.
9. **Soft delete for public content, hard delete for private data.** Logs, threads, comments and shelves get `deleted_at`, which hides them without breaking feeds and lets moderators see what was removed. Account deletion purges private rows through `ON DELETE CASCADE`.
10. **Transactional outbox for side effects.** A change and its `ops.outbox` row commit together. A worker then sends notifications, SMS and search updates and rolls up stats. Delivery is at-least-once, and handlers are idempotent. For the demo the worker is a loop in the app process; later it is its own process (Postgres-backed queue such as graphile-worker, or SQS).
11. **Keyset pagination everywhere.** Lists page with `WHERE (created_at, id) < ($1, $2) ORDER BY created_at DESC, id DESC LIMIT n`, never `OFFSET`. Every index that serves a list is built in that order.
12. **SQL-first tooling.** Migrations are numbered `.sql` files in `db/migrations/`, applied by a small runner or `dbmate`, as the catalog already does. [Kysely](https://kysely.dev) builds typed queries and `kysely-codegen` generates types from the live schema. This stays close to the hand-written SQL in `src/server/catalog/db.ts`, and handles partial indexes, triggers and several schemas, which ORMs like Prisma handle poorly.
13. **Two connection pools, one database.** The catalog pool keeps its short lock timeout (D-023) so pages degrade during a snapshot load. The app pool has normal timeouts and is the only one that writes.

## 4. Data model

```mermaid
erDiagram
  APP_USER ||--|| CREDENTIAL : logs-in-with
  APP_USER ||--o{ MEMBERSHIP : has
  APP_USER ||--o{ ENTRY : "library (per work)"
  APP_USER ||--o{ LOG : "logs / reviews"
  APP_USER ||--o{ SHELF : owns
  SHELF ||--o{ SHELF_ITEM : "ordered books"
  APP_USER ||--o{ FOLLOW : follows
  APP_USER ||--o{ ACTIVITY : produces
  APP_USER ||--o{ GROUP_MEMBER : joins
  READING_GROUP ||--o{ THREAD : has
  THREAD ||--o{ COMMENT : has
  CLUB ||--o{ CLUB_SECTION : schedule
  APP_USER ||--o{ LISTING : sells
  LISTING ||--o{ DEAL : receives
  DEAL ||--o{ DEAL_RATING : rated-by
  ENTRY }o--|| CATALOG_WORK : "work_id (no FK)"
  LOG }o--|| CATALOG_WORK : "work_id (no FK)"
  WORK_STATS ||--|| CATALOG_WORK : aggregates
```

| Schema | Tables | Notes |
|---|---|---|
| `identity` | `app_user`, `handle_history`, `credential`, `membership`, `provider_event`, `consent`, `user_role`, `user_settings`, `ephemeral` | Phone stored as hash + last 3 digits. Membership is per provider (provider-neutral). `ephemeral` is UNLOGGED: OTP flows and rate limits that survive a restart and work with two app servers. |
| `library` | `entry`, `log`, `highlight`, `reading_session`, `note`, `goal`, `work_stats`, `user_stats` | `entry` is the reader's current state per title (status includes Not finished); `log` is the diary; `highlight` holds short quotes |
| `social` | `follow`, `block`, `entity_follow`, `shelf`, `shelf_item`, `shelf_save`, `activity`, `can_view()` | `shelf_item.position` is fractional (move a book without renumbering) |
| `community` | `reading_group`, `group_member`, `group_read`, `group_read_part`, `group_part_done`, `group_suggestion`, `group_vote`, `thread`, `thread_book`, `thread_heart`, `thread_follow`, `author_post`, `author_post_reaction`, `comment` | A group reads one book at a time; finished ones are kept. Reports are in `ops` |
| `market` | `area`, `listing`, `deal`, `deal_rating` | Deal states follow D-019 |
| `partner` | `application`, `post`, `post_reaction`, `staff_pick`, `promotion`, `work_audience` | Approval adds an `identity.user_role` row and a `catalog.owner` row. Studio add/remove-work requests go to `catalog.suggestion` |
| `content` | `tag`, `work_tag`, `pick`, `magazine_article`, `saved_item`, `narrator`, `audiobook`, `audiobook_narrator`, `audio_chapter`, `audio_progress`, `illustrated_classic`, `fair`, `event`, `event_registration`, `fair_stall`, `fair_signing`, `fair_crowd`, `fair_wishlist` | Bilingual text as `{"bn": …, "en": …}`. Audiobooks: §4a |
| `play` | `quiz`, `quiz_attempt`, `xp_event`, `badge`, `user_badge`, `leaderboard` | XP is a ledger, unique per source, so it is never paid twice |
| `billing` | `charge` | Idempotency key per charge; provider reference unique |
| `ops` | `notification`, `outbox`, `audit_log`, `sanction`, `appeal`, `work_ref` | `work_ref` lists every column holding a work id, for merges. Sanctions follow D-026 |

### Modelling rules (answers to open questions in the mockups)

| Question | Rule |
|---|---|
| A rating lives on the library entry *and* on each log | `entry.rating` is the reader's **current** rating and the only one counted in book averages. Each log keeps the rating it had then (diary history). Rating from a log updates the entry in the same transaction. |
| Re-reads | A new `log` with `is_reread`; the entry stays one row |
| Private accounts in book reviews | Ratings still count in averages (anonymous). Review **text** shows only to approved followers. Search lists private readers by name and handle only. |
| `showActivity` / `privateHistory` settings | Merged into one `show_activity` flag: off = my logs don't enter followers' Activity (they stay on my profile) |
| Blocking | Two-way. Removes follows both ways. Hides profiles, reviews and listings. Blocks follow requests, deal requests and comments. `social.can_view()` applies it. |
| "Friends" | People I follow (accepted), not mutuals |
| Author posts with likes | `partner.post` + `partner.post_reaction` (+1 / −1). Likes are public; dislikes are counted but shown only to the author (D-027) |
| Marketplace "party" was a name or a handle | Every party is a user id; names are joined when shown |
| Event / meeting host as free text | `host_type` + `host_id` (publisher, person, group, club, user) |
| Two character types | One list in `src/lib/characters.ts` (D-105); readers' hearts and traits in `library.character_heart`, `library.character_trait`. The latest quiz result (D-110) is `library.which_character`, one row per reader. More characters (D-108) are rows: `library.book_character`, and `library.book_character_in` for their works and series |
| Genres per book (moods removed, D-027) | `content.work_tag`, with source `editorial`, `subject_map` (from catalog subjects) or `crowd` |
| Not finished (D-027) | Status `not_finished`. The app prompts "Still reading?" at 30 days without progress; a nightly job moves `reading` rows whose `last_progress_at` is older than 60 days and sends a notification with undo. Not counted in `reading_now` |
| Highlights (D-027) | `library.highlight`, with `visibility` public (default) or private: private rows never reach Activity, Browse or the book page, and `work_stats.highlight_count` counts public ones only. Limits: ≤ 400 characters and ≤ 60 words (database CHECK); ≤ 50 per reader per book (app + nightly audit); source `typed` or `scan` (on-device text recognition, image never uploaded) |
| Daily quiz (D-027) | `play.quiz.daily_on` picks the day's quiz; `quiz_attempt` is unique per reader and quiz; past quizzes are a Pro check in the app |
| Partner insights (D-025) | `partner.work_audience`, rebuilt nightly; buckets under 10 readers stored as NULL |
| Hidden content (D-026) | `hidden_at` on logs, highlights, posts, threads, comments, shelves and listings; set after 3 reports, cleared or replaced by `deleted_at` on review |
| "Popular reviews" with no likes | Rank by the reviewer's followers and the review's length and age, computed by a job; for the demo, newest first |
| Book types (D-031) | Writes check the work's type against `src/lib/book-types.ts` in the API (no FK into the catalog, so not a database constraint): a log, rating, review or highlight on a report or magazine issue is refused; shelves take any type. If a type loses a capability after a catalog load, existing rows stay but are not shown or counted (`work_stats` recount skips them). |
| Old demo ids (`himu`, `feluda`) | Rewritten to work ids by the localStorage import and the seed script; never stored |

### 4a. Audiobooks

- An audiobook recording is **its own ratable title** (`content.audiobook`), linked to its original work like an adaptation (`original_work_id`). A work can have several recordings (public-domain classics read by different narrators; full, abridged, dramatised).
- Its id comes from the same UUID space as catalog works, so `library.entry`, `library.log`, `library.highlight` and `library.work_stats` take it as `work_id`. Ratings, reviews and shelves work unchanged.
- Lists that show titles resolve ids through one lookup: `serving.book_search` for works and `content.audiobook` for recordings. It is written as a SQL function that names the catalog at call time, never a view, because the catalog schema is swapped (§8).
- Audio files live in object storage (`audio_chapter.media_key`) and are streamed; they are never stored in the database.
- Rights: `public_domain`, `licensed` or `own`. Only `live` recordings are listed. Demo recordings are marked `is_demo`.
- Later: a catalog source for audiobooks could add them to the catalog itself. The app ids stay, with a redirect, as for any merge.

## 5. Hot queries and how they stay fast

Measured targets are N1/N2. Each row lists the index that serves the query.

| Page / action | Query | Served by |
|---|---|---|
| Book card / page header | 1 row from `library.work_stats` | Primary key |
| Book page reviews | Reviews of a work, newest or most hearted, `can_view` filtered, keyset paged | `log_work_reviews`, `review_work_popular` (partial: only reviews) |
| Community › Reviews, Highlights | Everyone's, newest or popular; one book, or an author's books; people I follow | `review_recent`, `review_week` + `review_popular`, `review_user` and the same for highlights; `review_video*` for reviews with a video |
| Which book has the most | Counters, checked exactly up to 20 | `work_stats_reviews`, `work_stats_highlights` |
| Book page "Friends who read it" | Logs on the work by people I follow | `follow` primary key + `log_user_recent` |
| Profile header | `app_user` + `user_stats` | Primary keys |
| Profile Read / Reading list | My entries by status, newest first | `entry_user_status` |
| Favourite 10 | Entries with a slot | `entry_favourite_slot` |
| Activity (friends) | Logs, "want to read", highlights, shelves and posts of followees, newest first | `log_feed`, `activity_want` + `entry_want`, `highlight_user`, `shelf_recent` (see §6) |
| Bell dot | `user_stats.pending_requests` + unread notifications | Primary key, `notification_unread` (partial) |
| Popular shelves | Public shelves by saves | `shelf_popular` (partial) |
| Reader / shelf / group search | Trigram match on name and handle | GIN `gin_trgm_ops` indexes |
| Marketplace browse | Active listings, newest or by area and price | `listing_browse`, `listing_area_price` (partial: active only) |
| Seller inbox | Deals waiting on my listings | `deal_seller_inbox` |
| Log a book | `INSERT log` + `UPSERT entry` + `INSERT activity` + outbox, one transaction | Triggers update `work_stats` and `user_stats` |

**Joining book data.** Lists hold work ids; titles, authors and covers come from `serving.book_search` in the same query (one join on its primary key). Pages never call the catalog once per book.

**The rules behind the table** (D-112):

1. A list has an index in its own order, so the first page reads about as many rows as it shows. The index leaves out what no list shows (deleted, hidden, no review text).
2. The next page starts after the last row seen (`src/server/reader/paging.ts`), so page 500 costs what page 1 costs.
3. `can_view` costs about 45 µs a row: it is asked for the rows about to be shown, never for a whole table.
4. When a value decides how many rows match (a famous book, a busy week), it is written into the query instead of joined, so that the planner uses its statistics.
5. `npm run scale` holds each query to a number of blocks at 50,000 readers, 500,000 logs and 400,000 follows, and checks that the fast list equals the plain one.

**What comes next, and when:**

| Sign | Then |
|---|---|
| Activity over 50 ms at the 95th percentile | Copy activity to followers' inboxes (§6) |
| Two app servers | Rate limits and the 60-second popular lists move to a shared store (Redis) |
| Database CPU above 60% for an hour a day | A bigger server first; then a read replica for signed-out pages |
| `library.log` over about 100 million rows | Partition it by reader |
| Search over 200 ms at the 95th percentile | A search engine beside PostgreSQL |

**Caching.** Only the popular rails of Home and Discover are kept, for 60 s, in the server's memory (`src/server/reader/popular.ts`); who may see each item is checked per visitor. Per-reader data is never cached in shared caches. `work_stats` is small and hot, so Postgres keeps it in memory.

## 6. Activity feed

- **Now: fan-out on read.** For each person followed the database takes their newest few from an index and merges them (`src/server/reader/feed.ts`). The cost grows with how many people I follow, not with how many readers there are: 500 of the most active take about 0.1 s.
- **Later: hybrid.** If p95 for Activity passes 50 ms, the worker copies each new activity into a `feed_inbox(user_id, activity_id, created_at)` for every follower (fan-out on write). Accounts with very many followers (authors, publishers) are still merged in at read time. The page query shape doesn't change.
- Visibility and blocks are checked at read time, so a block or a privacy change takes effect immediately, even on old items.

## 7. Counters and hot rows

- Triggers keep `work_stats` and `user_stats` exact within the transaction. The draft includes the triggers for entries, logs, follows and shelves; the same pattern applies to member counts, reply counts and RSVPs.
- **Hot-row risk:** a very popular book during Boi Mela means many transactions updating the same `work_stats` row. Postgres handles hundreds of such updates per second. Beyond that, the triggers write small delta rows instead, and the worker folds them into `work_stats` every few seconds. The read side does not change.
- `activity_7d` (Popular this week) and leaderboards are computed by jobs every 10 minutes, not live.

## 8. Catalog integration

- The app reads `serving.*` and `catalog.*`. It writes only the catalog's own user tables (reports, claims), as today.
- **After every snapshot load:** `ops.reconcile_catalog_ids()` follows `catalog.redirect`, then the nightly recount rebuilds `work_stats` for merged books. Works that disappear (store bundles) keep their app rows. Pages show "no longer in the catalog" instead of failing.
- **Backups:** the catalog can be rebuilt from snapshot files. Dumps therefore cover the app schemas plus the catalog's user tables (the cron line in `deploy-catalog.md` gains `-n identity -n library …`).

## 9. Search

- Books: unchanged (`serving.book_search`, trigram + phonetic keys).
- Readers, shelves and groups: trigram GIN indexes on name and handle, only over visible rows (partial indexes).
- **When to move to a search engine** (Meilisearch, Typesense or OpenSearch, fed from the outbox): typo-tolerant ranking across all entity types in one box, facets on the marketplace, or search p95 over 150 ms. Postgres stays the source of truth.

## 10. Privacy and security

- **Data minimisation.**
  - Phone numbers are stored as a hash for login and the last 3 digits for display. The hash becomes an HMAC with a server-side key before launch, so a leaked table can't be brute-forced from the small number space.
  - The marketplace shows a phone number only after a deal is accepted (D-019); it is fetched at that moment, never copied into the deal.
- **Least privilege.** The app's database role has DML on app schemas, read-only access to `catalog`/`serving`, and no DDL. Migrations run as a separate role. Staff actions are written to `ops.audit_log`.
- **Visibility in one place.** `social.can_view()` plus one TypeScript policy module; every list query goes through them. Row-level security is possible later, but app-level checks are simpler to test now.
- **Export and delete** (F18). Export reads every table with `user_id = me` into one JSON file. Delete sets `deleted_at`, and a job purges private rows (cascade) and anonymises public content (author set to NULL).
- **Secrets** stay in the server environment, as today. TLS is used between the app and a managed database.

## 11. Phase 1: live demo

Goal: the hero journey runs on real shared data, on the current server, at no extra cost. Steps in order:

| Step | Work | Done when |
|---|---|---|
| 1 | Migration runner + `db/migrations/0001_app.sql` (from the draft: identity, library, social, ops first) | `npm run db:migrate` creates the schemas locally and on the server |
| 2 | Kysely + generated types; `src/server/db.ts` app pool | `tsc` passes against the generated types |
| 3 | Move users out of `.data/users.json` with a one-off import; OTP flows and rate limits into `identity.ephemeral` | Sign-up, login, password change and cancel work; JSON file retired |
| 4 | API routes for library, logs, ratings, follows, shelves, activity, notifications | Each store keeps its interface; only its storage changes |
| 5 | **localStorage import:** on first sign-in after the switch, the browser sends its stores once (already migrated to work ids); the server merges idempotently | A reader's existing demo library appears on any device |
| 6 | Seed script: demo readers from `people.ts` as real users (`is_demo`), their logs, shelves and follows, so the demo is lively; `db:reset-demo` deletes `is_demo` rows | Fresh database → seeded → book pages show real averages |
| 7 | Nightly dump of app schemas, 14 days; one restore test | Restore drill documented |
| 8 | Measure: `pg_stat_statements` on; check N1/N2 on the demo data | Numbers recorded in PROJECT_STATUS |

**Scope for the demo:**
- **Real:** identity, library, logs/reviews, ratings, shelves, follows and blocks, Activity, notifications, and reading sessions.
- **Real if time allows:** groups, threads and comments.
- **Stays as seed data:** clubs, marketplace, partner, content and play.

The schema for every domain is ready, so those move over one domain at a time without redesign.

**Server fit:** app tables for a demo with a few hundred readers are a few MB. They share the catalog's Postgres container (600 MB limit). Running nothing new keeps the 1 GB box within budget.

## 12. Phase 2 and 3: production

Scale by measured triggers, not by date:

| Trigger | Action |
|---|---|
| Public launch (before Boi Mela 2027) | Managed Postgres (Amazon RDS, Multi-AZ when affordable) with point-in-time recovery. Own domain. Images (avatars, listing photos) in S3 behind CloudFront, stored as keys. Worker as its own process. |
| Second app server needed (CPU or availability) | App is already stateless; add a load balancer. Move `identity.ephemeral` to Redis (ElastiCache). Put a connection pooler in front of Postgres (RDS Proxy or PgBouncer). |
| DB CPU > 60 % sustained, or reads ≫ writes | Read replica for Activity, search, profiles and stats. Writes and read-your-own-write pages stay on the primary. |
| Activity p95 > 50 ms | Hybrid fan-out (§6) |
| One `work_stats` row > ~200 updates/s | Delta rows + roll-up (§7) |
| `activity`, `notification`, `reading_session` or `xp_event` > ~50 M rows | Monthly range partitions (primary key becomes `(id, created_at)`); old partitions archived to S3 |
| Search p95 > 150 ms, or need facets and typo ranking across entities | Search engine fed from the outbox (§9) |
| Partner analytics, recommendations | Copy to an analytics store (change data capture to ClickHouse, BigQuery or Parquet in S3); never run heavy analytics on the primary |
| A domain needs its own release cycle or team | Split it out along its schema boundary (marketplace and billing are the likely first) |

### Capacity sketch (from the 6-month plan)

- **Readers:** 27 k by May 2027, ~30 % daily at the Boi Mela peak, so about 8 k daily.
- **Traffic:** ~25 page views and 4 writes per daily reader, so ~200 k page views/day. That is ~2/s on average and ~30/s at peak, with ~3/s writes at peak.
- **Data:** ~50 logs per reader per year → ~1.4 M logs; ~3 M entries; ~10 M activity rows in the first year. All of this is small for one Postgres instance with these indexes (well under 10 GB).
- **Conclusion:** one primary with a replica covers the plan more than 10× over (N7). The scale steps above are insurance, not a near-term need.

## 13. Testing and operations

- **Migrations:** forward-only and reviewed; every migration runs in CI against a fresh database and against a copy of the previous version.
- **Database tests:** a test file runs against a throwaway database (the smoke checks used for this draft). It covers the counters after insert, update and delete; `can_view` across privacy and blocks; one accepted deal; and the merge after a redirect.
- **Nightly jobs:** recount counters; refresh `activity_7d` and the leaderboards; purge deleted accounts; prune `identity.ephemeral` and finished outbox rows.
- **Monitoring:** slow-query log at 200 ms, `pg_stat_statements` top 20 weekly, disk and connection alerts.

## 14. SQL or NoSQL

PostgreSQL holds every record. Other stores only sit beside it, as copies that can be rebuilt from it, and each is added when its trigger is hit.

- **Why not a document database (MongoDB, Firestore) as the main store:**
  - **Rules span records.** "One accepted deal per listing" and "one entry per reader per book" are unique constraints in SQL. A document store can't enforce them across documents without extra machinery.
  - **One action writes many rows.** Logging a book writes the log, the entry, the counters, an activity row and an outbox row, all or nothing.
  - **Joins are the product.** Book pages join reviews, privacy rules, follows and catalog data.
  - **The catalog is already PostgreSQL**, so one engine means one backup and one skill set.
- **NoSQL patterns already used inside PostgreSQL:**
  - documents: `jsonb` for quiz questions, chapters, articles and preferences
  - key-value with expiry: the UNLOGGED `identity.ephemeral`
  - inverted index: GIN trigram search
  - append-only logs: activity, XP, consents, audit
  - queue: `ops.outbox`

| Need | Now | Specialised store | Move when |
|---|---|---|---|
| Sessions, OTP, rate limits | Signed cookie + `identity.ephemeral` | Redis | A second app server |
| Hot reads | Stored counters + Next.js cache | Redis cache | DB CPU > 60 % |
| Leaderboards | `play.leaderboard`, every 10 min | Redis sorted sets | Live ranks become a feature |
| Search | `pg_trgm` + phonetic keys | Meilisearch / Typesense / OpenSearch, fed from the outbox | p95 > 150 ms, or facets and typo ranking |
| Images, audio | Keys in tables | S3 + CloudFront | From launch |
| Flexible content | `jsonb` | None needed | — |
| Huge streams (activity, notifications) | Monthly partitions | Wide-column (Cassandra, DynamoDB) | Only at many millions of daily readers |
| Analytics | Nightly SQL on a replica | ClickHouse / BigQuery via change data capture | Heavy queries slow the primary |
| Recommendations | SQL over tags, ratings, follows | `pgvector` in the same database; no graph database needed | Embeddings needed |
| Events between services | `ops.outbox` + worker | SQS / Redis Streams / Kafka | Several consumers or services |

**Size of the draft (2026-12-11):** 81 tables, 591 fields, 96 foreign-key fields, 48 loose ids (catalog or type + id, no FK) and 75 indexes beyond primary and unique keys. That is in addition to the catalog's own 35 tables and views.

## 15. Decided (2026-12-11, D-025)

1. Private readers' ratings count in public averages, anonymously.
2. Age band and district are optional profile fields, covered by the privacy policy at sign-up. Partners see totals for their own works only, one breakdown at a time; groups under 10 are hidden.
3. Launch on managed PostgreSQL; §12 remains the scaling path.
4. Anti-spam and limits start now: [Trust and safety](09-trust-and-safety.md).
