# Books that are not for everybody

For anybody who decides which books are kept out of sight, or changes how. Our readers are mostly Muslims in Bangladesh. Reasons: [decisions](../decisions.md) D-132 to D-137.

## The steps

| Step | For | Where it shows | How |
|---|---|---|---|
| Out of Discover | a promised cure, an explicit romance or novel, a dispute | search, its author's page; not in Discover or lists for everyone | `"quiet": true` |
| **Controversial** | a book mainly about gay or lesbian life, erotica, sex technique, satanism, a manual of spells | its author's page; search by its **exact title**, unless the title names the theme; an ISBN scan | type `controversial` |
| **Offensive** | a sex guide for gay readers; known blasphemy; a book mainly written to attack or mock a faith, its prophet or its scripture, Islam above all | nowhere: 404. The record stays, so an import does not bring it back | type `offensive` |
| Cover hidden | any book with sexual imagery on its cover | the book stays, with another cover or the plain cloth one | [covers](covers.md) |

What readers can do with a controversial book (read in private, own stars only): [types](types.md) "Book types". What others see, and talk in groups: [safety](../app/safety.md).
**The words "controversial" and "offensive" are ours alone:** no label and no answer of the API says them; the app calls the type `private`.

## Judging a book

- **The theme decides, not a word.** A reader judges what the book is about. *Delta of Venus* has no telling word and is marked; "gay" and "queer" have older meanings, "sex" finds Darwin.
- Erotica is a book whose main point is sex; judge by the writer too. An explicit romance is one whose writer or series is known for open sex scenes, "dark romance" included: out of Discover. A milder romance stays.
- A novel with a gay love story is only out of Discover. Hijra life, and religious, medical, legal, art or history books on any of these subjects, stay as they are.
- Judge the book, not the writer: their other books stay. Doubt, atheism as philosophy, and criticism of politics in a faith's name are no blasphemy. A disputed one goes out of Discover, and the owner decides.

## The words

`src/server/catalog/theme-words.json` is the one list of words that name a theme. It marks nothing. It does two things:

- **Search:** a controversial book whose title, or its spelling in English letters, has such a word is not found even by its exact title, so that typing "queer" or "wicca" finds none. The others (*Stonewall*) are found by the exact title only.
- **Finding candidates:** `find`, below.

`starts` match the beginning of a word, `words` a whole one, `bangla` anywhere. A new word works at once in search; no catalog step is needed.

## Doing it

From `catalog/`, with `PY=.venv/Scripts/python`:

1. **Find.** `$PY -m boio_catalog.filtered find OUT.tsv`: unmarked books with such a word, or by a writer most of whose books are marked. In an import every line is read, with the code `C` ([imports](imports.md)). What shows its theme in neither title nor writer is marked when seen or reported. Books read before come again: keep the last file and read only the new lines.
2. **Read** each one, and write a line for it, always with the reason:
   `{"action": "type", "id": …, "type": "controversial", "reason": "erotica"}`; the same with `offensive`; `{"action": "set", "entity_type": "work", "id": …, "field": "quiet", "value": true, "reason": …}`.
   To take a mark back: the type `book`.
3. **Apply.** `$PY -m boio_catalog.desk apply FILE --dry-run`, then without. `desk undo N` takes a set back.
4. **Covers.** Look at the covers of what was marked ([covers](covers.md)): `covers hide`, never delete.
5. **Other texts.** A bio or an About must not name a hidden book.
6. **Close.** `bash close_session.sh`, so that search and lists follow.
7. **Check.** `node scripts/smoke/marks.mjs` against the running app.
8. **The owner's list.** `$PY -m boio_catalog.filtered list OUT.csv` writes every marked book, whether search finds it, and every hidden cover. Keep the file out of the repo.
9. It is live after a [release of the catalog](../operations/release-catalog.md).

## Changing a rule

| What | Where |
|---|---|
| A word | `src/server/catalog/theme-words.json` |
| Where a marked book shows | `AUTHOR_ONLY`, `NAMES_THEME`, `DISCOVERABLE` in `src/server/catalog/db.ts` |
| What readers can do with it | `src/lib/book-types.ts` |
| Who sees that somebody reads it | `src/server/reader/kept-private.ts` |
| Which books | this file, and the briefs `catalog/briefs/type-reader.md`, `catalog/briefs/ol-reader.md` |
