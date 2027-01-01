# Checking authors and their books

For anybody who plans or runs a round of checking. The steps and commands: `catalog/briefs/author-round.md`. The readers' own brief: `catalog/briefs/author-verifier.md`.
What comes next: [work plan](work-plan.md).

## When is a fact true?

Count **independent groups**, not sites. A group is who wrote the record, not the site it came through.

| Group | Sources |
|---|---|
| library | national ISBN registry (NANL), Open Library, Digital Library of India |
| trade | Rokomari |
| publisher | publishers' own sites and records |
| wikimedia | Wikidata, Wikipedia, Wikisource |
| staff | a person with the book in hand |
| ai | what a model knows, without a document |

| Status | Means | Do |
|---|---|---|
| confirmed | two groups say it | show it |
| single | one group says it | show it, look for a second |
| disputed | groups say different things | find out why first |
| unsourced | shown, but no source recorded | find one or drop it |

- **A model's knowledge never confirms.** It finds errors and chooses between sources.
- **Who wins a dispute:** the title page, then the author's or publisher's own record, a library, Wikidata with a reference, a shop. For original title, language and first year: Wikidata and libraries before any shop.
- **Look for the cause in this order:** the translator stands as the author; one person under two spellings; an institution or editor as the author; two books with one title.
- A quote that is not in the stored source is no quote. Years are Gregorian; a বঙ্গাব্দ year is turned only when the source says it is one.

**Verified** means title, person and role: two blind readers, or one staff check, found nothing wrong in the facts as they stand, **and** two groups say so (`ref.book_verified`).
In an author round a scanned title page that both readers opened also does, without a second group: it is the book itself. A first year is a fact of its own with its own proof.
When a shown fact changes, the mark lapses. It is internal: no page shows it ([decisions](../decisions.md) K3).

## Why author by author

A name can be right and the person wrong. A book read alone cannot show that; an author's whole page can.
Proven books say who the author is → the author says which other books are theirs → a publisher's or library's list confirms. **Never in a circle:** a book used to tell who the author is, is not then proven by that author.

**Two kinds of page.** A well-known writer is one person: the work is roles, first years and doubles. A common name is many people: separate them first, by subject, co-authors, a biography or the author's own list. Publisher or year alone separates nobody. What fits nobody stays unclear.

## How a round works

1. **Choose** the most read writers nobody has checked (`ref.author_round`), about 350 books a part.
2. **Two readers a part** work on the same books in another order, without each other's answers, with strangers' books planted among them. Reader A also lists missing books.
3. **Compare** what they said:

   | Outcome | Means | Next |
   |---|---|---|
   | verified | both ok, and two groups or a title page | keep, with its proof |
   | checked_one_source | both ok, one group | waits for another source |
   | fix | both name the same fault | look at the proof, correct |
   | not_this_author | both say somebody else's | split or correct the credit |
   | look_closer, unclear | they differ, or cannot tell | a third reader with the web, else parked with what is missing |

   Two against one counts. One alone never does.
4. **Decide.** Only what both say in the same words becomes a correction. Read every line before it is applied.
5. **Missing books** only for an author whose identity is clear; a fresh reader opens the proof and looks again in what we hold. An original in another language comes in only if it is popular or has a Bangla edition.
6. **Read 40 passed books** at random against their pages. Two or more wrong: find the cause and read the round again.
7. **Store first** (`verify_apply store`: who read what, with which answer), then correct, then close the session.

Selections by different publishers under one general title ("শ্রেষ্ঠ গল্প") are books of their own; the same selection (editor or contents) at another house is an edition.

**What stands in for the owner's eye:** planted books; two groups besides two readers; the sample of 40; the dry run and `desk undo`; a dump before the round; and 20 books from earlier rounds read again in each round, with the error rate in the journal.

**Decided without asking:** what both readers name alike and a page proves, splitting namesakes that a biography tells apart, adding a proven missing book, parking the rest.
**Ask the owner** in plain words, with a proposal: the live site, a new kind of rule or source, removing books readers see in number, a round whose sample failed twice, a cost far above the last round. Nothing is decided on a guess.

