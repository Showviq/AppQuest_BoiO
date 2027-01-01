# Editions, years and formats

For anybody who touches which edition shows, a year, a format, or imports from a publisher's site. ISBNs: [matching](matching.md). Pictures: [covers](covers.md).

## Which edition comes first

1. The reader's own: picked on the page, else the one they logged.
2. **Language:** Bangla editions when there are any, else the original language, else all.
3. **How complete:** cover and ISBN, then cover, then ISBN, then neither.
4. **Turns by day** among equals: `serving.daily_pick(work, n)`, the same for everyone that day (Asia/Dhaka).

Covers on Discover follow the same rule. **Never used to pick:** publisher, partnership, payment, sales, or how often an edition is read here.
A book whose chosen language has no cover gets the drawn one, not another language's.

- Credits are per edition; the book's other credits stand folded under "Credited on other editions".
- Readers may tag their edition and rate how well it is made. Stars and reviews belong to the book. Publishers see totals from 5 ratings on, without names.
- Shop links and prices show only for partners (`PARTNER_SELLERS`, empty). The registry's list price shows with its year.

## First published

`first_year` is the earliest year an edition here has, or Wikidata's publication date when that is earlier. A Wikidata year later than an edition we hold is left alone: either side may be wrong.

**A printing is not a first publication.** No first year shows when the earliest we hold is only a Bangla edition of a book from another language, or when every author had been dead for more than three years.
A year from Wikidata, from a checked list of first editions, or set by a person stays. The edition keeps its own year, and lists sort by it. The best proof is a scanned title page (প্রথম প্রকাশ); Bangla years are turned only when the source says it is one (+593, from পৌষ 17 on +594).

## NANL dates

The registry's "Year" is a typed date of registration. It is believed only as a full date, 1970 or later, and not after the day it was read (they type 9999, 0024, 2123). Else the edition has no registration date, and its list price is dated by when it was read.
A publication year from the registry is dropped when it lies past the year after reading.

## Formats

A format shows only when a source states it. The registry has none, so about half the editions have none. Never from price or pages.

**Ebooks and audiobooks** are editions of the book. Our own line for one (`kind: edition`) names its format, its own ISBN and the book's line (`edition_of`), and no author. It never changes the book's title, first year, publisher, popularity or shown edition; its cover shows only when no printed edition has one.
A narrator is credited only on an audiobook, when the record names them as one, and is a person apart from a writer of the same name, except where the author reads. From Open Library (`ol_formats`): English, unabridged, one per publisher and format; an ISBN that a printed edition carries is not an ebook's.

## Publishers' own sites

`sources/site_books.py` reads a publisher's shop: title, people, ISBN, year, pages, cover address. Descriptions are never kept. Each book becomes a `purok` line with its page as proof (`site:<site>:<page>`).
One reader a site. A site that answers 403 or 429 is left alone, and so is one whose robots.txt refuses AI readers by name, under any client name.

**Which book is it?**

- One we hold: the same ISBN with a like title or person; the same title and person; or a title of three words or more of its own at that house. It fills blanks, never replaces a value, and brings the cover. People are compared without titles (ড., মোঃ), by sound across scripts.
- A reprint (another ISBN, or more than a year apart) is another edition, never an ISBN on the old one. A different translator, or a printing more than five years before the ISBN was registered, is another edition too.
- Left out: an ISBN we hold on another book by others; an ISBN the site shows on two books; one that differs from the registry's for the same printing. A 13-digit ISBN with a year before 2005 loses the year.
- New books need somebody named. The same short title with other names, a package or a whole set is skipped.
- A shop that also sells other houses' books: only its own are taken; an unlabelled one can join, never be new.
- A book held back with one shop gets its page: the publisher is the second source.
- One edition of ours, one page. Yearbooks of two years are two books.

**Who made it is read, not guessed.**

- The page adds missing people and never changes who did what. Only a page that names author and translator apart, or credits a person checked, corrects ours.
- A shop's "author" of a foreign classic is its translator. What somebody did is often typed into the name ("অনু:ক খান", "ভূমিকা : ক খান"): it is read as the role, and a foreword's writer is nobody.
- Unclear ones are settled by a person from the page and the cover (`--fixes`, kept in `.data/catalog/publisher-sites/fixes.jsonl`) or wait in the queue.
- A `purok` line never proves that two different names are one person or house: shops put the translator where the author goes.

**Their pictures:** a picture used for two books is no cover. Look at a sample first: some show a store's pictures with its mark (Jhingephul), then only facts are taken. Pictures under 180 pixels wide are used only for an edition without a cover.
A shop with English-letter titles and no names (Patra Bharati) is matched only when the ISBN is ours and the titles agree.
