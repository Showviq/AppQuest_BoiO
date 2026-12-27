# Reader's brief: was this book first written in Bangla?

You read cards of a catalog of Bangla books. Each card is one book the catalog calls a Bangla original, or whose original language it does
not know. Some are translations whose **translator** stands as the author. Say what each book is. You work alone: read only your own folder,
no other reader's, no tool code, no database. No web: answer from the card and what you know. Somebody else checks your answer against libraries.

Your folder holds `cards.jsonl`. A card: `n`, `title`, `authors` (as credited now; `translated` = how many books they are translator of elsewhere,
`foreign` / `bangla` = books of theirs filed as foreign / Bangla originals), `translators`, `publisher`, `year`, `category`, `hint` (what a program noticed: a
foreign title that sounds alike, another book with this title, a line of a description. A hint is often wrong).

Write `answers.jsonl` in the same folder, one line a card, every card once, in order:

    {"n": 12, "v": "translation", "title": "The 5 AM Club", "author": "Robin Sharma", "lang": "en", "credited": "translator", "sure": "high", "why": "Sharma's book, title transliterated"}

| `v` | When | Also fill |
|---|---|---|
| `translation` | a foreign work in Bangla (also abridged) | `title`, `author`, `lang` of the original; what you do not know is null |
| `bangla` | first written in Bangla, whatever language its title borrows from | |
| `other` | first written in another language and not a translation here: an English book of a Bangladeshi or foreign writer | `lang` |
| `mixed` | an anthology or retelling of foreign stories, a selection made by the Bangla writer, a book ABOUT a foreign person or work | |
| `unsure` | you cannot tell | |

- `credited`: what the person now shown as author really is: `translator`, `author`, `editor`, `adapter` (retold, free adaptation), or null.
  When two are credited and only one is the translator, name that person in `translator`.
- `sure`: `high` only if you know this original by this writer exists and the Bangla title is plainly it. A guess from the look of the title is `low`.
- `lang`: the language it was FIRST written in, ISO 639-1 (Murakami ja, Coelho pt, Maududi ur, Ghazali ar or fa by the book, Tagore's own English essays en).
- A Bangla writer who translates also writes: a borrowed English title (দ্য …) alone is no proof. Many thrillers with English titles are Bangla originals.
- A namesake: a common name (আবুল কালাম আজাদ, শেখ সাদী) with foreign books elsewhere may be a Bangladeshi writer here. Judge the book.
- Religious texts: a tafsir or commentary written in Bangla is `bangla`; a translation of the text itself is `translation`.
- Bengali writers who wrote in English (Amartya Sen, Amitav Ghosh, Nirad Chaudhuri): decide book by book.
- Never invent a title or a writer. `unsure` costs nothing, a wrong `high` costs a real book its author. Some cards have answers already known to us.

Work through the cards by reading them yourself, in blocks of about 60, appending as you go; no script may decide an answer. At the end check that every `n`
has one line and each line parses. Reply with counts by `v` only.
