# The work plan: from a new record to a checked book

How import, checking and covers go on, session after session. **How** each job is done: `CATALOGING.md`. This file says **what comes next**.
Numbers are never written here: `python -m boio_catalog.progress` counts them (`all`: with priority kinds, sources and covers; skill `/catalog-state`).

## The path of a book

| Step | Command | Ends in |
|---|---|---|
| 1. A source is taken | the importers, `purok add` | `raw`, `clean` |
| 2. The record finds its place | `core_import place` | a book, a new book, or a **question** |
| 3. It is read | `progress deal` / `collect` / `record` | read, or a flag |
| 4. A flag is looked at again | `second_look` | a correction, or parked |
| 5. A correction | `desk apply` (undo: `desk undo`) | shown at once |
| 6. Its author is checked in full | `briefs/author-round.md` | checked, verified |

Every step can be repeated or stopped without harm, and nothing done by hand is lost when new records come: there is no build any more.

## The words

One word a listed book; the latest reading decides.

| Level | What stands behind it | Cost a book (measured) |
|---|---|---|
| **verified** | two blind readers and two independent source groups | 1,700 to 2,000 tokens and a second source |
| checked | two blind readers, one source group | the same |
| read | one reader saw it and flagged nothing | about 190; before an import about 260 |
| corrected | a fault was found, the book was changed since; not read again | |
| wrong | a fault was found, nothing done yet | second look, about 300 |
| unsure | readers disagree or could not tell | needs a source |
| unread | nobody has looked | |

Where a book stands is another matter: **listed** (everywhere), **unlisted** (page and exact search only), **hidden**, **held back** (one shop only, no page
until a second source names it), **joined** (a double). A **question** is something the tools would not decide; **parked** is what a reader could not.

A **volume** is a book of its own with its own page (Dune 1 to 6). A **segment** is a cut of one work that a publisher printed in volumes (প্রথম আলো ১, ২);
the edition that holds it is a **segment edition**, shown on the work's one page (D-122). Internal words: readers of the app still see "Volume" / "খণ্ড".

The goal is **everything read, nothing wrong left, the most-read books verified**. Not 100% verified: most books rest on one source, and no amount of reading
makes a second one. "Read" is an internal mark: no page may show it as verified.

## The three streams and their registers

Before any work, ask the register. After it, write to the register. That is what keeps work from being done twice.

| Stream | "Was this done?" | Written by |
|---|---|---|
| **1. Import**: a source | `internal/catalog-state/sources.md`: taken when, next visit, refused | the session, the same day |
| a record | `raw.record` (source, source_id): loading again changes nothing | importers, `purok add` |
| an Open Library work | `ref.ol_work`: held, loaded, left out, unsure, with the reason | `ol_import record` |
| **2. Verifying**: a writer | `ref.author_round` | `verify_apply store` |
| a book | `ref.work_round`, `ref.book_check` | `verify_apply store`, `progress record` |
| a question, and its answer | `desk.task`, `desk.pair`; `desk tasks` lists the open ones | `core_import place`, `core_import doubles`, `desk apply` |
| in somebody's hands now | `ref.work_claim` (ends by itself after 7 days) | `progress deal`, `record`, `drop` |
| a correction | `desk.change_set`, `desk.change` | `desk apply`; from the app `desk intake` |
| **3. Covers**: a picture | `clean.cover_file`: ok, placeholder, broken, error, tries | `covers mirror`, `covers ol` |
| a site that refused | `.data/catalog/verify/refused.txt`, copied into each round's `web/` | `verify_get` |

## Order

Lanes from the top. Inside a lane: Bangla originals, then foreign books with a Bangla translation, English originals, other languages read in English
(D-095); the most-read first.

| | Lane | Start with | Why here |
|---|---|---|---|
| 1 | Reports by readers and staff, questions | `/catalog-curation`; `desk tasks` | somebody saw it; a waiting record is a missing book |
| 2 | **Known faults** nobody has mended | `progress list wrong`; `second_look` for one reader's flags | we know the page is wrong |
| 3 | Unread books | `progress deal` | new books are read before they are old |
| 4 | Doubles | `core_import doubles --part 1/4` …, then `pairs deal` | two pages split a book's readers and reviews |
| 5 | New Bangla books: registry and publishers' shops | when `sources.md` says a visit is due | keeps the catalog alive |
| 6 | Unsure books, when a new source may settle them | `progress list unsure` | without a source it is guessing again |
| 7 | **Authors in full**, most faults and most readers first | `progress next` | the only way to "verified", ten times the cost |
| 8 | Corrected books, read again | `progress list corrected`, 40 at random | was the correction right? |
| 9 | More foreign books by popular, then known writers | `ol_import` | after the Bangla books |
| 10 | Serious books nobody counted (D-126, accepted 2027-01-01: next to deal) | `similars-20270101.jsonl` beside the dump | 12,817 lines; two signs or 20+ readers first |
| - | Not: the works with no reader at Open Library that did not last (`ol_import.lasted`), about 28,000 | | one in six is a book for us; the ones that lasted are read |

