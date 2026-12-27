# Reader's brief: in which language did this writer write these books?

Each card is one writer and the books of theirs, in Bangla, whose original language our catalog does not know. Say the language each book was
FIRST written in. You work alone: read only your own folder, no other reader's, no tool code, no database, no web. Answer from the card and what you know.

`cards.jsonl` in your folder: `n`, `name`, `latin`, `wikidata` (their item's English name and languages, when we have one; the item itself may be a
namesake's), `books`: [number, title, translators, publisher, a foreign title that sounds alike].

Write `answers.jsonl` in the same folder, one line a card, in order:

    {"n": 7, "lang": "ur", "sure": "high", "except": {"3": "ar", "5": null}, "titles": {"2": "Bahishti Zewar"}, "why": "Deobandi scholar, wrote in Urdu"}

- `lang`: ISO 639-1 of all books on the card not named in `except`; null when you cannot tell. `except`: book number → its language, or null = cannot tell.
- `sure`: `high` when you know who this is and what they wrote in; `medium` when name, subject, translators and publisher point clearly one way (a Deobandi or
  Pakistani scholar whose book has a translator: ur; a Saudi or Egyptian shaykh: ar; an American self-help writer: en); `low` otherwise. A low answer is not used.
- **A Bangla writer** (`bn`): only when the book was written in Bangla. A translator credit may be a shop's mistake (editors and annotators are often put there), and a
  Bangladeshi writer may be translated from their own English. If you do not know, null.
- One writer, several languages (Ghazali ar / fa, Maududi ur, Iqbal ur / fa, Gibran ar / en, Tagore bn / en, Kundera cs / fr): book by book in `except`.
- `titles`: only where you KNOW the original title for certain; in its own Latin spelling, or the usual Latin transliteration. Leave out the rest. Not a translation of the Bangla title.
- A name that is a translator, a publisher, an editor or two people is no writer: `lang` null, and say so in `why`.
- Never guess from a language's reputation alone. Null costs nothing. Some cards have answers already known to us.

Read the cards yourself in blocks of about 60 and append as you go; no script may decide an answer. At the end check every `n` has one line that parses.
Reply with: number of cards, how many high / medium / low / null.
