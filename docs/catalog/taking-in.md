# What comes into the catalog

For anybody who adds books, a source, or decides whether something is a book. How records are placed: [overview](overview.md).
Types and where they show: [types](types.md). Foreign books in bulk: [imports](imports.md).

## What is a catalog entry

One **original work**: a novel, a collection put out as one book, a textbook. Its editions, translations and reprints are editions of it.

| Record | Rule |
|---|---|
| **A shop's bundle** of separate books | no page. With an ISBN it is kept in `catalog.bundle`, so that a scan can name the books inside |
| **A box of separate books** from a publisher | a page, but `unlisted` ("Box sets") |
| **Not a book**: stationery, toys, games, a CD sold alone, a sticker sheet | no page. A book that comes with a CD or stickers is a book |
| **A magazine issue**, also with an ISBN | type `periodical`, never listed by itself ("Magazines") |
| **A school book**, coaching or admission guide, register, calendar, colouring book | left out ("What we list") |
| **Known from one shop alone** | held back ("Backed") |
| **Neither Bangla nor English**, in Latin letters (Sanskrit in library spelling, Manipuri, Arabic, Hindi …) | out, when the language is named with high confidence. A Bangla or English edition of the same text stays |
| everything else | a book |

- An issue is known by its title: a volume and an issue number, a festival issue (ঈদ, শারদীয়, বৈশাখী সংখ্যা), or বিশেষ সংখ্যা with a year. An exam guide's বিশেষ সংখ্যা is no issue.
- Bare প্যাকেজ, package and কালেকশন are no bundle words (আমলী প্যাকেজ is a book).

### Box sets

A publisher's box of separate books (Jane Austen Boxset 1, Set of 5 Books, বক্স সেট) is `unlisted`: out of Discover and every list, found by its exact title or ISBN. Its books have pages
of their own. The title decides (`text.is_box_set`); one it misses: `{"action": "unlist", "id": …, "reason": "a box of separate books"}`.

A shop's bundle has no page. A record with an ISBN is one only by the shop's own marks: the publisher রকমারি কালেকশন, or a price list in the record.
Without an ISBN, কম্বো, বান্ডেল, "৪টি বই", বইয়ের সেট and the like are enough.
One long work in volumes is no box: [series](series.md) "One book in volumes". The books inside a bundle are named only when the title reads as a volume
range or as exactly one book, with a shared author and one candidate for each part. Never from a title alone.

## What we take in

Bangla first:

1. Bangla originals.
2. Foreign books with a Bangla translation. The original title and language are wanted facts.
3. English originals without a Bangla edition, when known.
4. Books of other languages with an English translation, when known.

**Known** (3 and 4): 100 or more readers at Open Library, or a book by a popular or known writer that the records vouch for, or one with many ratings at Goodreads. How that is measured: [imports](imports.md).

**Signs that put a book before a reader**, for books nobody counted: the writer has a Bangla Wikipedia page; the book has a Wikipedia article of its own;
it is about South Asia or Islam and has 15 readers or three publishers. A sign brings nothing in by itself. Writers of serious books fall below reader counts, which lean to fiction.

An English book by a writer of ours is always wanted. Never in: omnibuses, later selections, study guides, adaptations under the famous name, single stories, course books.

**No Bangla edition found** is worked out (`catalog/sql/002_serving.sql`, `nb`): a listed book whose original language is known and not Bangla, with no Bangla
title or edition. It stays unmarked while a main author has a Bangla translation whose original is unknown: that may be this book.

## What we list

A person picks a book's type; where it shows and what readers can do follow from it. Do people choose to read it, must they study it, or do they look
something up in it? The topic decides nothing: learning to code is a book, a database course is study. Examples of every type: `catalog/briefs/type-reader.md`.

| Type | What |
|---|---|
| Book | whatever people choose to read: fiction, history, religion, popular science, health, business, law for general readers, language learning |
| Scripture | the sacred text or a plain translation, any faith |
| Study | university textbooks, professional manuals, law with commentary, job tests, IELTS |
| Reference | dictionaries, encyclopedias, atlases |
| Report, magazine issue | reports, surveys, bare law texts; single issues |
| Left out | school books and their guides, admission guides, coaching course books, registers, calendars, colouring books |

- When two fit, take the more open one: book before study. Not for scripture: the full text with short notes is that text.
- **Left out** = no page, with the reason (`school`, `coaching`, `form`). The importer knows it, and a new record of it shows nowhere. Refused for a book readers have.
- Lines: `{"action": "type", "id": …, "type": "study"}`, `{"action": "leave_out", "id": …, "why": "school"}`. `unlist` and `hide` need a `reason`, and so do the types `controversial` and `offensive`; the others say why by themselves.
- **Not in Discover** (`"quiet": true`), book by book: a promised cure, an explicit romance or novel, a dispute. It is still found by search and on its author's page.
  An explicit romance is one whose writer or series is
  known for open sex scenes, "dark romance" included. A milder romance, a literary novel, sex education, health, history and art stay in Discover.