Deep rounds cost about ten times a wide reading. They are for writers with many books and many readers; writers with one to four books are looked at once in the wide reading.

## Learnt

**Readers and pages**

- At most 12 pages a reader, 5 seconds apart, through `verify_get`. The first 429 or 403 closes the whole company for everybody, under every address; facts got by going around it are taken out. Copy `refused.txt` into each round.
- An "ok" that rests on "sources only" says that nothing was seen wrong, not that it is right.
- Look at planted books **by reader** before trusting a part. A planted card must look real: a whole card, a name as its own source spells it. A test that readers can recognise proves nothing.
- Compare first **who** both readers took the person for. If they differ, none of their answers count (`aside.txt`); split the page, then read it again.
- Paths with a space are quoted; tools refuse a folder that does not exist. The round's file adds names and folders only; rules stay in the brief.
- No source for missing books: a shop's author page, or a credit in a "related books" block. When several readers see one odd name on several books of one site, look for all records with that pair.

**Facts**

- **First years are the weakest fact.** Omnibuses and reprints with the reprint's year are the largest group of faults. A dated list on the author's Wikipedia page settles most; a scanned title page settles the rest (`scans`, which passes over blank leaves; the scan list's own years are not used).
- A year both "knew" counts only with a page. When both say the year is a reprint's and neither has the right one, it is cleared: no year is better than a wrong one.
- A role both inferred and nobody saw is held: two guesses are no proof.
- A printed bibliography is worth ten lists on the web.
- A Bangla title made from English letters by ear waits until a page prints it.
- A "missing" book is often held under a Latin title with a shop's remark: look up the ISBN, then the title, then its sound.

**Corrections**

- A play named after a novel, or a retelling named after the play, is held: a shared title would join them. A shortened school reader by another writer is a work of its own.
- A merge that touches a page a reader called mixed is held. So is one with a decision on works that were separated since.
- A book sold under a famous name: when the right author comes in, see that the translator does not stay beside them as a second author. Read each line that sets two authors.
- One namesake becomes three pages when the readers' label differs in wording: join those `split_person` lines first. Books of people nobody can name get a label each.
- A page made of merged volumes may show a volume's title: set it in the same batch.
- Volumes that share one ISBN: `move_record` each record, then `split_edition`.
- Before `place`, read the preview for "NEW": a writer spelled another way would get a second page.
- "Not the same person" is recorded only on proof that they differ; for want of proof it later blocks a right join.

## One writer under two spellings

The scorer finds pairs, readers decide, the web settles some, the owner says yes to the run. Rules: [people](people.md) "Near-misspelt names". Steps are `name-score …`; they only read.

1. Nobody else correcting. After merges and splits start again from `people`.
2. `people`, `pairs`, `train`. Never tune on pairs that were read to test it. Test on people and namesake families it has not seen: one wrong join there fails it.
3. `queue --backed --folder queue-N`: groups with something besides the name. Pairs known to be two people are hidden among them.
4. Two readers a part. They see no score, and are not told of the hidden pairs.
5. `collect` sorts what both call the same: **ready** (a shared book, ISBN, original, Wikidata item or life years), **likely** (publisher, colleague or a rare name: not joined), **bodies** (organisations; the 8th and 9th exhibition are two), and what does not fit together.
6. After each wave read every hidden pair that was joined, before the next. Readers join too easily on rare names.
7. `third`: one sceptical reader must name the link **besides** the name. Decoys with a stranger's books measure what a link is worth: subject and shared book are strong, "known author" weak, a shared publisher weaker, the name alone worthless.
8. `joins` applies the limits (`LINK_HOLDERS`): a book, colleague, life years or narrow subject for a name up to five people hold; a known author up to three; a publisher only under 100 writers, for a name two hold. A writer with any pair called two people is held whole.
9. Fresh readers with the web try to break 100 at random. Two or more wrong: find the cause, draw another 100. What they cannot prove is held.
10. `desk apply … --dry-run`, read it, apply.

On the web, "same" and "different" need a page that ties the person to the books; a shop's author page without a biography proves nothing. It settles few and costs much: keep it for writers with many readers.
