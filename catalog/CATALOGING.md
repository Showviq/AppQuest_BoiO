# Cataloguing: how we work

The whole job on one page: what we take in, how a record becomes a book, how we know it is right, how it gets rich, and how
our own database grows out of it. Read this first; follow the links for the detail. `RULES.md` says what the pipeline does,
this file says what the cataloguer does; **what comes next is in [WORKPLAN.md](WORKPLAN.md)**. Status: proposed (D-095, D-096).

## The aim

A home for Bangla books where every entry is **clean, checked and rich**. In this order: right, then complete, then many.
A missing book is a gap. A wrong book is a broken promise.

## The path of a book

| Layer | Holds | Who writes it | Never |
|---|---|---|---|
| `raw.record` | what a source said, word for word | importers, `purok add` | edited |
| `clean.record`, `clean.patch` | the same record tidied, and our corrections to it with a reason | `clean run`, `curate` | a guess |
| `core.*` | our truth: what exists, what belongs together, what we corrected (docs/16) | `desk` only | a change without who and why |
| `catalog.*` | books, editions, people: what the app shows | worked out from the layers above | written by hand |
| `ref.*` | our own database: each fact, who says it, who checked it | `ref …` | a fact without its source |

Fix a mistake where it was made: one record's text → a patch; joined, apart, whose, which value → a correction in core (`desk apply` takes both);
the same mistake many times → find them all and correct them in one change set, and teach the importer (RULES.md), with its test.
Never correct the catalog tables themselves: the next remake of that page would undo it.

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
   - `person_id`: the held person it was matched to, with the proof in `person_basis`; the importer joins them (RULES.md "Linking people").
   - `person_role`: `translators` or `editors` when that person is not the author of this book.
   - `person_tag` {name, tag}: when the name belongs to someone else in the catalog. One tag per real person.
   - `joins`: `rokomari:<id>` when it only confirms a book one shop has: a second source, so the book comes back.
8. **After placing, count where the lines landed**: credited person against `person_id`. Then look for doubles: today's titles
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

This reads one book at a time and cannot see a namesake: 4a, author by author, is the way from D-113 on.

Work down by popularity. After each round, look for the pattern behind the errors and fix all its siblings at once.

## 4a. Verifying one author at a time: the process

