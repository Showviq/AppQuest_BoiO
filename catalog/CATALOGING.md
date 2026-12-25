# Cataloguing: how we work

The whole job on one page: what we take in, how a record becomes a book, how we know it is right, how it gets rich, and how
our own database grows out of it. Read this first; follow the links for the detail. `RULES.md` says what the pipeline does,
this file says what the cataloguer does. Status: proposed (D-095, D-096).

## The aim

A home for Bangla books where every entry is **clean, checked and rich**. In this order: right, then complete, then many.
A missing book is a gap. A wrong book is a broken promise.

## The path of a book

| Layer | Holds | Who writes it | Never |
|---|---|---|---|
| `raw.record` | what a source said, word for word | importers, `purok add` | edited |
| `clean.record`, `clean.patch` | the same record tidied, and our corrections to it with a reason | `clean run`, `curate` | a guess |
| `catalog.*` | books, editions, people: what the app shows | `build` only | written by hand |
| `ref.*` | our own database: each fact, who says it, who checked it | `ref …` | a fact without its source |

Fix a mistake where it was made: one bad record → a patch; two books wrongly joined or apart → a decision; the same mistake
many times → a rule (RULES.md), with its test. Never correct the catalog tables themselves: the next build would undo it.

## 1. What to add

Bangla first. The tiers, the popularity test and the table of what is listed: RULES.md "What we take in".
Before a new source is used at all, answer in writing (a line in `docs/12-clean-sources.md`):

1. **Who wrote it?** A library, a shop, a publisher, readers? That is its group (below), not the site it came through.
2. **May we use it?** Facts yes; texts and covers only as the decision log allows. Sites that refuse automated reading are left alone.
3. **What is it bad at?** Read 40 records at random. Every source has its own fault; write it down (list below).
4. **How do we ask politely?** One request a second unless told otherwise, stop at the first 429, answers kept on disk.
   Our client name is the public repository. Never a user's name or address.

Known faults: Rokomari puts editors and annotators as translators, sales text in titles, and an agent as publisher. NANL lets
the publisher type everything (1027 for 2027; 984-… reused). Open Library's title may be any translation's, its first year is off
in 1 of 12. Wikidata labels may be another language's title. The Digital Library of India has placeholder years (1960, 2000)
and clerks' spellings. Publisher sites leave out co-authors.
Some publisher sites write every title in English letters. A shop's "editor" may be the poet of the book, a library's "author"
its editor: when the same person is both, a reader decides from the book, never a rule (601 read, 2026-12-25: 311 editors,
138 authors, the rest unclear).

## 2. How a record enters

1. **Do we hold it?** By title and author together, in both scripts, by sound, and by meaning for translations. Also under the
   author's other person records: a translated author often has two. A match enriches the book we hold; it is never added again.
2. **Whose is it?** Match the author by name and period and subject. No match: try Bangla variants, Latin spellings, sound, pen
   names, short forms and titles (শ্রী, ডক্টর, স্বামী). Still none: count the writer's works. Three or more, or a known identity
   (Wikidata, a library): add the writer and the works together, one spelling for all. One or two works: wait for a second source.
3. **What is it?** Book, study material, reference, report, magazine, bundle. Decide from the title, publisher and subject.
4. **What is missing stays empty.** Never fill a year, page count, translator or cover by guessing.
   **A title in English letters is not turned into Bangla by ear.** The cover of the publisher's own page has the printed title,
   names and roles: put 12 covers on a sheet with their numbers, read them, and compare with the page (1,357 covers, 2026-12-25).
   Letters that cannot be read leave the book out.
   A scan or library copy dates its own printing: "৭ম সংস্করণ, ১৯৫৫" or a book printed after its writer's death is no first year.
   Its year goes in the note, not in `year`.
5. **Sample gate.** Someone other than the maker reads a random 40. Two or more wrong: find the cause, fix the whole file, draw
   40 others. A failed round is reported, not hidden.
   A sample misses rare faults. Lists written by many hands (Wikipedia book lists) are read line by line: a sample of 60 found
   none where a full reading found 36 faults in 880 (school books, unpublished works, a translator as author, 2026-12-25).
6. **Load under its own tag**, so that all of it can be taken back in one command.
7. **A line says who it was checked against.** Names alone do not find the person: a writer held only as "Golam Azam" gets a
   second page when গোলাম আযম arrives. So every line carries:
   - `person_id`: the held person it was matched to, with the proof in `person_basis`; the build joins them (RULES.md "Linking people").
   - `person_role`: `translators` or `editors` when that person is not the author of this book.
   - `person_tag` {name, tag}: when the name belongs to someone else in the catalog. One tag per real person.
   - `joins`: `rokomari:<id>` when it only confirms a book one shop has: a second source, so the book comes back.
8. **After the build, count where the lines landed**: credited person against `person_id`. Then look for doubles: today's titles
   against every other work of the same writer, spelling folded (ই/ঈ, উ/ঊ, শ/ষ/স, ণ/ন, ড/ড়), and read each pair.