Covers run beside all of it and cost no reading:

1. `covers ol --minutes 60 --no-apply` until nothing is left. In a worktree set `COVER_DIR` to the main checkout's `.data/covers`: 27,714 files once lay in a
   worktree only.
2. The popular foreign books from Wikidata (`purok:intl-1`, about 7,000 without a cover): match them to the local Open Library index by title and
   writer, take its cover number. Same writer and title only; a random 40 looked at.
3. Publishers' own pictures, at the same visits.
4. A cover on the wrong book: a contact sheet of 100 random covers with their titles, every fifth round.
5. No open source has a picture of most registry-only and old library books. They keep the drawn cover until the publisher or a reader gives one.

## A session

1. **Look.** `internal/active-work.md`, then `python -m boio_catalog.progress`. Nothing in hand? `desk intake`. One round at a time.
2. **Covers** in the background.
3. **Take the first lane that has something in it.** V = the main checkout's `.data/catalog/verify`.
   - *Questions*: pages that may be one book: `pairs deal $V/pairs/pN --parts 3`, two agents a part (`aN`, `bN`) with `briefs/one-book.md`, `pairs decide`, read the
     list, `desk apply`. Any other question is answered by a correction line that carries its number: `{"action": "same_person", "a": …, "b": …, "task": 12,
     "reason": …}`, or `{"action": "no", "task": 12, "reason": …}`. Records that wait for a place:
     lines `{"task": 12, "into": book or null}` through `core_import place --answers FILE`.
   - *Known faults*: `second_look deal $V/second/fN --faults 300 --parts 3`, a fresh reader a part with `briefs/second-look.md`, then as below.
   - *Unread books*: `progress deal $V/wide/wN --books 2500 --parts 4`, one agent a part with `briefs/wide-reader.md`, the cheaper model;
     `progress collect` (a part that noticed fewer than half its planted books is read again), `progress record`. Then `second_look deal`, a fresh reader with
     `briefs/second-look.md`, `decide`, read the lines, `record`. Do not deal and record at the same time.
   - *Series* after new writers or many new books: `series_look` (`deal OUT --after` the earlier rounds, `series-look.md`; `check`, `series-check.md`; `decide`).
4. **Correct** at once: `desk apply FILE --who <round> --dry-run`, read it, then without. `parked.tsv` waits for a source. An undo names its change set.
5. **`close_session.sh`** once, when corrections or new books came in.
6. **Close.** `progress all --write internal/catalog-state` (main checkout), the journal, `internal/active-work.md`, commit. What refused goes into `sources.md`.

The registers are written after every part: a session that breaks off loses that part only.

## No dates, only an order

How far a session gets depends on the tokens there are, so nothing here has a date. A session takes the next piece from the top of the order and
stops where its budget ends; the next one goes on from the registers. Compared with each other, a book costs: wide reading 1, second look about 1.5
(an estimate until it has been done once), import 1.5, deep round 10.

**When tokens are short**, leave out from the bottom. Questions and known faults go on last of all: they are few, and somebody meets them.

## Keeping it honest

- **A round is over when it is recorded.** Four second looks were carried out and never written down: 2,400 books stood as "wrong" that were not. "In hand" in
  the overview now shows a second look until `record`.
- **Planted books** in every part. **An audit every fifth round**: 40 random books marked read are read by a deep reader; more than 4 with a fault the wide reading
  should have seen: change the brief before going on.
- **The same fault ten times is a rule**, not ten corrections: `internal/catalog-curation/backlog.md`, then RULES.md with a test.
- **A second source is the way to verified.** The cheapest are lists read by code: publishers' own catalogs, library lists, printed bibliographies.
- **A backup away from this computer** after each round. All dumps lie on one disk with the database.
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
