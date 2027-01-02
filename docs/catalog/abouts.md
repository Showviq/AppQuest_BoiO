# Abouts, author bios and facts boxes

For anybody who writes, checks or loads texts about books and people. **No text is better than a wrong one.**
Code: `catalog/boio_catalog/enrich.py`, `shop_abouts.py`, `notes.py`. Loading: [overview](overview.md).

## Author profiles and AI summaries

| What | Shown | May rest on |
|---|---|---|
| **Boi-O summary**: an About or a bio, in Bangla and English | yes, labelled "Boi-O summary" | catalog facts, Wikidata, facts read from Wikipedia and Open Library, and the sources named below |
| **Facts box**: life dates, places, awards, genres, notable works, photo | yes, no source named | Wikidata, award winner lists, our own genres |
| **Wikipedia's own text, photos that ask for credit** | a book's matched Wikipedia text with its link, only where there is no summary; a photo with its © link only for the dead ([covers](covers.md)) | |

**What shows first:** the owner's text, then a librarian's, then the Boi-O summary, then Wikipedia's. Revoking a summary brings the next one back.

**Who gets a bio:** main authors of the most popular books and winners of the big Bangla awards, when one Wikidata item is surely theirs. Not a page that may hold several people, nor an item whose name or books do not fit.
A page found to be mixed loses its box, photo and bio until it is split.

## Writing

- **Both languages, always.** The desk refuses one alone.
- Two or three sentences, saying the same in both. A bio has at most 420 characters a language, an About 600. Plain words, natural চলিত, plain English letters.
- **Every sentence rests on a fact** in the list, or read from a source with a word-for-word quote that a program checks. Knowing more may help to choose, never to add.
- **Fresh sentences.** Never copied or closely reworded from Wikipedia, Open Library, Rokomari or a publisher.
- No praise (বিখ্যাত, জনপ্রিয়, renowned), no source names, no translators (the page lists them), no controversies, family or cause of death.
- Fiction: the premise, never the ending.
- Facts that are missing: no text. Title and author alone are no facts.

### Living people

Anybody without a known death, born 1906 or later or with no birth year, counts as living. Only public career facts: works, awards with years, roles, birth year.
**No family, health, religion, politics, controversies or birthplace.** No photo from Wikimedia, whatever its licence; only one from the author or their publisher. Taking part in the 1971 Liberation War may be named.
"Living or dead: uncertain" (the sources differ) is treated as living, and the text says neither "is" nor "was".

### Dates

Every year in the box is compared with both Wikipedia introductions; one that differs is withdrawn, and texts may not state it. An award without a sure year shows without one. Winner lists count by linked article, never by name.
An award is shown once per year. Wikidata's Grammy years are recording years and are not stated.

### Checking

1. `enrich quotes` withholds every fact whose quote is not in its source.
2. An independent checker sees only facts and text, and removes what no fact carries.
3. `enrich load` holds back a text that lost a sentence, has one sentence only, or mixes scripts.
4. Whoever runs it reads 30 at random. One wrong fact: find the cause, mend all its siblings, read 30 others.

## Linking an author to Wikidata

A person gets an item only when exactly one human carries one of their names **and** their work proves it: a matched book, a notable work titled like theirs, or two or more of their titles in the Wikipedia article.
Links that rest on article titles alone are read by a person. Two candidates, or none with proof: a question. An item already on another person: a question. A link never joins people by itself.

## Knowledge notes

For popular books without any source. Two readers who do not see each other write what they know: form, genre, subject, characters, setting, premise, audience. No prizes, publishers, translators or reception; a year only for a historical event the book is about.
A summary may use only what **both** state with high confidence, quoted from both. When they disagree on what the book is, or cannot place this author's book, there is no text. Notes stay inside, never on a page or in a release.

## Publisher author pages

A bio may rest on the author page of one of their publishers, without a Wikidata item:

- the page's name fits exactly one person here who has a book at that house, and it describes the writer of these titles;
- every fact has its quote, with the publisher named in `enrich.AUTHOR_PAGES`;
- everyone counts as living unless a fact says they died. If you believe somebody has died since but no source here says so, tell the one who runs the round, and let the text say neither "is" nor "was";
- pages are old: nothing "current" is repeated. Say what the person has worked as.

## Shop descriptions

An About may rest on the description on a book's Rokomari page. The shop's text is a private source: never shown, never released, never closely reworded.
Texts of the RokomariBG set (`rokomari-bg texts`, [sources](sources.md)) count as the same kind of source: matched by the shop's number and the title, then dealt like the others; `deal --only FILE` takes a chosen list of works.

- **Is it this book?** Title and author of the page must be ours, and the text must describe this title. Shops paste another volume's, a series' or the author's text.
- **Facts are** form, subject, setting, main characters, premise. **Not** praise, sales, prizes, claims about readers, years, or anything about the author.
- An excerpt, preface or table of contents gives a fact only when it plainly says what the book is. A page of sales words, or a text that names nobody and nothing (machine-written), gives nothing.
- **Fetching:** one page every 5 seconds, never faster. The first 429 or 403 ends the run: leave the site alone, tell the owner, try no other way. Reviews, ratings and pictures are not kept. The page is kept in `raw.record`, so it is never asked for twice.

### A round

`python -m boio_catalog shop-abouts …`; DIR is a new folder under `.data/`; `stats` says where things stand.

1. `fetch --limit N`: most popular first, in the background. It can be stopped and started.
2. `deal DIR --writers N`: about 60 texts a writer, with planted texts of other books.
3. One agent a folder `wN` with `catalog/briefs/shop-about-writer.md`; each ends with `check DIR wN` at 0 problems.
4. `collect DIR --checkers N`. A planted text that was written up: find out why, and read that writer's texts again.
5. One agent a folder `cN` with `catalog/briefs/shop-about-checker.md`; never somebody who wrote in this round.
6. `sample DIR`: 30 against their quotes. One wrong fact stops the load.
7. `finish DIR --tag ai:enrich-N` (a new tag a round), `enrich apply`, `close_session.sh`. Undo: `enrich revoke --tag`, `enrich apply`.

## Other rounds

```
enrich fetch --no-works                      # award lists
enrich select --authors 600 --works 500      # who is next; --new skips who has a text
enrich link --tag ai:enrich-N                # people to Wikidata
enrich fetch                                 # profiles, licences, introductions
enrich facts --out DIR                       # fact lists for the writers
enrich boxes --facts DIR --tag open:enrich-N # facts boxes, photos
enrich quotes drafts.json --facts DIR --out quoted.json     # then an independent check → checked.json
enrich load checked.json --tag ai:enrich-N
enrich apply                                 # onto the pages
```

Every row carries its run tag in `catalog.enrichment`; a newer text for the same field takes the older one's place.
What a book is worth to a reader, in order: About, genre, first year, original title and language, series, contents, awards, cover, quotes and trivia.
