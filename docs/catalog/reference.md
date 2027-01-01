# The reference registry (`ref`)

For anybody who checks facts against each other or works on "verified". It is internal: never in a release, never read by the app. Code: `catalog/boio_catalog/ref.py`, `ref_books.py`.

It keeps **what sources say**, one fact a row, with the source and its own words. So a fact can be confirmed by a second group, a disagreement is seen, and the catalog can be compared with it at any time.
Groups and what each status means: [authors](authors.md) "When is a fact true?".

| Table | Holds |
|---|---|
| `ref.source` | one document: a Wikidata item, a Wikipedia revision, an award list, a staff check; with origin and group |
| `ref.entity`, `ref.external` | a person, work, award, publisher or series of its own, and its outside ids. `catalog_person` is made again by `ref link` |
| `ref.claim`, `ref.claim_status` | entity, property, value, source, place in it, quote, tag; and the status worked out. Revoked by tag, never deleted |
| `ref.ol_work`, `ref.author_round`, `ref.work_round`, `ref.work_claim` | registers of what was read ([work plan](work-plan.md)) |

Two origins in one group *corroborate*; two groups *confirm*.

## Rules

- **No fact without its source.** Text needs a quote that is checked word for word; structured data needs the property or row.
- **Readers extract, code checks.** A year or a name must stand in its quote; a year followed by বঙ্গাব্দ or সন is refused.
- **Life years:** an Open Library record's bare year counts as library; its full dates may come from Wikipedia and are never claimed. A Wikidata year of a whole century (1900) has lost its precision and is no claim.
- **Nicknames** (কবিগুরু, initials) are `alias`, never a name.
- **A spelling** from NANL or Rokomari counts when it stands on two or more of the person's own records.
- **A named book is a credit only with its author:** the same title with the same person here. A title credited only to others is reported, never acted on.
- **The registry does not change the catalog.** A fix goes through `desk apply`, with the claim as its evidence.

## Books

| | |
|---|---|
| `ref.book`, `ref.book_fact` | every listed book two groups hold; each fact with its status and who says it |
| `ref.book_check` | one reader's verdict on one book, and the facts it saw |
| `ref.book_verified` | the confirmed books that two readers or staff passed: [authors](authors.md) "When is a fact true?" |

- **Confirmed:** two groups name the title and every author (a volume without one: its editor). **Disputed:** two groups share no author; usually the translator stands as author, or one person has two spellings. **Partial:** the rest.
- A record from a publisher's shop is `publisher`, one of ours from Wikidata is `wikimedia`. Our own lists and gap fills count for nothing.
- **A check belongs to the facts it saw.** When a title, author, translator or original changes, it stops counting and the book is read again.
- **Rich** is `filled` of `wanted`: both titles, author, publisher, year, ISBN, pages, genre, About, cover; a translation also its translator and original.

## Commands

`python -m boio_catalog.ref …`; most only look until `--apply`.

| Command | What |
|---|---|
| `init`, `seed`, `fetch-winners` | the schema; award lists and Wikidata; winners we lack |
| `link`, `authorship`, `books` | tie to the catalog again (`session books` runs what is needed) |
| `extract-export`, `extract-load` | texts for a reader, and what they found |
| `credit-names`, `life-dates` | spellings and life years |
| `verify`, `review` | compare with the catalog (`.data/catalog/ref/verify.json`) |
| `books-export`, `books-load`, `books-stats` | checks of single books |
| `revoke --tag`, `stats` | take a run back; counts |

`verify` finds: two values for one fact; a shown year a second source contradicts; somebody shown as living whom a source calls dead; a first year or language that disagrees; an award winner without a page; a shown name that fits none of the confirmed ones.

**Next, by worth:** the registry's first registration a work, Wikidata's first publication and Wikisource bibliographies, publishers who confirm their own books with a photo of the title page.
