# The work plan: every book read, best-known first

How import, verifying and covers go on, session after session, until nothing is left unread. **How** each job is done: `CATALOGING.md`. This file
says **what comes next**. The numbers are never written here: `python -m boio_catalog.progress` counts them from the registers.

## What "covered" means

| Level | What stands behind it | Cost a book (measured) |
|---|---|---|
| read once | one reader saw the entry and flagged nothing | about 190 tokens (trial of 400, 2026-12-28) |
| read at import | read before it was loaded, a random 40 passed | about 260 |
| checked | two blind readers, one source group | about 1,700 to 2,000 |
| **verified** | two blind readers and two independent source groups | the same, and a second source |

The goal is **100% read** and the most-read books **verified**. Not 100% verified: most unread books rest on one source, and no amount
of reading makes a second one. "Read once" is an internal mark: no page may show it as verified.

## The three streams and their registers

Before any work, ask the register. After it, write to the register. That is what keeps work from being done twice.

| Stream | "Was this done?" | Written by |
|---|---|---|
| **1. Import**: a source | `internal/catalog-state/sources.md`: taken when, next visit, refused | the session, the same day |
| a record | `raw.record` (source, source_id): loading again changes nothing | importers, `purok add` |
| an Open Library work | `ref.ol_work`: held, loaded, left out, unsure, with the reason | `ol_import record` |
| **2. Verifying**: a writer | `ref.author_round` | `verify_apply store` |
| a book | `ref.work_round`, `ref.book_check` | `verify_apply store`, `progress record` |
| in somebody's hands now | `ref.work_claim` (ends by itself after 7 days) | `progress deal`, `record`, `drop` |
| a correction | `catalog.decision`, `clean.patch`, with the run number | `curate apply` |
| **3. Covers**: a picture | `clean.cover_file`: ok, placeholder, broken, error, tries | `covers mirror`, `covers ol` |
| a site that refused | `.data/catalog/verify/refused.txt`, copied into each round's `web/` | `verify_get` |

## Order

Lanes from the top; inside a lane the most-read writers first, Bangla originals counted double (`progress` does the sorting).

| | Lane | Why here |
|---|---|---|
| 1 | Reports by readers and staff (`/catalog-curation`) | somebody saw it |
| 2 | **Wide reading** of what nobody has read | the only way to reach every book |
| 3 | **Second look** at what the wide reading flagged | a flag is one reader's word: nothing is changed on it alone |
| 4 | **Deep rounds** (`briefs/author-round.md`), for writers with the most faults and most readers: `progress next` | the only way to "verified", ten times the cost |
| 5 | New Bangla books: registry and publishers' shops, when `sources.md` says a visit is due | keeps the catalog alive |
| 6 | Foreign books by popular writers, 5 to 19 Open Library readers; then by known writers | after the Bangla books are read |
| - | Not: works with no reader at Open Library | mostly junk |

Covers run beside all of it and cost no reading:

1. `covers ol --minutes 60 --no-apply` until nothing is left.
2. The popular foreign books from Wikidata (`purok:intl-1`, about 7,000 without a cover): match them to the local Open Library index by title and
   writer, take its cover number. Same writer and title only; a random 40 looked at.
3. Publishers' own pictures, at the same visits.
4. A cover on the wrong book: a contact sheet of 100 random covers with their titles, every fifth round.
5. No open source has a picture of most registry-only and old library books. They keep the drawn cover until the publisher or a reader gives one.

## A session

1. **Look.** `internal/active-work.md`, then `python -m boio_catalog.progress`. Nothing in hand? No build running? Then start; one round at a time.
2. **Covers** in the background.
3. **Wide reading.** From `catalog/`, V = the main checkout's `.data/catalog/verify`:
   `progress deal $V/wide/wN --books 2500 --parts 4`; one agent a part with `briefs/wide-reader.md`, the cheaper model;
   `progress collect` (a part that noticed fewer than half its planted books is read again), then `progress record`. Do not deal and record at the same time: a round dealt meanwhile repeats the one being recorded.
4. **Second look** at the flags of the last rounds (`boio_catalog.second_look`: `deal`, a fresh reader with `briefs/second-look.md`, `decide`, read the lines,
   `record`); what is agreed goes into one curation run (`curate apply OUT/apply.jsonl --run N`). `parked.tsv` waits for a source.
   **Series and collections** after new writers or many new books: `boio_catalog.series_look` (`deal`, briefs `series-look.md`; `check`, `series-check.md`; `decide`).
5. **Build** once a day at most, when corrections or new books wait: `build`, the gate, `build --resume` when its list is right (`CATALOGING.md` 6), `after_build.sh`. Nothing is added to raw meanwhile.
6. **Close.** `progress --write internal/catalog-state` (main checkout), the journal, `internal/active-work.md`, commit. What refused goes into `sources.md`.

The registers are written after every part: a session that breaks off loses that part only.

## No dates, only an order

How far a session gets depends on the tokens there are, so nothing here has a date. A session takes the next piece from the top of the order and
stops where its budget ends; the next one goes on from the registers. Compared with each other, a book costs: wide reading 1, second look about 1.5
(an estimate until it has been done once), import 1.5, deep round 10.

**When tokens are short**, leave out from the bottom: foreign books first, then deep rounds, then the second look. The wide reading goes on last of all.
Every few rounds of wide reading are followed by a second look at their flags and one build, so that flags do not pile up.

## Keeping it honest

- **Planted books** in every part. **An audit every fifth round**: 40 random books read once are read by a deep reader; more than 4 with a fault the wide reading
  should have seen: change the brief before going on.
- **The same fault ten times is a rule**, not ten corrections: `internal/catalog-curation/backlog.md`, then RULES.md with a test.
- **A second source is the way to verified.** The cheapest are lists read by code: publishers' own catalogs, library lists, printed bibliographies.
- **A backup away from this computer** after each build. All dumps lie on one disk with the database.
- **The live site** gets a snapshot when the owner says so; the plan never pushes, merges or deploys by itself.

## Not built yet

- Matching `purok:intl-1` to Open Library covers.
- A sheet of covers with titles for that look.

## The trial, 2026-12-28

400 random unread books, 189 writers, 16 planted, two readers on the same cards.

| | Usual model | Cheaper model |
|---|---|---|
| Tokens | 79,000 | 82,000 |
| Planted books noticed | 14 of 16 | 13 of 16 |
| Books flagged | 75 | 69 |

51 books were flagged by both. Each saw about 20 the other did not, so a wide reading misses about a quarter of what can be seen. The two missed by both
were titles any writer could have used. The cheaper model is good enough for this lane, not shown to be for the deep rounds.