9. **Doubles between sources** (a library's record and a shop's of one book): two readers, each without the other's answer. The
   second also gets pairs the first called different, unmarked. Join what both call the same, when the volume numbers agree.
   The two writers are joined with it only when the name is rare: on a common name (রফিকুল ইসলাম) one shared book proves nothing
   about the others.
10. **Volumes.** One title and one ISBN prove nothing when a set is involved: shops print the same ISBN on several volumes, and a
    near title copies the neighbour's name (the Academy's folklore series gave ঝালকাঠি the title of মাদারীপুর). Every line of a set
    states its own volume, number or district; compare it with the page address before loading. A shared ISBN is kept as
    `claimed_isbns`, not `isbns`.

## 3. When is a fact true?

Count **independent groups**, not sites:

| Group | Sources |
|---|---|
| library | NANL, Open Library, Digital Library of India |
| trade | Rokomari |
| publisher | publishers' own sites and records |
| wikimedia | Wikidata, Wikipedia, Wikisource |
| staff | a person with the book in hand |
| ai | what a reader model knows, with no document |

| Status | Means | What to do |
|---|---|---|
| confirmed | two groups say it | show it |
| single | one group says it | show it, look for a second |
| disputed | two groups say different things | find out why before anything else |
| unsourced | we show it, no source is recorded | find a source or drop it |

- AI knowledge never makes a fact confirmed. It finds errors, it chooses between sources, it does not stand in for one.
- **Which source wins a dispute:** the book itself (title page) → the author's or publisher's own record → library → Wikidata with a
  reference → shop. For original title, language and first year: Wikidata and libraries before any shop.
- **Usual causes of a dispute**, in the order to test them: the translator stands as the author; one person under two spellings; an
  institution or editor as the author; two different books with one title.
- A fact keeps the words that prove it. A quote that is not in the stored source is no quote.
- Years are Gregorian. A বঙ্গাব্দ year is converted only when the source says it is one.

## 4. Verified books (our own database)

`ref.book` holds every book two independent groups know (docs/13 "Books"). A book is **verified** when its title and every
author (of an edited volume: its editor) are confirmed **and** two AI readers, who do not see each other's answers, find nothing wrong with what is shown, or a
person on staff says so. When a shown fact changes, the check lapses and the book is read again.

What the readers find, by kind:

| Both readers say | Do |
|---|---|
| wrong, the same way | look at the source records, then fix it (patch or decision) |
| wrong, in different ways, or only one | look closer; unclear goes to the review queue with what is missing |
| unknown | not verified; not wrong either |

Work down by popularity. After each round, look for the pattern behind the errors and fix all its siblings at once.

## 5. Making a book rich

In order of worth to a reader: about · genre · first year · original title and language · series and place in it · contents · awards ·
cover · quotes and trivia. Fill from sources with a name; texts are written fresh.

**About texts** (RULES.md "Author profiles and AI summaries"):
- 2–3 plain sentences, Bangla and English, from a list of facts. Fiction: the premise, never the ending. No praise.
- Facts come from Wikipedia, Wikidata, Open Library, or from two blind readers who both state them with high confidence.
- Never copied or closely reworded from Rokomari, a publisher or Wikipedia.
- An independent checker sees only facts and text. Then a random 30 are read: one wrong fact stops the load.
- When nothing is known for sure, the book gets no text.

## 6. Working safely

- Raw first, then decisions, then **one build**. Dump the database before it. One build at a time, nothing heavy beside it.
- Only one session or agent writes decisions at a time. Others read, and write files in a folder of their own.
- Two readers are only two if neither can see the other: separate folders, separate scratch files, no shared answers.
- Dry run, read it, then apply. Everything has a tag or a run number, and the way to undo it is written in the journal.
- After a build: the standard checks (RULES.md "Checking a rule change"), `slugs`, `series`, `pieces apply`, `trivia apply`,
  `enrich apply`, `ref link`, `ref books --apply`; then look whether what was meant to change did.
- Say what was not done, what failed and what is uncertain. A number in a report is one that was counted.

## 7. Keeping it up

| When | What |
|---|---|
| each session | staff notes and reader reports, the review queue, new NANL records and publishers' sites |
| each load | the sample gate, study material read by title, magazines and bundles taken out |
| each build | counts before and after, 30 random new merges read, books that vanished explained |
| each week | the next 1,000 books read by two readers; 30 earlier actions read again |
| each month | sources asked again for what they lacked; disputed and unsourced facts, most popular first |

## Where the rest is

`RULES.md` (pipeline rules) · `README.md` (commands, tables) · `../docs/13-reference-registry.md` (`ref.*`) ·
`../docs/12-clean-sources.md` (sources, licences) · `../docs/01-decisions.md` (why) · skill `catalog-curation` (a queue session).
