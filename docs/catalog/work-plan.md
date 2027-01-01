# The work plan

For a session that goes on with the catalog: **what comes next**, and where it is written down that something was done. How each job is done stands in the files it links to.
No numbers here: `python -m boio_catalog.progress all` counts them (skill `/catalog-state`).

## The words

One word a listed book; the latest reading decides. Internal marks: no page shows them.

| Level | What stands behind it |
|---|---|
| **verified** | [authors](authors.md) "When is a fact true?" |
| checked | two blind readers, one group |
| read | one reader saw it and flagged nothing |
| corrected | a fault was found and mended; not read again |
| wrong | a fault was found, nothing done yet |
| unsure | readers differ, or could not tell |
| unread | nobody has looked |

Where a book stands is another matter: **listed**, **unlisted**, **hidden** ([types](types.md)), **held back** (one shop only), **joined** (a double).
A **question** is what the tools would not decide, **parked** what a reader could not.

The goal: **everything read, nothing wrong left, the most-read books verified.** Not everything verified: most books rest on one source, and reading makes no second one.

## Ask the register first, write to it after

| Was this done? | Register | Written by |
|---|---|---|
| a source: taken, due, refused | `internal/catalog-state/sources.md` | the session, the same day |
| a record | `raw.record` | importers, `purok add` |
| an Open Library work | `ref.ol_work`, with the reason | `ol_import record` |
| a writer | `ref.author_round` | `verify_apply store` |
| a book | `ref.work_round`, `ref.book_check` | `verify_apply store`, `progress record` |
| a question and its answer | `desk.task`, `desk.pair` | `core_import`, `desk apply` |
| in somebody's hands now | `ref.work_claim`, ends after 7 days | `progress deal`, `record`, `drop` |
| a correction | `desk.change_set` | `desk apply`, `desk intake` |
| a cover | `clean.cover_file` | `covers mirror`, `covers ol` |
| a site that refused | `.data/catalog/verify/refused.txt` | `verify_get` |

## Order

From the top. In a lane: Bangla originals, foreign books with a Bangla translation, English originals, others; the most read first.

| | Lane | Start with | Why here |
|---|---|---|---|
| 1 | Reports and questions | `/catalog-curation`; `desk tasks` | somebody saw it; a waiting record is a missing book |
| 2 | Known faults | `progress list wrong`, `second_look` | we know the page is wrong |
| 3 | Unread books | `progress deal` | new books are read before they are old |
| 4 | Doubles | `core_import doubles --part 1/4` …, `pairs deal` | two pages split a book's readers |
| 5 | New Bangla books: registry, publishers | when `sources.md` says so ([sources](sources.md)) | keeps the catalog alive |
| 6 | Unsure books | `progress list unsure` | only when a new source may settle them |
| 7 | Authors in full | `progress next`, [authors](authors.md) | the only way to verified, at ten times the cost |
| 8 | Corrected books again | `progress list corrected`, 40 at random | was the correction right? |
| 9 | Foreign books | [imports](imports.md) | after the Bangla ones |
| 10 | Serious books nobody counted | `similars-20270101.jsonl` beside the Open Library dump: two signs or 20 readers first | accepted, the next of the foreign books |

**Do not deal:** Open Library works without a reader that did not last (`ol_import.lasted`): a sample kept few, hardly any of them known.
**Lanes 7, 9 and 10 start only when the owner names them:** each costs millions of tokens.

Abouts ([abouts](abouts.md)) and covers run beside it. Covers: `covers ol --minutes 60 --no-apply` until nothing is left; popular foreign books from Wikidata matched to Open Library by title **and** writer; publishers' pictures at each visit.
Each fifth round 100 random covers with their titles, for a cover on the wrong book. Most registry-only and old library books have no open picture: they keep the drawn one.

## A session

1. **Look:** `internal/active-work.md`, `progress`, `desk intake`. One round at a time. Dump the database. Covers in the background.
2. **Take the first lane with something in it.** V is the main checkout's `.data/catalog/verify`.
   - *Questions, pages that may be one book:* `pairs deal $V/pairs/pN --parts 3`, two agents a part with `one-book.md`, `pairs decide`, read, `desk apply`.
     Others: a correction line with its `"task"` number, or `{"action": "no", "task": 12, "reason": …}`. A waiting record: `{"task": 12, "into": book or null}` through `core_import place --answers FILE`.
   - *Known faults:* `second_look deal $V/second/fN --faults 300 --parts 3`, a fresh reader a part with `second-look.md`, `decide`, read the lines, `record`.
   - *Unread:* `progress deal $V/wide/wN --books 2500 --parts 4`, one agent a part with `wide-reader.md`, the cheaper model; `progress collect`, `progress record`; then a second look at what was flagged. Do not deal and record at the same time.
   - *Series,* after new writers: `series_look` ([series](series.md)).
3. **Correct at once:** `desk apply FILE --who <round> --dry-run`, read it, then without. What is parked waits for a source.
4. `bash close_session.sh` once, when something was corrected or came in.
5. **Close:** `progress all --write internal/catalog-state` in the main checkout, the journal, `internal/active-work.md`, commit. A backup away from this PC.

The briefs are in `catalog/briefs/`. Registers are written after every part, so a session that breaks off loses only that part. There are no dates: a session takes the next piece and stops where its budget ends.
Cost a book, compared: wide reading 1, second look and import 1.5, deep round 10. When tokens are short, leave out from the bottom; questions and known faults go last of all.

## Keeping it honest

- **A round is over when it is recorded.** Second looks that were never recorded left books standing as wrong that were not.
- **Planted books in every part.** A part that noticed fewer than half is read again. One wide reading misses about a quarter of what can be seen.
- **An audit each fifth round:** 40 random read books go to a deep reader. More than 4 with a fault the wide reading should have seen: change the brief first.
- **The same fault ten times is a rule:** into `internal/catalog-curation/backlog.md`, then into the document of its subject, with a test.
- **A second source is the way to verified.** The cheapest are lists read by code: publishers' catalogs, library lists, printed bibliographies.
- The live site gets a release only when the owner says so.
