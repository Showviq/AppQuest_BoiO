# Types, visibility, genres and topics

For anybody who changes where a book shows or how it is filed. Which books get a page at all: [taking in](taking-in.md).

## Book types

A book's type (`kind_hint`) decides where it shows and what readers can do. The app reads one map, `src/lib/book-types.ts`: change a type's rules there only.

| Type | `kind_hint` | Where | Log | Rate, review | Highlight | Shelve |
|---|---|---|---|---|---|---|
| Book | none | everywhere | yes | yes | yes | yes |
| Scripture | `scripture` | search and the Sacred texts page | private | no | no | yes |
| Study | `academic` | "Study & reference" in search, the Study page, a tab on author and publisher pages | yes | no | yes | yes |
| Reference | `reference` | listed, not in Discover, rails or "popular" | no | yes | no | yes |
| Report | `report` | the same group in search, a tab on the publisher's page | no | no | no | yes |
| Magazine issue | `periodical` | its magazine's page and search | no | no | no | yes |
| Controversial | `controversial` | its author's page, its own page, an ISBN scan; not in search | private | own stars only | no | yes, seen by its owner only |
| Offensive | `offensive` | nowhere: 404 | no | no | no | no |

- **A person's choice wins.** Without one the title rules decide (`text.book_type`), in this order: periodical, report, academic, reference.
- **Academic:** the title has an exam or class marker, or half its editions are textbooks by their shop category. Never when a shop calls any edition fiction or poetry: a study guide to পদ্মানদীর মাঝি does not make the novel academic. গাইড or ক্লাস alone is not enough.
- **Report:** the publisher is an institution **and** the title names a report (প্রতিবেদন, গেজেট, জরিপ, Census, Proceedings …). Weak words (সমীক্ষা, Survey) need a year. A report many people read can be made a book.
- **Reference:** অভিধান, বিশ্বকোষ, Dictionary, Encyclopedia … as bare words; "Atlas of …" but not Atlas Shrugged.
- The API refuses what a type does not allow. When a type changes, what readers gave stays stored, unshown and uncounted.

## Visibility

