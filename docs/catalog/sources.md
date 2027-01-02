# Sources and how they come in

For anybody who loads, crawls or judges a source. What belongs in the catalog: [taking in](taking-in.md). Foreign books in bulk: [imports](imports.md).
When each source was last taken, when it is due, and which sites refused: `internal/catalog-state/sources.md`.

## The sources

| Source | Good for | Its faults |
|---|---|---|
| **National ISBN registry** (NANL) | ISBNs, titles, people, publishers, list price | the publisher types everything: wrong years (1027, 9999), reused ISBNs (984-…), two books on one number. No binding. Starts in 2020 |
| **Open Library** | grouping of editions, people's identities, open covers, readers' counts | a title may be any translation's; the first year is wrong in about 1 of 12; library romanisation |
| **Rokomari data set** (one load) | pages, edition, language, category, covers | editors and annotators as translators, sales words in titles, an agent as publisher, namesakes merged. Research use only until the legal check ([decisions](../decisions.md) S3). Its ratings and texts are never shown |
| **RokomariBG** (Rokomari's pages of 2025, same numbers) | the address of a book's page, longer texts (flap, preface, contents) as material for [abouts](abouts.md) | a text may be another book's or one volume's: of 307 read, 10 were. An ISBN match may be another title |
| **Goodreads, the 2017 set** | how many people rated a foreign book: what to look at ([imports](imports.md)) | nothing after 2017; texts in Bangla letters are spoilt. For research, not for sale or passing on |
| **Publishers' sites** | their own books, covers, years | co-authors left out; titles in English letters; an "editor" who is the poet |
| **Wikidata, Wikipedia, Wikisource** | identities, originals, awards, series lists, pieces | a label may be another language's title; readers' book lists hold school books and unpublished works |
| **Digital Library of India, archive.org scans** | title pages of old books | placeholder years (1960, 2000), clerks' spellings |
| `purok`: our own lines | books and issues no source has | only as good as the evidence on the line ([taking in](taking-in.md) "purok") |

- **First source wins a field:** NANL, then Open Library, then Rokomari. For year and price the registry comes last: its dates are registration dates. People's corrections beat all.
- When a library's "author" and a shop's "editor" are the same person, a reader decides from the book, never a rule.
- **A book vouched for by the registry** counts a little more in search, never above an exact title.

## Before a new source

Answer in writing in `internal/catalog-state/sources.md`:

1. **Who wrote it?** A library, a shop, a publisher, readers? That is its group ([authors](authors.md)), not the site it came through.
2. **May we use it?** Facts yes; texts and covers only as the [decisions](../decisions.md) S2 and S3 allow. Libraries of copied books are no source.
3. **What is it bad at?** Read 40 records at random and write its fault into the table above.
4. **How do we ask politely?** One request a second unless a rule says slower. **The first 429 or 403 ends it for the whole company, under every address.** A site whose robots.txt refuses AI readers by name is left alone, whatever we call ourselves. Answers are kept on disk, so nothing is asked twice.

Our client name is the public repository, never a person's name or address. Wikimedia refuses nameless programs: `WIKIMEDIA_CONTACT` overrides the default.

## A file of our own lines

Lists made by readers or from a printed bibliography come in through `purok add FILE --tag purok:<name>`.

1. **Do we hold it?** By title and author together, in both scripts, by sound, for translations by meaning, and under the author's other pages. A match enriches the book; it is never added again.
2. **Whose is it?** Name, period and subject; then Bangla variants, Latin spellings, pen names, short forms, titles (শ্রী, ড., স্বামী). Not found: with three or more works, or a known identity, writer and works come in together under one spelling. With one or two, wait for a second source.
3. **What is missing stays empty.** No guessed year, pages, translator or cover. A title in English letters is not turned into Bangla by ear: read the cover, and compare what you read with the page beside it. Letters that cannot be read leave the book out. A scan dates its own printing, which is no first year (a later সংস্করণ, or after the writer's death): it goes in the note.
4. **Each line says who it was checked against:**

   | Field | What |
   |---|---|
   | `person_id`, `person_basis` | the person we hold, with the proof |
   | `person_role` | `translators` or `editors`, when they are not the author |
   | `person_tag` {name, tag} | the name belongs to somebody else here; one tag a real person |
   | `joins` | `rokomari:<id>` when it only confirms a book one shop has, which brings it back |
   | `claimed_isbns` | a number shared by several volumes, instead of `isbns` |

5. **Volumes:** every line states its own volume or district. Compare it with the page's address: shops print one ISBN on several volumes and copy a neighbour's name.
6. **A random 40** read by somebody else; two or more wrong: mend the whole file, draw 40 others. Lists written by many hands (Wikipedia book lists) are read line by line: a sample misses rare faults.
7. Load under its own tag, place, then count where the lines landed against `person_id`, and look for doubles by the same writer with folded spelling.
8. Doubles between two sources: two readers without each other's answers. The second also gets pairs the first called different, unmarked: else a yes is expected. Join what both call the same, when volume numbers agree. The writers are joined with the book only when the name is rare.

## Commands

From `catalog/`, `.venv/Scripts/python -m boio_catalog …`. Each can be stopped and started again.

| Source | Command | How often |
|---|---|---|
| NANL | `nanl-crawl`: lists again, details only for new ISBNs | weekly |
| Open Library | `ol-fetch` (a large stream), `ol-load` | monthly |
| Wikipedia, Wikidata | `wiki-fetch --top 3000`, then `wikidata-fetch`; `wd-authors` | monthly |
| Series lists | `wiki-lists` | when a list changed |
| Publishers' author and book pages | `publishers-site fetch`, `match`; shops: `python -m boio_catalog.sources.site_books` ([editions](editions.md)) | each half year, and after the fair |
| Rokomari | `rokomari-load` from `.data/catalog/rokomari/`; the files: `https://huggingface.co/api/datasets/sayurio/rokomari-bd-product-data/parquet/default/train/{0..4}.parquet` | once |
| **After any of them** | `clean run`, `core_import place --dry-run`, then without, `bash close_session.sh` | each time |

After placing: counts before and after, 30 random placements read, open questions answered, study books read by title, magazines and bundles taken out.

**Matching to Wikidata** is strict: the label equals the title, it is a written work, and its author is the book's. Two equally good items: a question. An edition item is followed to its work. What was tried is remembered and skipped.

Each work keeps every source's description (`catalog.description`); only Wikipedia's may show ([abouts](abouts.md)).
Outreach: `publishers-export` lists the Bangladeshi publishers behind the most popular books.
