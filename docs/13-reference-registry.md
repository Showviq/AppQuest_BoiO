# Reference registry (`ref.*`)

Status: v1 built locally 2026-12-21 (D-062, Proposed). Internal: never shipped in a snapshot, never read by the app.

## Why

Every check so far asks one source to vouch for another: a Wikidata label for a spelling, a second AI reading
for a title, the registry for an ISBN. The answers are used once and thrown away; what each source said is not
kept as a fact with its words. When two sources disagree there is no place that shows it, and when a third arrives
it cannot add to what the first two said.

The registry keeps **what sources say**, one fact per row, with the source and its own words, so that:

- a fact is **corroborated** when two origins state it, **confirmed** when two independent groups do;
- a fact two sources disagree on is **disputed** and can be checked by a person;
- the catalog can be compared with it at any time (`ref verify`), without a build;
- every new source (a publisher, a staff check, a book scan, the national library) adds to the same facts.

## Model

```
ref.source    one citable document: a Wikidata item, a Wikipedia revision, an award list, a reader run,
              a staff check. origin (who wrote it) and grp (which origins copy each other).
ref.entity    a person, work, award, publisher or series of the registry; its own id, never a catalog id
ref.external  outside ids: wikidata, ol, viaf, isni (unique) and catalog_person (this build's id, relinked)
ref.claim     entity + prop + value + source + locator + quote + tag; revoked by tag, never deleted
ref.prop      the properties and whether each has one true value (born_year) or many (alias, award)
ref.claim_status   view: single · corroborated · confirmed · disputed
```

Origins and groups (two origins in one group corroborate; two groups confirm):

| Group | Origins |
|---|---|
| wikimedia | wikidata, wikipedia_bn, wikipedia_en, wikisource |
| library | nanl, openlibrary |
| trade | rokomari |
| publisher | a partner publisher's own record |
| staff | a staff check against the book or a named document |
| ai | an AI reader's knowledge with no document (never confirms alone) |

## Rules

- **No fact without its source.** Text sources give a quote that is checked literally in the stored text when the
  claim is loaded; structured sources give a locator (the Wikidata property, the list row).
- **Readers extract, code checks.** An AI reader may only copy what the text says. A year must appear in its quote
  as a Gregorian year (a year followed by বঙ্গাব্দ or সন is refused); a name must appear in its quote.
- **Life years.** An Open Library author record's bare year ("1930") comes from library files and counts as `library`; its
  full dates may be copied from Wikipedia and are never claimed. A century-round Wikidata year (1900, 2000) is no claim:
  the stored item has lost its precision.
- **Nicknames are not names.** Wikidata aliases (কবিগুরু, বিশ্বকবি, initials) are `alias`, never `name_bn`.
- **Never overwrite.** A wrong claim is revoked by its tag; a wrong entity is retired or merged, never deleted.
- **Library and trade spellings need repetition.** A NANL or Rokomari spelling of a person counts only when it is on
  two or more of that person's own records in the source (`ref credit-names`); each record is its own source.
- **A named book is a credit only with its author.** A reader's named book becomes a registry work with an author
  claim only when the same title (exact key) is credited to the same person in the catalog (`ref authorship`);
  a title credited only to others is reported for review, never acted on.
- **The registry does not write the catalog.** `verify` writes a report; a fix goes through the usual paths
  (clean patches, decisions, curation) with the registry claim as its evidence.

## Books: our own database (D-096)

The long-term aim is a database of our own where every entry is clean, checked and rich. It grows here, beside the
catalog, one verified book at a time.

```
ref.book         a listed work that two or more independent groups hold: grade, groups, how many wanted facts it has
ref.book_fact    each fact, its status and who says it, in their own words
ref.book_check   one reader's verdict on one book (two AI readers who do not see each other, or staff)
ref.book_verified   view: graded confirmed, and every reader of its present facts found nothing wrong
```

- **Group = who wrote the record**, not the site it came through: a book from a publisher's shop is `publisher`, a record of
  ours from Wikidata is `wikimedia`, from Open Library or a digital library `library`. Our own lists and gap fills count for nothing.
- **Grade.** Confirmed: the title and every author are named by two groups; a collected volume without an author needs its
  title and one editor. A library's romanized title and a subtitle that only one side gives are the same title. Disputed: two groups name authors and share none
  (usually a translator standing as author, or one person under two spellings). Partial: the rest.
- **Fact status**: confirmed (two groups), single (one), disputed, unsourced (the catalog shows it, no source is recorded for it).
- **A check belongs to the facts it saw** (`seen`). When a title, author, translator or original title changes, the old check stops
  counting and the book is read again.
- **Rich** = `filled` of `wanted`: title in Bangla and Latin, author, publisher, year, ISBN, pages, genre, about, cover; a translation
  also needs its translator and original title.
- `ref books --apply` rebuilds everything but the checks (half a minute, after each build); `books-export`, `books-load`, `books-stats`.

## Commands

```
python -m boio_catalog ref init                     create the schema (020_ref.sql only, safe beside a build)
python -m boio_catalog ref seed --apply             award lists + Wikidata for award winners and catalog authors
python -m boio_catalog ref link                     relink catalog ids after a build, then `ref authorship --apply`
python -m boio_catalog ref extract-export --out DIR --n 400
python -m boio_catalog ref extract-load --out DIR --tag extract:bnwiki-1 --apply
python -m boio_catalog ref credit-names --apply     NANL (library) and Rokomari (trade) spellings of linked people
python -m boio_catalog ref authorship --apply       readers' named books ↔ catalog works by the same person
python -m boio_catalog ref life-dates --apply       library life dates (Open Library bare years) + English Wikipedia leads; lists mixed / split people
python -m boio_catalog ref verify                   → .data/catalog/ref/verify.json
python -m boio_catalog ref revoke --tag TAG
python -m boio_catalog ref stats
```

## Checks (`ref verify`)

| Key | What it finds |
|---|---|
| disputed | a single-valued fact (birth, death, first year) with two values; usually one source is wrong |
| shown_contradicted | a profile year that a non-Wikidata source contradicts |
| shown_living_but_died | a person shown living whom a source records as dead |
| work_contradicted | a work's first year or language that its Wikidata facts contradict |
| award_winner_not_in_catalog | an award winner with no catalog page |
| shown_name_unknown | a shown Bangla name that fits none of the person's confirmed or corroborated names |

`ref authorship` also writes a review list: `wrong_credit_candidate` (the one catalog work with that title is credited
to someone else), `same_person_candidate` (credited to an unlinked person with a compatible name: a split person),
`confirmed_variant` (the person's own book under another spelling).

## Next sources (in order of value)

1. **NANL subject and date fields**: the edition registry's year of first registration per work.
2. **Wikidata work facts** (first publication, original language) and **Bangla Wikisource** bibliographies
   (Tagore, Nazrul): work-level claims with dates.
3. **Staff and partner publishers**: a claimed publisher confirms its own books; staff checks with a photo of the
   title page are the strongest confirmation.
4. **Award winners with no Wikidata record** (335 in v1): fetch, then seed.