| | When | Where |
|---|---|---|
| `listed` | the rest | everywhere its type allows |
| `unlisted` | study books, reports, issues; Arabic or Urdu script; known to Open Library only, without a Bangla edition or a Bangladeshi ISBN, unless taken in on purpose; a box of separate books ([taking in](taking-in.md) "Box sets") | its page, an ISBN scan, and search by its exact title |
| `unlisted`, type controversial | [below](#controversial-and-offensive) | its author's page, its own page, an ISBN scan; not in search |
| `hidden` | the shown title is in another script (Korean, Devanagari, Cyrillic …), unless the registry has it and it has three editions | nowhere: 404 |

A person's `visibility` wins. One binding that holds several books (Jane Austen: Seven Novels) is no box.

## Controversial and offensive

Two marks a person gives a book, with the reason: `{"action": "type", "id": …, "type": "controversial", "reason": "erotica"}`. Where it shows and what readers can do follow from the mark. Which books: [taking in](taking-in.md).
**The words are ours alone:** no label, no answer of the API says them (the app calls the type `private`). "Offensive" judges a book for our shelf, not its writer. All of them: `SELECT title FROM catalog.work WHERE kind_hint IN ('controversial', 'offensive')`.
`quiet` is the mild step and no mark: an ordinary book, only not in Discover.

## Popularity

Until there is reading data: the number of publishers that print the book, plus 3 for a Wikidata item, plus 1 when a main author has one. The registry adds nothing: it starts in 2020 and ranked new guides above classics.
It orders "popular", rails and the targets for texts.

## Scripture

One page for each text of **our own list**, `src/lib/sacred-texts.json`. Nothing a shop says makes or changes one. Code: `catalog/boio_catalog/sacred.py`.

- **The list** has faith, group, name in both languages, other names people search by, a short About, and a credit only where the tradition names one person (a hadith's compiler, Vyasa, Valmiki). A text has its page whether or not we hold a copy. `id` and `slug` never change.
- **A record of the text is filed under it:** `{"action": "sacred", "id": …, "text": "al-quran"}`, whole or a part, original or plain translation. Its translator, publisher, year and ISBN stay in core and show nowhere. An ISBN finds the page.
- **Not the text:** a tafsir or commentary, a retelling (Krittibas, a children's Mahabharata), a modern poet's verse after it, a selection by theme, a book about it. Those are books. In doubt it stays a book.
- **Two readers who do not see each other** say it is the text, never title words. `sacred unfiled` lists what nobody has read, after every import too; a book gets `{"action": "not_sacred", "ids": […]}`. Typed `scripture` and not filed: hidden until it is.
- **A new text:** a line in the list, its About checked against sources by a second reader and shown to the owner, then `sacred make`.
- **The About** has one pattern for every faith: what it is, what its believers hold (said as theirs), what is in it. No disputes, no dates scholars argue over, nothing on other faiths.
- **The page:** name, our cover, credit if any, About, the private log. No translator, publisher, year or editions, here or on a card.
- **Covers** are ours (`public/sacred/`), never a shop's, without letters or figures of any person; the name is set on them in the reader's language. Main texts have their own, others a plain one in the colour of their group (`plain/<faith>-<group>.svg`: a new group needs one).
- **Order:** Islam first, the others by English name; in each the main texts, then the groups.
- On a public shelf only its owner sees a sacred text.

## Translated

A **Bangla edition of a book first written in another language**, not tafsir, and one of:

- its original language is known and not Bangla;
- a shop or library category says it was translated **into** Bangla. Categories about translations out of Bangla do not count: they put গীতাঞ্জলি here;
- the original is unknown, a Bangla edition names a translator, and the author is mostly translated, and no category marks a Bangla original. One stray translator credit is not enough.

An original language stays unknown rather than guessed. An author with one writing language on Wikidata gives it to their books. The rule is SQL: `catalog/sql/002_serving.sql`, `tr`. Finding originals: [translations](translations.md).

## Genres

Raw categories become genres by rules (`src/lib/genres.ts`); `genres.py` corrects single books in `catalog.work_genre` (`add`, `drop`). No signal, no genre.

| Signal | Rule |
|---|---|
| Votes | in a book with five or more editions, a genre that one of them or a tenth gives comes off. Not a quality one shop may notice (classics, romance, horror, SF, humour), nor one the title names |
| Library class | for a book without a genre. An author number (PK1718) says nothing about form |
| Title | a word that names form or subject (কবিতাসমগ্র, মুক্তিযুদ্ধ). Not when it is *about* the form (কবিতার কথা), nor a subject word on a story (রাজনৈতিক গল্প) |
| Author | a book without a genre whose one author has five books, nine in ten of one genre. Never essays, history, biography, politics or science |
| Which history | every history book also goes to Bangladesh and Bengal or to world history (`history_side`): by its title, then its topics, then its shelves ("West Bengal Books" says where it is sold, not what it is about); a foreign book that names none of ours is world history. Nothing says: History alone |
| By hand | `genres fix FILE --tag ai:genres-<n>`: two blind readers, what both say. Wins over rules for good |

`genres plan --out DIR`, read the samples, `genres apply`. `close_session.sh` applies the rules again each session.

## Topics

What a book is set in or about, finer than a genre: an event, period, place, person, belief or theme. Rules: `topic_rules.py`; names and groups: `src/lib/topics.ts` (same slugs, tested). Stored in `catalog.work_genre` as "Boi-O topic: <slug>".

- **Rules only propose,** from title words and library subjects. **Every list is read before it is written:** `topics plan --out DIR`, `catalog/briefs/topic-reader.md`, a file of what to take out and add (like `catalog/briefs/topics-2.jsonl`), `topics apply FILE --read DIR --tag ai:topics-<n>`. Books imported later were read by nobody and wait for the next reading.
- **A person's topic** holds books about them, not by them; Lalon is the exception.
- **Take out** a word that means something else (মেঘে ঢাকা), and a topic that is only a boundary in the title ("up to Plassey"; but "from Plassey to 1971" stays under British rule).
- **Add** a known book whose title says nothing (কালবেলা, The Book Thief), only when certain.
- Partition is 1947; বঙ্গভঙ্গ of 1905 belongs to British rule. Histories of Dhaka University are not "Dhaka".
- None for what every second novel has (love, mothers, ghosts, detectives), none that repeats a genre, and none under 15 books (`TOPIC_MIN`).
- A new topic: a rule, an entry in `topics.ts`, the reading. `topics revoke --tag` takes a run back; both show after a search refresh.

## Anthologies

A book is an anthology when it is marked `together`, has four or more **main** authors, or is a collection outside any series whose contents name two or more authors. Somebody credited on a few editions only, usually an editor, is no main author.

- **`together`:** one volume that binds separate works of two or three writers. The number of authors does not tell it from a book written together, so a reader says so: `{"action": "set", "entity_type": "work", "id": …, "field": "together", "value": true}`. Not for co-authors, letters between two people, or a text with another's commentary. `python -m boio_catalog.together` lists those nobody has read.
- **Its page** names the editors, else two authors "and N others"; everybody stands under Contributors. About the author shows the editors only.
- **Author pages:** an anthology they wrote for stands under "Appears in", not in their books, count or genres. An editor or translator keeps it in their own list.

## Search

- The query is matched as part of the book's search text; when that finds little, by close spellings of its words (`serving.search_word`) and, for Latin letters, by sound (`serving.search_phon`): jafar = জাফর = zafar.
- Order: exact title, members of a strongly matched series ([series](series.md)), every word in title or author, then text score. An author term counts when the query is a whole word of the name.
- Publisher, subtitle and contributors are found as written, not with typos.
- The app's `phon.ts` and `text.title_phon_keys` must stay the same; so must `title_key` in SQL.