- **Controversial** (type `controversial`, with the reason: on its author's page only, read in private): a book mainly about gay or lesbian life, erotica, a book of sex technique, satanism, a manual of spells. Erotica is a book whose main point is sex; judge by the writer too, the title may not say it. Search does not answer with it, even for its exact title. Read each one:
  "gay" and "queer" have older meanings, and a word alone decides nothing ("sex" finds Darwin, "virgin" a hundred mild romances). A novel with such a love story is only kept out of Discover. Hijra life, and religious, medical, legal or historical books on any of these subjects, stay as they are.
- **Offensive** (type `offensive`, with the reason: hidden): a sex guide for gay readers; a book known as blasphemy, or whose main purpose is to attack or mock a faith, its prophet or its scripture, Islam above all. Nobody sees it; the record stays, so
  an import does not bring it back. A new one is not imported. Judge the book, not the writer: their other books stay. Doubt about faith, atheism as philosophy, and studies or criticism of politics in a
  faith's name are no blasphemy: a disputed one is kept out of Discover, and the owner decides.
- **The theme decides, not a word.** Words in the title and categories, and writers known for such books, only find candidates; a reader judges what the book is about. So a book without any such word gets the mark (Delta of Venus), and one
  with the word may not. New imports: every line is read, with the code `C`. Still missed: a book already here whose theme neither its title, its categories nor its writer shows. Mark it when it is seen, or when a reader reports it.

## Backed

A book gets a page when a second source vouches for it. A book known from one shop alone is held back with its reason, and gets its page when something does.
The one definition is `serving.work_backed`. Any one of these:

- an edition in the ISBN registry or Open Library, or two or more editions;
- a Wikidata item for the book or a main author;
- an edition from a claimed publisher;
- it is a volume and two others of its series are backed, or a complete set of volumes;
- a known translator or publisher (below), or one of our own `purok` lines with its evidence.
- by hand (`give_page`): a book on Islam that ten or more buyers rated at the shop, read line by line (D-134).

### Backed by a known translator or publisher

One shop is enough when the edition credits a translator with a Wikidata item, or comes from a Bangladeshi or Indian trade house or institution with 200 or more listed books
that the reasons above vouch for. The books it brings in do not count towards the 200. Self-publishing services and houses of mostly textbooks are left out by name. And the record must read right:

- an author or editor is named, at most four authors, nobody in two roles;
- a book in a translation category names its translator;
- it is no academic work, report, reference work, issue or course book.

A known editor does not vouch: that brings magazine issues and exam guides. The language makes no difference.

- **Held back is not lost.** The record, its id and its address stay; `give_page` with what vouches for it brings it back with its people and publisher.
- A librarian's "show it" wins, and so does a claimed person or publisher.
- Discover reads `book_search.backed` as well.

### A writer we cannot match

Try Bangla variants, Latin spellings, sound, pen names, short forms and titles (শ্রী, ডক্টর, স্বামী) first. Still unknown: with three or more
different books, or a known identity (Wikidata, a library), the writer comes in with those books under one spelling. With one or two books they wait for a second source.

## How a record enters

Lists of our own, and the checks before and after loading: [sources](sources.md) "A file of our own lines". A new source: [sources](sources.md) "Before a new source".

## Magazines

A magazine has one page (a series of kind `magazine`) with its issues inside. People name the page and its issues with `series_new` and `series_add` ([series](series.md)).

- **Which:** popular magazines only; no exam digests, trade papers or catalogues. Sources of those we have: `catalog/boio_catalog/magazines.json`, for people; no code reads it.
- **Six issues or more** from shops and libraries. An issue from `purok`, or `popular` in the list, lifts the minimum.
- **An issue** is a periodical whose title starts with the magazine's name, followed by a date, a number or punctuation (দেশ বিদেশ is no issue of দেশ). Its place: date (Bangla months too), then volume and number, then year. A second listing of one issue is left out.
- The page shows only what a source states: publisher, frequency, first and last year.

## purok: our own records for missing entries

`purok` (পূরক, "that which completes") is a source of our own for a volume, issue or book nobody else has (`catalog/boio_catalog/purok.py`).

- **Evidence on every record** (`basis`): `list` (a stored list names it), `gap` (its number is missing between volumes we hold), `source` (read from a page, with its URL). Never a guessed name, year, page count or cover.
- **A gap entry** takes its siblings' wording, the people credited on all of them, and the publisher both neighbours share. None is made when a story series has books with names of their own, when more than 10 numbers or more than we hold are missing, when a story series lacks its first book, for a textbook house, or after the last volume we hold.
- **Lowest priority:** a real record of the same book joins it, its fields win, and the page keeps its id, address and readers.
- A line with a Wikidata `QID` is tied to that item without matching.
- It backs its own book, but is no second source for a shop's edition and never makes a publisher known.
- A wrong line is retired with a reason (`purok retire`), never deleted; a retired id does not come back.
