# When two records are one book

For anybody who joins or splits books, or changes what the importer and the cleaner do. How a correction is made: [overview](overview.md).
People: [people](people.md). Publishers: [publishers](publishers.md). Volumes: [series](series.md).

## Principles

1. **A missed join is better than a wrong one.** A double is untidy. A wrong join puts readers' reviews on the wrong book.
2. **Two kinds of evidence, always:** the title and a person. One shared ISBN can join editions; alone it never joins two people with different names.
3. **Unsure becomes a question** (`desk.task`), never a change.
4. **People win over rules,** and what a person kept apart stays apart.
5. **Ids and addresses never change.** A join leaves a redirect.
6. **Sources are never edited,** and pages never name the source of a fact, except the credit of a text.

## Merging works

| Evidence | One book? |
|---|---|
| The same title (`title_key`) and a shared author | yes |
| A title many writers use (কবিতা সমগ্র, রচনাবলী, শ্রেষ্ঠ গল্প) | only with the same **first** author; selections by different publishers are entries of their own (below) |
| The same Open Library work | yes, except adaptations; the title or a name must agree |
| The titles sound alike, and a shared author | only when one title is in Latin script. Two Bangla titles never join by sound. Short titles do not count, nor a sound that two different English titles share (Microeconomics, Macroeconomics) |
| A Latin title spelled like a Bangla one, vowels included (Mayurakshi = ময়ূরাক্ষী) | yes, when that author has one of each |
| A library-romanised title that converts to the Bangla one (Acenā mānusha = অচেনা মানুষ) | yes, with the same first author; never for a general title |
| A Wikidata item | yes, when the title agrees with the item's label and an author matches |
| "MAIN : SUB" where SUB only repeats MAIN (1984 : Nineteen Eighty-Four · দেয়াল : Deyal · … পেপারব্যাক) | the same as MAIN. A real subtitle never counts |
| A title that only adds a series tag (গ্যাংটকে গন্ডগোল ( ফেলুদা সিরিজ ৫ )) | the same as the book's own title. Never an unnamed "(Series 2)" or a volume |
| A translation in any language | an edition of the original; two Bangla translations of one book are one book |

`title_key` ignores spaces, articles, edition and binding labels, ": A Novel" and "(উপন্যাস)", and folds ী/ি, ূ/ু, ঙ/ং, ণ/ন, শ/ষ/স. The app and the pipeline use the same SQL function.
Volume words stay in it.

**Stay apart, always:**

- **Volumes:** ১ম খণ্ড is not ২য় খণ্ড ([series](series.md)).
- **Adaptations:** graphic novel, comic, abridged, young readers, play or screen version. Linked to the original with `work_relation` when exactly one fits. A shortened school reader is an adaptation, and so is a play that carries the novel's name.
- **Collections** (সমগ্র, রচনাবলী, অমনিবাস, সংকলন): a book with ratings of its own. What it contains comes from Wikidata, a series list, a publisher, a librarian, or two readers who agree; never from a title.
- **Selections** (নির্বাচিত, শ্রেষ্ঠ) by two publishers, unless the editor, contents, ISBN or page count show that it is the same choice.

**Clues that it is a translation with the translator as author:** the book is small and only Bangla, names no translator, its title is a known foreign book's, and its author is a
translator of that book. Then the credit becomes a translator credit and the book joins (`translator_credit`). Only the person who sounds like the translator moves; a real co-author stays.
The book it joins must itself be a known translation: its original language is known and not Bangla, and it credits a real translator or has two translated editions.
Exactly one such book fits, and the title has six letters or more (one word: eight). Never onto a selection, an anthology or a general title. Otherwise it is a question. The process for many: [translations](translations.md).

**Registry submitter as author:** the registry sometimes carries the name of whoever applied. One person as sole author of famous titles by several real writers, with no book of
their own that stands, is such a name: drop the credit.

## Editions and ISBNs

- **One ISBN, two titles:** split. The registry's record keeps the ISBN, the others hold it as `claimed`. Without a registry record nobody keeps it: all hold it as claimed, and a scan offers them all. Publishers reuse ISBNs, so an owner is never guessed.
- Year, format, edition words and publisher do not split one ISBN: a reprint keeps its number. Where publishers differ the registry's wins.
- It is worth a question only when the two could still be one book: a person on both, a title that is the other's person, or titles partly alike in any script.
- **Years that say nothing** are no year (`believable_year`): Rokomari's 1820, 1899, 1900 and 1905, Open Library's 1900 (typed when unknown), a year after next year, and an ISBN registration before 1967 (often a birth year). An unknown year is better than a wrong one.
- The registry's year and price belong to the registration; the other sources' win for publication. Its price is a list price and the only one we show.
- **A record without an ISBN** joins an edition with the same title and publisher only when a credited person agrees too; without one, only when the title is not general and the years match (the same year; within one when one side names nobody). Else a question. Title and publisher alone joined different writers' books of one series.
- The source order for a field is registry, Open Library, Rokomari, then `purok`.

### Registry ISBN correction

A record without an ISBN of its own (or with a wrong one) goes to the registry's edition of its book when all of this holds. Nothing does it by itself: `move_record` the record to that edition.

- the same Bangla title, a compatible author, and the same publisher by name or by a proven alias;
- exactly one registry edition fits, or exactly one whose ISBN is one digit or one swap away;
- that registry ISBN is not already listed by a shop as another title;
- it is not dated two or more years before the registry's edition: that is an earlier edition;
- without an ISBN, or when nobody knows whose block the claimed one is in: the two years are at most one apart;
- a claimed ISBN is shown to be wrong: registered to another book, or in another publisher's block. In the publisher's own block and unregistered it may be another printing's: keep apart.

The wrong number stays as claimed, so a scan still finds the book.

## Cleaning a record

Done once per record by `clean run`, for every source (`catalog/boio_catalog/text.py`, `records.clean_record`). Credits that are no person: [people](people.md) "Who is no person".

- **Names are split** at commas, `;`, `&`, and, ও, এবং, not inside brackets. A pen-name note goes: "সমরেশ বসু (ছদ্মনাম- কালকূট)" is সমরেশ বসু.
- **Role words in a credit** split it: Author, Editor, Translator, লেখক, অনুবাদ, সম্পাদনা … Illustrators and cover artists are not credited. Only whole words count: a Bangla colon also shortens ("মো:", "ডা:").
- **One person as author and translator,** in any source: the translator credit goes (Hemingway on The Old Man and the Sea). The edition is still a translation, its translator unknown. Not when a page shows that the author translated it. "Jules Verne Translated by Kamrul Huda": the second is the translator.
- **Memorial volumes** (X স্মারকগ্রন্থ, সম্মাননা গ্রন্থ): the person in the author field is the editor; X is no author.
- **Impossible letters** are set right (a vowel sign typed twice, ৌ as ে + ী, চট্র for চট্ট). A sign with two readings is left for a patch.
- **The original title of a Bangla book** that only repeats the shown title, misspelt or with a series tag, is dropped.

### Sales words in a title

A shop's prize or bestseller bracket at the end ("(রবীন্দ্র পুরস্কারপ্রাপ্ত)", "… award winning authors books") comes off. A bracket that names a volume, a series or an edition stays.

A change to the cleaning code makes `clean run` tidy every source again. Read 30 random differences before applying.
