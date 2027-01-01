# Pieces, trivia and outside links

For anybody who runs `pieces`, `piece-lists`, `trivia` or `links`. Every row carries its run tag; `revoke --tag` takes a run back, and ids and addresses stay.

## Pieces

A piece is a poem, story, novella or essay. It is no book: no editions, log, stars or reviews; only a heart. Code: `catalog/boio_catalog/pieces.py`, `piece_lists.py`, `piece_text.py`.

**Who gets a page** (`/piece/<slug>`):

- its Wikidata item is a poem, story, novella or essay, in Bangla, with a Bangla label;
- its one author is a person here, tied to that item, who writes in Bangla;
- it is notable: a Wikipedia article, a Bangla Wikisource text, or a source that places it in a book here;
- **it is not a book here.** A piece that became a book leads to the book for good.

**Appears in,** always with the piece's author as a main author of the book: Wikidata names the book (also by way of a Wikisource edition), or the book's Contents list the title. Never from a title alone: Tagore's poem "ছুটি" is not his story's book.

**From book contents** (`piece-lists`), for authors with few Wikidata items:

- the book's item names the author as its only one; no novel, play or song book; exactly one book of that title here;
- the title stands in the list: Bangla letters, at most eight words, no heading, no count, no translation. When there are two lists both must name it. A short title found in two books is held;
- `apply --printed-only` for lists checked against printed contents, `apply --list-only` for Wikipedia alone (its own tag): about one line in twenty there is wrong.

**Read and listen:**

- **Public domain only: the author died before 1955.** An unknown death year is not public domain. The line stays at 1955 until a lawyer looks; do not move it by rule.
- The text comes from its Bangla Wikisource page, fetched once (`pieces pages`, `pieces texts`), never while somebody reads. A "রচনা:" page lists editions and holds no text. The app checks every tag again before showing it. Credit: "Text: Bangla Wikisource", with the link.
- Recordings: embedded in that page, on the Wikidata item, or a Commons file used there; public domain, CC0, CC BY or CC BY-SA only, never NC, ND or unknown. Reader and licence stand in the info box.

```
pieces fetch · pieces editions · pieces plan --out plan.json · pieces apply --tag wd:pieces-N
pieces pages · pieces texts --tag ws:texts-N · pieces audio --tag ws:audio-N · pieces revoke-media --tag …
```

`close_session.sh` applies pieces and trivia again, so that new and joined books are followed. Anthologies: [types](types.md).

## Trivia

"Did you know?" on a book's page: short facts about known works. **No fact is better than a wrong or a dull one.** Code: `catalog/boio_catalog/trivia.py`.

- **From data only:** a fixed sentence filled from Wikidata or a count. Never free text, opinion, quote or plot.
- **The right item:** our own match, else an item by the same author with the same title that is a book; never a poem, story or song with the book's name. One to one only. A pair a person rejected (`not_work_wikidata`) is never matched again.
- **Shown from an interest of 50:** film and stage versions, bans, awards, a character's first appearance, serials, "best books" lists, what it inspired, ten or more translations. Stored but not shown: first year, setting, number of publishers.
- **Not stated:** an award given to a person and not the book (Nobel, Ekushey Padak); an award outside one year before to five after first publication; a first year when Wikidata gives two. Many film versions are counted, and two named, never called first or last.

`trivia fetch`, `trivia plan --out plan.json` (read 30), `trivia apply --tag wd:trivia-N`.

## External links

Covers, photos, recordings and text pages elsewhere can move or vanish.

- **On the page:** a broken cover becomes the drawn one, a photo hides, audio says so. The reader never sees a broken box. The browser reports the address once a visit to `/api/catalog/link-issue`, without anything about the reader; only addresses the catalog stores are taken.
- **Confirm:** `links check` tests reported ones; two failures at least a minute apart confirm it. `links sweep --sample 300` tests a random sample each week. One request a second a site. `links report` lists them.
- **Repair:** staff see them at `/staff/links`. Find the new place (a rename at Wikidata or Commons, a move at Wikisource) or retire the link with a tagged decision, then mark it `fixed` with its `resolution`. Unclear: a person.
