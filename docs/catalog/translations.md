# Finding the original of a translation

For anybody who works on original titles, languages, or translators who stand as authors. Shown as "Translated" when: [types](types.md).

A book with only Bangla editions and no translator looks like a Bangla original, so a translator credited as the author makes a foreign book look Bangla.
Code: `catalog/boio_catalog/originals.py`. Briefs: `original-reader.md`, `original-author-reader.md` in `catalog/briefs/`.

1. `originals candidates --out DIR`: books with a sign that they are translations, and listed books whose original is unknown.
2. Marked Bangla: `deal DIR --lang bn`, a card a book. Unknown: `deal-authors DIR`, a card a writer, whose language settles most of their books. About one card in ten is planted with a known answer.
3. Two readers a part who do not see each other, then `collect` or `collect-authors`. Only what both say is used, never a `low`.
4. What agreement is enough for:

   | Fact | Needs |
   |---|---|
   | language | both readers |
   | original title | both, and a record (Open Library, Wikidata, a copy we hold) |
   | the author is the translator | both, and a record or both `high`. The original writer comes in, and the book joins the one held work that fits |

5. Corrections go through `desk apply`.

**Left alone:**

- volumes of a set, sacred texts and their commentaries, tie-in books: a person decides;
- books an author round has read: only an empty original is filled;
- an English book whose title a shop typed in Bangla letters: its record gets the language, not an original.

Never match by sound to a person who already has a Latin name.
A translated author often has two pages here: look under both spellings before adding one.
