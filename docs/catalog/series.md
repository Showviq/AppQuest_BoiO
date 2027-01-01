# Series, sets and volumes

For anybody who touches volumes, series, collections or what a book contains. Lines go through `desk apply` ([overview](overview.md)).
The code that reads titles: `catalog/boio_catalog/volumes.py`, `sets.py` and the patterns in `series_titles.py`. The importer makes no series: people name them.

## Collections, volumes and series

Four things look alike in a title. Readers decide which, never the title:

| It is | When | In the catalog |
|---|---|---|
| **One book in volumes** | one work, cut because it is long: প্রথম আলো ১, ২; শ্রীকান্ত; a tafsir | one page, volumes inside (`one_book`) |
| **A series** | each number is complete in itself, also with the same hero: Dune, হিমু | a page each, a series with numbers |
| **A set of volumes** | each number is a selection of separate pieces: collected works, omnibuses, স্বরবিতান | a page each, a series of kind `set` |
| **Volumes sold together** | a shop's box of any of these | no page ("Sets of volumes") |

**Kind of a book** (`work.kind`): `collection` (সমগ্র, রচনাবলী, অমনিবাস, সংকলন, several numbers in one binding), `part` (one volume or part), else `single`. A collection word wins over a volume number. A person's `kind` wins over both.

**No number of the book:** a year, a class or paper (শ্রেণি, পত্র), a year of study, a magazine's issue, a count of volumes ("৮ খণ্ড একত্রে", "(২ ভলিউম)"). বিভাগ is not ভাগ. ভলিউম ২/১ is not ভলিউম ২১.

**Kind of a series:** `story` (books in reading order), `set` (volumes of collected works), `parts` (one long work), `list` (a publisher's or theme's series by many writers), `magazine` ([taking in](taking-in.md)).

- A series needs the same main author, or for books without one the same publisher or editor. A publisher never joins two authors: two writers' উপন্যাস সমগ্র at one house are two series. A world with several writers (James Bond) is one when a person says so.
- A book has one series. A missing number is never made up.
- "<series> সমগ্র" and "<series> অমনিবাস" belong to the series, after its numbered books, not to one of their own.
- A plain title by the same author has the place of its numbered edition (জয় বাবা ফেলুনাথ = ফেলুদা সিরিজ ১২).
- From a printed or Wikipedia list a book is placed only on its title **and** the author the list names: রকিব হাসান's own দুর্গ রহস্য is not শামসুদ্দীন নওয়াব's.
- A misspelled author keeps a book out of its series. That is meant: mend the author.
- A series member without any author may take the one author all others share, when its title names the series; it is marked as inferred.

Lines: `series_new` (with the real numbers in `pos`), `series_add`, `series_drop`, `series_name`, `series_kind`, `same_series`.

### Publishers' own sets

When two publishers number the same volume, each has a set of its own: volume 5 of ঐতিহ্য's রবীন্দ্র-রচনাবলি is another book than volume 5 of বিশ্বভারতী's. One number held by both is enough,
also for the collections of a story series (কাকাবাবু সমগ্র). `sets.fill_sets` works it out; a stated set (`core.series_book.set_publisher`) goes first. `set_tag` names a second arrangement by one house (কালানুক্রমিক, সুলভ).

### One book in volumes

- `volumes deal` finds pages of one writer whose titles differ only by a volume. Two blind readers answer (`catalog/briefs/one-book-volumes.md`). `volumes decide` writes `one_book` lines where both name the same pages and volumes, and `own_volumes` for the rest, so they are not asked again. Cannot tell: `own_volumes` with `unsure`.
- Not asked: a volume whose others we do not hold, and collected works.
- An edition's volume is its fixed value `volume`, else what its title says. An edition that holds all is the whole book.
- Pages: of a complete edition, else one publisher's volumes added up when all are there, else unknown.
- The page keeps the Abouts of the pages it came from, never one about a single volume.
- Where houses cut the book differently (বেহেশতী জেওর: 11 parts or 3 volumes), volumes are named by the parts they hold (4-7), and the app shows one house at a time.
- A new record of such a volume goes to the book's page, never into an edition of another volume. `volumes check` lists volume pages that still stand beside one.
- A shop's box of the volumes goes (`sets` of the line, or `set_out`). The only full record of the work is its page, not a box.

### Sets of volumes

Volumes sold together are no book.

- A title covers several when it names a range, a count ("(৩০ খণ্ড)" is thirty volumes, never volume 30) or all of them. "একত্রে" proves nothing, nor does one ISBN.
- **A set** when: 2,000 pages or more; the title says সেট, বক্সসেট or আলাদা খণ্ড; 1,000 pages for three volumes or more without "একত্রে"; or no page count, and a price of 2,400 taka or its volumes listed one by one. Else one binding, which is a book. Not clear: ask.
- **The complete set** stands as the whole work, unless half its volumes have pages of their own. **A part of a set** (১১-২০ খণ্ড) is a bundle and never an entry.
- Its title and ISBNs are kept (`catalog.set_bundle`): the old page leads to the series, and a scan offers the volumes. Volumes are never invented for a set.

## Series read by a reader

`series_look` (briefs `series-look.md`, `series-check.md`). One reader goes through a writer's books and names trilogies, series with their numbers, and collections with all they hold.
A second one, who does not know which proposals were spoilt on purpose, says yes or no. Only a yes is applied. Every foreign writer with three or more books is read; `--after` leaves out earlier rounds.
Two writers' "The Trilogy" get distinct names. A collection of a trilogy's own books holds them and has no number in it.

## What a collection holds

- **A person's list** (`holds`) comes first: all it holds, in order, each tied to the book or without a link. It makes a single book a collection. A book is held once, never by itself.
- Else a source that prints the contents. Contents named in a title are never used, and a partial list is not shown: it would mislead.
- A contained title is tied to a book only on the same title and author; two candidates: a question. Without a tie it still shows, by its listed title.

### Contents lists

From library records (what the core holds already) and Bangla Wikisource or Wikipedia (`piece-lists fetch`), for the one book of that title by that author.

- Whole or not at all. Dropped: under 3 lines or over 120, volume names, skipped numbers, verse lines, notes among the titles, one title that does not convert, a table over several pages, one volume's index, a novel, play or song book, chapter numbers.
- A poetry book's or memoir's titles get no links: a poem named like another book is not that book.

## Author pages: sets

Two or more listed volumes of one series, or boxes of it, are one card under "Sets and volumes" on the author's page (`AUTHOR_SETS`, `src/server/catalog/db.ts`). They leave the book list and count as one. Novels of a series stay in the list.

## Series search

- **Names** of a series: title, English spelling, aliases, other Latin spellings on two or more members, and the name without সিরিজ. Configured aliases stand in `WIKI_SERIES`.
- **A strong match** shows the series above the books and its members right after exact titles: the query is a name, starts with one ("tin goyenda volume 5"), or sounds like one. A sound key under 4 letters is never compared. All else is weak and stands below the books.
- On the page, everyone on a third of the entries is named, at most two, earliest first.