A name can be right and the person wrong: a book read alone cannot show that, a whole author page can. So the author, their books and
the books we lack are checked in one run (D-113). Tool: `python -m boio_catalog.verify …`, from `catalog/`; the readers' brief: `briefs/author-verifier.md`;
**to run a round, follow `briefs/author-round.md`** (commands, the agents' instructions, ideas not done yet).
It reads the database and writes files only. DIR is a new folder a round, `../.data/catalog/verify/<round>`.

**How the three help each other.** Proven books say who the author is → the author says which other books are theirs → a publisher's list
confirms both. Never in a circle: a book used to tell who the author is, is not then proven by that author.

1. **Choose** by readership; about 350 books a reader; an author with more than 300 is dealt in parts. Corrections may go on meanwhile: `decide` follows ids that moved.
2. **Export** `export --out DIR --authors FILE --parts N` (a file of person ids). Folders `aN` and `bN` hold the same books in another order,
   with planted strangers' books among them. `held.tsv` is everything we hold, also what the catalog leaves out.
3. **Read.** Two agents a part, each told only its own folder. Who is the author, whose is each book, what is wrong, what proves it.
   Reader A then lists the gaps. Each ends with `check` at 0 problems.
4. **Collect** `collect DIR`. A reader who passed a planted book: its other "ok" answers are read again before anything counts.
   Read the `SAME PERSON?` lines: did both take the same person for the page? If not, their agreement is none: id and reason into `DIR/aside.txt`, collect again.

   | Outcome | Means | Next |
   |---|---|---|
   | verified | both ok, and two source groups (records, or pages both readers opened), or a scanned title page | keep, with its proof |
   | checked_one_source | both ok, one group | internal only; waits for a publisher or another source |
   | fix | both name the same kind of fault | look at the proof, then a patch or decision |
   | not_this_author | both say someone else's | `split_person` or a credit patch |
   | look_closer, unclear | they differ, or cannot tell | a third look with the web; else park, with what is missing |

5. **Decide** `python -m boio_catalog.verify_apply decide DIR`: only what both readers say in the same words becomes a decision, the rest is parked.
   Read the list of merges, splits, titles and years before it is applied; it is short enough.
6. **Third look** `verify settle DIR --parts N [--main]` deals the disputed books with both answers to a third reader (`cN`, brief section 6);
   `collect` and `decide` again. Two against one counts, one alone never.
7. **Gaps.** Only for an author whose identity is clear. Reader B checks A's list: opens the page, looks again in `held.tsv`.
   `verify_apply gaps DIR` writes the proven ones for `purok add … --tag purok:verify-<round>`; `not proven` stays in the round's files.
   A printed bibliography is worth ten web lists: Buddhadeva Bose's (archive.org) gave 53 books at once.
8. **Sample.** Whoever runs the round reads 40 random passed books. Two or more wrong: find the cause, fix it, read the round again.
9. **Keep and apply.** `verify_apply store DIR` first (`ref.author_round`, `ref.work_round`: who read what, with which answer, so nothing is read twice).
   `verify_apply ready DIR` leaves out what you hold (patterns in `DIR/hold.txt`) and decisions on works that were separated since. Dump, `desk apply … --dry-run`, `desk apply … --who <round>`, `close_session.sh`, then look whether it did what was meant.

**Two kinds of page.** A well-known writer is one person: the work is roles, first years and doubles. A common name is many people: separate
them first, by subject, co-authors, a biography or the author's own list. Publisher or year alone does not separate two namesakes. What fits
nobody stays unclear.

**What is not verified by "verified":** the title, the person and their role. A first year is a fact of its own, with its own proof.

### Trial, 2026-12-27: 20 authors, 1,344 books

10 famous, 5 common names, 5 mid-size; files in `.data/catalog/verify/trial-1`.

- Verified 380, one source 555, fix 115, someone else's 99, look closer 91, unclear 104. Counting pages both readers named as a source group
  would lift about 90 from one source to verified.
- The old book-by-book mark (section 4): 58 of the books it had passed did not pass here (27 agreed faults, 8 a namesake's, 23 disputed or unclear).
  Such a book is a starting point, not a locked fact, until its author has been read.
- The four worst common names: 44 of 252 books passed. One page held 12 people.
- Gaps: 70 listed, 31 to add, 26 we already held, 13 not proven. Without the second reader 39 would have gone in wrongly or unproven.
  Some of the 31 have a Bangla title turned from English letters by ear: the printed title comes first (section 2, step 4).
- Own sample of 40 passed: no wrong author, title or role seen; one first year doubtful (a 2015 date on a volume that may be older).
- Cost: about 115,000 tokens an author, 1,700 a book, both readers and the gaps together; a part took a reader 5 to 16 minutes.

What was changed because of it:

| Seen | Changed |
|---|---|
| Planted cards had empty fields, their numbers led nowhere and `find` named the real writer: every reader knew them. **The trial's score on planted books proves nothing** | a stranger's whole card is used, its records leave the lookup list; readers may not open the tool's code |
| Readers' Wikipedia pages were not counted as a source | `proof` in the answer, counted when both name the group |
| Selections by several publishers, a namesake's correct card, an editor shown as author: each reader marked them their own way | a table of cases in the brief |
| A role stated only by a seventh record was hidden | all records shown, the later ones in short |
| `find` missed Bangla books held in a library's Latin letters (6 false gaps) | also compares consonants across scripts |
| Scanned title pages settled what no list could | the brief asks for them first on old books |

Selections (user, 2026-12-27): "best" or "selected" works under one general title by different publishers are entries of their own; the same
selection (same editor, or same contents) at another publisher is an edition: that needs a decision. The build keeps them apart by publisher (`is_publishers_choice`, text.py).

### Learnt in later rounds

| Seen | Rule |
|---|---|
| Readers opened hundreds of shop pages, one a second | 12 a reader, 5 seconds apart, stop at the first 429 or 403 |
| Planted books passed by readers whose `why` said "sources only" | such an "ok" says nothing was seen wrong, not that it is right; it is counted apart, and "verified" rests on the two source groups |
| Lists of gaps taken from a shop's author page | no source for gaps |
| Bangla titles made from Latin letters by ear | wait until a page prints them |
| Omnibus volumes and reprints with the reprint's year as first | the largest group of faults: a dated list by the author's Wikipedia page settles most |
| A common name: one reader took the poet, the other the philosopher, and every "not theirs" turned round | read who both mean before their answers count (`aside.txt`); such a page is split by people first, then read again |
| A year both readers "knew" | counts with a page only; one from memory goes to the third reader |
| A reader went around a 429 by another address of the same company | the refusal closes the whole service; facts got that way are taken out |
| A play named after the novel, a retelling named after the play | held back: a shared title would join them |
| A year for "সমগ্র ৫" of one publisher after a build had separated the publishers | `ready` leaves decisions on separated works to be placed by hand |
| The right author added beside the same name in Latin letters | a record that names them already keeps its own spelling |
| The web search allowance of a session ran out at the third batch | open pages directly; plan two batches a session, or give readers the author's list to begin with |
| A credit read from a "related books" block of a publisher's page | when several readers see one odd name on several books of one site, look for all records with that pair |
| One reader told two namesakes apart, the other did not: both came under one tag and would have stayed one person | the tag carries both readers' words |
| A list on Wikipedia in the author's own language (Coelho, Verne, Russell) gave sixty foreign titles as gaps | an original comes in only if it is popular or has a Bangla edition (D-095) |
| A shortened school reader agreed as "one work" with the novel | held: a retelling by another writer is a work of its own |
| The gate stopped a build for 11 moves nobody asked for: names no longer matched across scripts, two books apart that were one | accept what only came apart; a wrong separation is mended with a title patch in the second pass |
| An audit list without the people on each side misled the auditor | a sample shows the title, the people, the year and the publisher of both sides |
| Readers asked a company again after a refusal, by another address, in four rounds running, the brief notwithstanding | `verify_get` opens the pages and keeps the rule for them |
| "১৩ কি টু সাকসেস" was about to join The Law of Success, because an old mix-up had put one copy there | `ready` holds a merge that touches an entry a reader called mixed; what is right goes into `allow.txt` |
| First years were the weakest fact, and few open pages state them | `scans`: 41,000 scanned library books are matched to the cards by title and writer; readers open the title page and imprint. The list's own years are wrong too often (1929 for a writer born in 1930) and are not shown |
| 28 readers with 30 shop pages each shared one queue of 5 seconds a page: over an hour of waiting in a 22-minute round, and one reader passed 7 of 14 planted books unread | 12 pages a reader; look at the planted books by reader before trusting a part |
| A third of the scans open with blank leaves | `scans title` passes over them |
| The last steps woke or started 21 agents for little | `settle --main` deals only disputes on person, role or title to two third readers; two fresh agents check all gaps, in one list without foreign originals and lines that have neither year nor publisher |
| Both readers called a role by inference, neither saw a page | held: two guesses are not a proof |
| Planted books showed: the author's name always in its main spelling | they take a spelling from the author's own records |
| Wikimedia answered 403 to a nameless program | the agent name in the brief (D-069) |
| Both readers say "a reprint's year, the right one not found", each in their own words, and `decide` parks it (47 of one round) | when both name `first_year` and neither gives a year, `decide` clears it: no year is better than a wrong one |
| A round's own notes said the opposite of the brief about volumes | the round's file adds names and folders only; rules stay in the brief |
| An "importer: missing" book was held under a Latin title with a shop's remark ("Premer Golpo [HA]") | look the ISBN up first, then the title, then the title by sound |
| A book sold under a famous name: the right author came in, and the translator stood beside them as a second author | read each `set authors` line with two names before applying |
| One namesake became three pages, once for each wording of the readers' label | join the `split_person` lines of one person before applying |
| A page made of merged volumes showed a volume's title | set the title without the volume in the same batch |
| Planted books showed by a library's spelling of the name on an ISBN record | a record takes the spelling its own source uses |
| Two readers wrote outside the project: a path with a space, not quoted | the tools refuse a folder that does not exist |
| Volumes with one ISBN between them were joined as records of one edition, so `split_edition` alone cannot part them | `move_record` each record to its own book's edition; without a page of its own: `move_record` into nothing, then `split_edition` |
| Books of namesakes nobody could name were split off under one label, as if one person | one label a book when the person is not known |
| A missing book came with its writer spelled another way, and would have made a second page | read the preview for "NEW" before `place`, and spell the name as on the page |
| "Not the same person" was once recorded for want of proof and later blocked a proven join | record it only on proof that they differ; unproven stays open |

## 4b. Without the owner checking each step

The owner cannot read at this speed and should not have to (2026-12-27). What stands in for their eye:

| Risk | What holds it |
|---|---|
| a reader is careless | planted books; a reader who misses one is read again |
| two readers share a mistake | a passed book needs two source groups besides; 40 a round are read against their pages, not from memory |
| a fix is wrong | dry run, a change set with a number, `desk undo N`; a dump before each round |
| something moves that nobody asked for | nothing moves by itself: only a change set moves a book or a person, and it lists every row (`desk show N`) |
| errors creep back | each round also reads 20 books verified in earlier rounds; the error rate is written in the journal and compared |

**Decided without asking:** what both readers name alike and a page proves; splitting namesakes that a biography or the author's own list tells apart;
adding a missing book the second reader proved; parking everything unclear.
**Never decided on a guess:** no proof means parked, and the entry stays as it is.
**The owner is asked** (short, in plain words, with a proposal): the live site; a new kind of rule or source; removing books readers see in number;
a round that failed its sample twice; spending far above the last round.
**The owner gets** one short note a round: authors done, errors fixed, books added, error rate, what waits.

**Order.** The 1,432 authors with 20 or more books, most read first; then the 6,299 with 5 to 19. The 15,750 with 2 to 4 and the 43,333 with one book
are not worth a deep round each: the wide reading (WORKPLAN.md, D-117) looks at every book once, and only what it flags is read again. (Counts of 2026-12-27: 66,814 authors.)

## 4c. The original of a translation: the process

A book with only Bangla editions and no translator credit is taken for a Bangla original (`_original`, build.py), so a
translator credited as the author makes a foreign book look Bangla. `boio_catalog/originals.py`, briefs `original-reader.md` and
`original-author-reader.md`:

1. `candidates --out DIR`: books with a sign that they are translations, and listed books whose original is unknown.
2. **Marked Bangla:** `deal DIR --lang bn`, one card a book. **Unknown:** `deal-authors DIR`, one card a writer with their books: the
   language of a writer settles most of them. About one card in ten is a planted one with a known answer.
3. Two readers a part, who do not see each other. `collect`, `collect-authors`. Only what both say is used, never a `low`.
4. **Language:** agreement is enough. **Original title:** agreement and a record (Open Library, Wikidata, a held copy). **Translator
   credited as the author:** agreement and a record, or both `high`; the original writer and the translator are patched on the record, and
   the book joins the held work when exactly one fits. Volumes are left for a person.
5. A book in English whose title a shop typed in Bangla letters gets the language on the record (`lang`), not an original.
6. Books an author round has read are locked: only an empty original may be filled.

Learnt: do not match by sound to a person who has a Latin name (Jan Yager came out as Jane Igharo).
Holy books and their commentaries, volumes of a set, and "the X-Files" kind of tie-in stay with a person.

A decision on a book that is joined to another in the same build shows one build later.

## 4d. Taking in books from abroad in bulk (D-114, D-116)

Everything comes from the local Open Library dump (`.data/catalog/openlibrary/dump-DATE`), never its search or cover API: it asks not to
be used for bulk work. `ol_local index DUMP` makes `ol.sqlite` (works with 5+ readers); `ol_local authors DUMP SCORED` makes
`ol-authors.sqlite` (every work of the popular and known writers). What was decided on a work stays in `ref.ol_work`, so none is read twice.

1. **How known is the writer?** `author_score` counts five things: Bangla editions, Bangla shops, Wikipedia languages, page views
   (`views_en`: opens of the English page in 60 days; empty = no page or not asked), Open Library readers. Strong on two, or on one with
   something on two more: `popular`. Strong on one, or something on two: `known`. The rest: `other`.
2. **Which books?** 100+ readers, or by a popular or known writer when something vouches for the record (`ol_import.vouched`): two real
   publishers with an ISBN, or one and a library's record; with 5+ readers one of these is enough. The number of editions is no test: a
   good book may have one (Magic of the Lost Story, 64 readers).
   Read by 2026-12-31: everything with a reader. With none, only what lasted (`lasted`: printed over ten years, by three houses, or before 1950) and whose writer
   has at most 60 such leftovers: 3,285 lines, 40% kept. The other 28,000 are not read: a sample kept one in six, hardly any of them known.
3. **Out by rule:** textbooks, guides, omnibuses, volumes, institutions as writers, no English edition, the same title or ISBN as another
   record of the writer. **Held already:** number, title and writer, or title under the writer's Bangla name.
4. **A reader** reads every line (`ol_import select … deal`, `briefs/ol-reader.md`, about 460 a reader) and writes the exceptions. A book
   without evidence and with under 50 readers gets two. What a reader does not know stays out as `unsure`.
5. **Before the load**, tie each line to the writer we hold: compare `author_ol` with the persons in `scored.json`. Skipped once, a build
   would have split Kazantzakis. This step also finds books held in Bangla that the reader could not see (Gorky's মা).
   A namesake told apart (`N`) gets a tag, or the page they have already: look, `tie` does not. Then a second reader sees the books of writers who do not (only)
   write in English, with all we hold of them: held under a Bangla title, never in English, wrong first language (40 of 2,000 lines).
6. **A random 40** go to a separate reader (`briefs/ol-sample.md`). Two or more wrong stop the load: fix the cause in the whole file, then 40 others.
7. A tag a wave, `purok add`, `ol_import record`, `clean run`, `core_import place`, `close_session.sh`; then see that every line landed on the right person
   (two pages for one writer, a co-writer's page, a spelling nobody knows shown as the name), and mend it with `desk apply`.
8. **Ebooks and audiobooks** of these books (D-115): `ol_formats scan`, `assemble`, `purok add --tag purok:ol-formats`, `clean run`, `core_import place`: each line goes to the book it names (`edition_of`); a dry run that says `new` for them is a fault.
9. **Covers:** `covers ol --minutes N` copies them from the bulk files on archive.org, gently, over days. Square ones are kept. Wide ones wait
   for a look (`covers.LANDSCAPE`): of 94, 41 were covers and the rest photos. Beside `close_session.sh`
   always with `--no-apply` (then `covers apply`): its closing refresh locks the search view, and on 2026-12-28 stopped a series step.
   **Rokomari covers** (any import that brings some): `covers mirror` copies them and takes the watermark off in the same step. In a worktree set
   `COVER_DIR` to the main checkout's `.data/covers`; the other cover folders are found beside it. Then look at the new lines of
   `covers_recovered/_to_check.csv` and at random covers (`COVER-MARKS.md`: the whole method, and what to do about a new kind of mark). While the database is busy, `covers treat --ahead` does the slow part first and writes only files.

## 5. Making a book rich

In order of worth to a reader: about · genre · first year · original title and language · series and place in it · contents · awards ·
cover · quotes and trivia. Fill from sources with a name; texts are written fresh.

**About texts** (RULES.md "Author profiles and AI summaries"):
- 2–3 plain sentences, Bangla and English, from a list of facts. Fiction: the premise, never the ending. No praise.
- Facts come from Wikipedia, Wikidata, Open Library, or from two blind readers who both state them with high confidence.
  For an author, also from the author page of one of their publishers (RULES.md "Publisher author pages").
  For a book, also from the shop's description of it (RULES.md "Shop descriptions", 6b below).
- Never copied or closely reworded from Rokomari, a publisher or Wikipedia.
- An independent checker sees only facts and text. Then a random 30 are read: one wrong fact stops the load.
- When nothing is known for sure, the book gets no text.

## 6. Working safely

- Raw first, then `clean run`, then `core_import place`, then corrections. Dump the database before a round. Nothing heavy beside it.
- Only one session or agent writes decisions at a time. Others read, and write files in a folder of their own.
- Two readers are only two if neither can see the other: separate folders, separate scratch files, no shared answers.
- Dry run, read it, then apply. Everything has a tag or a run number, and the way to undo it is written in the journal.
- **Corrections** go through `desk apply FILE.jsonl --who <round>`, dry run first. They show at once, readers' shelves and reviews move along, and
  `desk undo N` puts everything back exactly. It refuses when a later change rests on that one, and names it: undo that first.
- `desk intake` takes in what staff changed in the app and what came with `snapshot pull`. Run it before a round.
- `close_session.sh` does once what need not happen a page at a time: addresses, categories, shown titles, search. Stopped halfway, run it again: it goes on
  with the step that failed.
- Say what was not done, what failed and what is uncertain. A number in a report is one that was counted.

## 6a. One writer under two spellings: the process

The scorer finds the pairs, readers decide, the web settles what the records cannot, a person says yes. Rules: RULES.md
"Near-misspelt names" (D-099). All steps are `python -m boio_catalog name-score …`; none of them writes to the database.

1. **Before.** Nobody else correcting. After merges and splits start again from `people`: ids and books have moved.
2. **Score.** `people`, `pairs`, `train`. Never tune the scorer on pairs that were read to test it.
3. **Deal.** `queue --backed --folder queue-N`. Records that chain together are one card. Only groups with something besides the
   name: reading the rest costs much and may join nobody. Pairs we already know are two people are hidden among them (controls),
   never alone in a file.
4. **Read.** Two readers per part, each in a folder of their own, in an order of their own. They see no score and are not told about
   the controls. An answer names who is the same, who is unsure, and which record already mixes several people.
5. **Collect.** `collect` compares the two and sorts what both call the same:
   - `ready`: a shared book, ISBN, original title, Wikidata item or life years stands behind it;
   - `likely`: only a publisher, a colleague, or a rare name with the same kind of book. **Not joined**: a name alone never joins;
   - `bodies`: organisations and yearly events, not writers. The 8th and the 9th exhibition are two;
   - held back: a group that does not fit together (A = B, B = C, not A = C), a mixed record, a past decision, a contradiction.
6. **Gate.** Read every control a reader joined, after each wave, before the next. The fault may be the reader's, the old decision's,
   or the question's. Wave 1 (2026-12-25): both readers joined 3 of 40: a rare pen name with "both poetry" (readers), a decision
   about a record since repaired, an exhibition. Readers join too easily on rare names; that is why `likely` is kept apart.
7. **Web check** for what stays unclear, rare names first. "Same" or "different" needs a page that ties the person to the books, and
   the link is kept. Nothing found = unclear. A common name is rarely settled this way
   (7 of 69 settled, 2026-12-25). A shop's author page without a biography is no proof: shops merge namesakes too.
8. **Third reading.** `third` deals: one sceptical reader goes through all that both called the same, `ready` and `likely`, sees how many people hold the
   name and how small the shared publisher is, and must name the link BESIDES the name. Hidden among them: known pairs of two people, and
   **decoys** (a real card whose second half carries a stranger's books). What a link is worth is what it does on the decoys. 2026-12-25,
   179 decoys: "same subject" and "same book" signed 2 each, "colleague" 0, "known author" 14, "same publisher" 29, only the name 43.
9. **Join list.** `joins` applies `LINK_HOLDERS`: a book, colleague, life years or narrow subject for a name up to five people hold; a known
   author up to three; a publisher only under 100 writers and for a name two hold. A link of "none" never joins. A reader's word of a stray
   or mixed record holds the pair. A whole writer is held when any two of their records were called two people.
10. **Last look.** Fresh readers with the web try to break a random 100. Two or more wrong: find the cause, fix it, draw another 100.
    What they cannot prove goes to `held.jsonl`. 2026-12-25: 0 wrong, 11 not proven.
11. **Apply,** with the owner's yes for this run: `desk apply joins.jsonl --who <round> --dry-run`, read it, apply. It shows at once; `desk undo` takes it back.
12. **Web for the rest** (`wanting.jsonl`), a few searchers at a time: a page with a biography beside books of both sides joins; a shop's
    list without one does not. 2026-12-25: 20 of 100, then under a stricter rule 5 of 143:
    dear for what it gives, and a session has 1,000 searches. Best kept for writers with many readers.
13. **Mistakes met on the way** (books on the wrong writer, mixed records) go on a list of their own: they are fixed before that
    writer is joined to anyone.

## 6b. Abouts from shop descriptions: the process

Rules: RULES.md "Shop descriptions" (D-101). Commands: `python -m boio_catalog shop-abouts …`, from `catalog/`. DIR is a new folder a
round, under `.data/`. `stats` says where things stand: pages held, texts waiting, verdicts, works still without an About.

1. **Fetch** `fetch --limit N`: most popular first, 5 seconds a page (720 an hour), in the background. It never asks for a page twice, so
   it can be stopped and started. When it stops on a 429 or 403: leave the site alone, tell the user, do not try another way.
2. **Deal** `deal DIR --writers N` (about 60 texts a writer; `--limit` for a smaller round). It adds planted texts of other books.
3. **Write.** One agent a folder `wN`, brief `briefs/shop-about-writer.md`. Each ends with `check DIR wN` at 0 problems.
4. **Collect** `collect DIR --checkers N` (about 60 texts a checker): scores the planted texts, checks every quote, deals to `cN`.
   A planted text that was written up: find out why before going on, and read that writer's texts again.
5. **Check.** One agent a folder `cN`, brief `briefs/shop-about-checker.md`. A checker never wrote in the same round.
6. **Read** `sample DIR`: 30 at random against their quotes, by whoever runs the round. One wrong fact stops the load: find its siblings first.
7. **Load** `finish DIR --tag ai:enrich-N` (a new tag a round), then `enrich apply`, then refresh serving (`build.refresh_serving`). Undo: `enrich revoke --tag`.

First round (2026-12-26): of 1,000 pages 46% had a text; of those, 64% gave an About.

## 7. Keeping it up

| When | What |
|---|---|
| each session | staff notes and reader reports, the review queue, new NANL records and publishers' sites |
| each load | the sample gate, study material read by title, magazines and bundles taken out |
| each import | counts before and after, 30 random placements read, the questions in `desk.task` answered |
| each week | the next 1,000 books read by two readers; 30 earlier actions read again |
| each month | sources asked again for what they lacked; disputed and unsourced facts, most popular first |

## Where the rest is

`RULES.md` (pipeline rules) · `README.md` (commands, tables) · `../docs/13-reference-registry.md` (`ref.*`) ·
`../docs/12-clean-sources.md` (sources, licences) · `../docs/01-decisions.md` (why) · skill `catalog-curation` (a queue session).
