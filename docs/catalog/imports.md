# Taking in books from abroad

For anybody who imports foreign books, ebooks or audiobooks in bulk. Which foreign books belong here: [taking in](taking-in.md). Any other source: [sources](sources.md).

Everything comes from the **local Open Library dump** (`.data/catalog/openlibrary/dump-DATE`), never its search or cover API, which ask not to be used for bulk work.
`ol_local index DUMP` makes the index, `ol_local authors DUMP SCORED` every work of the popular and known writers.
What was decided on a work stays in `ref.ol_work` with its reason: nothing is read twice. Look there, and in the [work plan](work-plan.md), before dealing anything.

## Which

**How known is the writer?** `author_score` counts Bangla editions, Bangla shops, Wikipedia languages, page views and Open Library readers.

| | When |
|---|---|
| popular | strong on two, or on one with something on two more |
| known | strong on one, or something on two |
| other | the rest |

**Which books?** 100 or more readers; or by a popular or known writer when something vouches for the record (`ol_import.vouched`): two real publishers with an ISBN, or one and a library's record. With five or more readers one of these is enough; for a popular writer, two editions with an ISBN.
How many editions there are is no test: a good book may have one. Without any reader only what lasted (`ol_import.lasted`: printed over ten years, by three houses, or before 1950).

**Out by rule:** textbooks, guides, omnibuses, volumes, institutions as writers, no English edition, the same title or ISBN as another record of the writer. **Held already:** by number, by title and writer, or under the writer's Bangla name.

**What Goodreads adds** (`ol_import.by_goodreads`, D-129): many good books have few readers at Open Library, history most of all. A book is also read when Goodreads counts

| Ratings | For |
|---|---|
| 10,000 | any writer |
| 2,000 | a writer we hold |
| 500 | a history book, by its subjects |

`python -m boio_catalog.goodreads DUMP GOODREADS_DIR OUT.json` ties the counts to Open Library works by title and writer; then `ol_import select DUMP OUT --goodreads OUT.json`. The count is the only thing taken from there.

**Writers somebody asks for:** `ol_local authors DUMP WRITERS.json --name ol-named.sqlite`, then `ol_import select DUMP OUT --writers WRITERS.json`: all they wrote, for a reader to sort. Namesakes come along.

## Steps

1. `ol_import select`, then `deal`. A reader (`catalog/briefs/ol-reader.md`, about 460 lines each) writes the exceptions. A book without evidence and with under 50 readers gets two readers. Unknown to the reader: left out as `unsure`.
2. **Tie each line to the writer we hold, before the load:** compare `author_ol` with the people in `scored.json`. Skipped, it splits a writer in two. A namesake told apart gets a tag, or the page they have. Then two checks over the whole file: a new writer whose very name we hold (a translator or narrator is often the writer too; a reader's "somebody else" is wrong one time in ten), and a writer with initials, held in Bangla letters only (সি. এল. আর. জেমস).
3. A second reader sees writers who do not (only) write in English, with all we hold of them: books held under a Bangla title, never in English, or with a wrong first language.
4. **A random 40** for a separate reader (`catalog/briefs/ol-sample.md`). Two or more wrong stop the load: mend the cause in the whole file, draw 40 others.
5. Load: a tag a wave, `purok add`, `ol_import record`, `clean run`, `core_import place --dry-run`, then without, `ol_import marks` and `desk apply` of its `marks.jsonl` (controversial books), `close_session.sh`.
6. **See where every line landed:** two pages for one writer, a co-writer's page, a strange spelling as the name. Mend with `desk apply`.

**Ebooks and audiobooks** of these books ([editions](editions.md)): `ol_formats scan`, `assemble`, `purok add --tag …`, `clean run`, `core_import place`. Each line names its book; a dry run that says `new` for one is a fault.

**Covers:** `covers ol --minutes N --no-apply` ([covers](covers.md)). Afterwards new books need a reading for topics ([types](types.md)).
