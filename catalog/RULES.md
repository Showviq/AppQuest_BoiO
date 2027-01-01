# Catalog rules

How the work is done, from intake to our own database: [`CATALOGING.md`](CATALOGING.md). These are the rules to follow when changing how the catalog merges, splits, lists or hides works. [`README.md`](README.md) explains how each rule is implemented. [`docs/07-catalog-plan.md`](../docs/07-catalog-plan.md) is the plan.

## What is a catalog entry

A catalog entry (`catalog.work`) is **one original work**: a novel, a poem collection the author or a publisher put out as one book, a textbook. Its editions, translations and reprints are editions of it. A store's bundle or a product is not a work.

| Record | Rule |
|---|---|
| **Retail bundle** (a store's combo of separate books): Rokomari publisher "রকমারি কালেকশন", a price list in the record (`No.` = "Current Price", `01`, `02` …, 2+ items), or a title saying "(রকমারি কালেকশন)" / রকমারি প্যাকেজ / কম্বো. Without an ISBN also: কম্বো, combo, বান্ডেল, bundle (not "bundle of"), "৪টি বই", সকল/সব বই, বই সমূহ, বইয়ের সেট/কালেকশন/প্যাকেজ, খণ্ডের সেট, "set of N", "N books set" (`text.bundle_marker`, `text.rokomari_flags`) | **excluded**: no `work`, `edition`, slug or serving row. With an ISBN it goes to `catalog.bundle` (below) |
| **Not a book** (`text.is_non_book_product`): a Rokomari product with no Publisher, Author, Translator, Editor and no ISBN (stickers, notebooks, pens, T-shirts, attar, routers …); any record credited to a seller of products only (Sports World: jerseys, balls, boots; Games World: console games; Matador Group: pens); and, without an ISBN, a CD / DVD sold on its own ("(Video CD)", "-সিডি", "(ডিভিডি)", the "Multimedia CD/DVD" category; not a book that comes with one: সিডিসহ, with CD, বই ও সিডি), a sticker sheet (not "স্টিকারসহ"), or stationery filed under "Stationary" (খাতা, নোট বুক, flashcards, puzzles, charts, dominoes, learning pens) | **excluded**, counted only |
| **Periodical** (a magazine issue; `text.entry_kind`): a Rokomari magazine category, no ISBN, Rokomari only; or, from any source and with an ISBN too (the registry gives journals ISBNs), a title naming an issue (`text.is_periodical_title`): a volume and an issue number (৫ম বর্ষ, ৫ম সংখ্যা · বর্ষ ৯ সংখ্যা ১ · Vol. 16 No. 2), a festival issue (ঈদ, শারদীয়, পূজা/পুজো, বৈশাখী সংখ্যা), or বিশেষ সংখ্যা with a year; সংখ্যা ends the word (বিশেষ সংখ্যার অভিসন্দর্ভ is a book); never an academic work (an exam guide's বিশেষ সংখ্যা stays academic). Measured 2026-12-13: 53 listed works newly periodical, all 53 read, 0 wrong (রোকেয়া পাঠ ৫ম বর্ষ, ৫ম সংখ্যা; সমকাল : ঈদ সংখ্যা ২০১২; Bangladesh Journal of Law : Vol. 16 No. 2) | a work with `kind = 'periodical'`, always `unlisted`; never a member of a series, list or omnibus |
| **Not backed** (no second source: see "Backed" under Visibility) | **excluded** after the build: no `work`, `edition`, page or serving row; people and publishers left with nothing go too; `raw.*` and ids kept, so it returns once backed |
| everything else | a work (`kind` single / collection / part) |

- Raw records are never edited: exclusion happens in build `extract`, and the counts are printed (`extract: … excluded {bundle, non_book, bundle with an ISBN}`) and stored in the `build:` stats.
- A bundle word on a book **with** an ISBN does not exclude it: a publisher's box set with its own ISBN (International Bestselling English Classics – Combo Set of 4 Books) is a `collection`. Only the store's own markers (রকমারি কালেকশন, a price list) exclude a record that has an ISBN.
- Bare প্যাকেজ / package / কালেকশন are not markers (আমলী প্যাকেজ, ফোটন কালেকশন are books).
- **`catalog.bundle` (source, source_id, isbn13, title, authors, contains_work_ids)**: one row per excluded bundle ISBN, so an ISBN scan can still help. `contains_work_ids` is filled when the parts are identifiable (`series.bundle_links`): the title without the store words reads as a volume range (মিসির আলি অমনিবাস (১ম-৩য় খণ্ড) → অমনিবাস-১, -২, -৩), or as exactly one work's title; always with a shared author and exactly one candidate per part. Otherwise it stays empty. Never guessed from a title alone.
- **Works that disappear** (a bundle or product that was a work in an earlier build): there is no work to redirect to, so no redirect is written. Their `key_map` rows stay (ids never change if the record comes back); the app returns **404** for their id and slug. A bundle's parts are offered through `catalog.bundle` by ISBN scan only.

## What we take in (D-095, D-114)

| Tier | Books | Which ones |
|---|---|---|
| 1 | Bangla originals | all that are backed ("Backed") |
| 2 | Foreign books with a Bangla translation | all that are backed; the original title and language are wanted facts |
| 3 | English originals without a Bangla edition | popular ones, and the other works of a writer with a popular one |
| 4 | Books of other languages with an English translation, no Bangla edition | the same |

**Popular** (tiers 3 and 4) = 100 or more readers at Open Library, or any two of: several editions in Open Library, articles
in several Wikipedias, a major award, an author readers here already know (their books are held in Bangla).

**The other works of such a writer** come in with 3 or more editions and 5 or more readers at Open Library (without a floor the
list is mostly reprints, excerpts and misfiled records). No limit per author. Left out in both cases: box sets and omnibuses,
later selections, study guides, adaptations, single stories, course books.

**No Bangla edition found** (marker `Boi-O: no Bangla edition found` in `book_search.subjects`, `sql/002_serving.sql` CTE `nb`): a
listed work with a known original language other than Bangla, no Bangla letter in its title, and no edition that is `lang = 'bn'` or
has a Bangla title. Left unmarked while a main author has a Bangla translation whose original title is unknown: that one may be this
book. Computed at each build, never stored by hand.

**What we list (D-121).** A person picks a book's **type**; where it shows and what readers can do follow from it ("Book types"). The question: do
people choose to read it, must they study it, or do they look something up in it? The topic decides nothing: learning to code is a book, a
database course is study. Which type, with examples: `briefs/type-reader.md`.

| Book | Scripture | Study | Reference | Report, magazine issue | Left out |
|---|---|---|---|---|---|
| whatever people choose to read: fiction, history, religion, popular science, technology, health, business, law for general readers, language learning | the sacred text or a plain translation, any faith | university textbooks, professional manuals, law with commentary, job tests, IELTS | dictionaries, encyclopedias, atlases | reports, surveys, bare law texts, single issues | school books and their guides, admission guides, a coaching centre's course books, registers, calendars, colouring books, bundles |

- **When two types fit, the more open one:** book before study. Not for scripture: the full text with short notes is that text ("Scripture").
- **Left out** = no page (`core.thing.status = 'withheld'` with the reason), so the importer knows it and does not bring it back:
  a new record of the book goes on it and shows nowhere. Refused for a book that readers have.
- **In a correction file:** `{"action": "type", "id": …, "type": "study"}` (the codes of `briefs/type-reader.md`; `"quiet": true` beside it keeps a book out
  of Discover) and `{"action": "leave_out", "id": …, "why": "school"}` (school, coaching, form). Any other word is refused, and so is `unlist` or `hide` without a `reason`: a type says why by itself, hiding does not.
- **Not in Discover**, a switch on one book: a promised cure, erotica, an explicit romance, a dispute. Found by search and on its author's page.
  Erotica is a book whose main point is sex. Judge it by the writer too: *Bared to You* and *Priest* do not say it in the title. An explicit romance is
  one whose writer or series is known for open sex scenes, "dark romance" included (Ana Huang, Rina Kent). A milder romance, a literary novel, sex education,
  health, history and art stay in Discover.
- **A writer we cannot match.** Try other spellings first (Bangla variants, Latin spellings, sound, pen names, short forms).
  Still unknown: a writer with 3 or more distinct works, or a known identity (Wikidata, library), enters with those works
  under one spelling. A writer with one or two works and no known identity waits for a second source.
- **Before a load:** titles read for study material; checked against what we hold by title and author; a random 40 read by
  someone other than the one who made the list. More than one wrong stops the load until the cause is fixed.

## Principles

1. **A missed merge is better than a wrong one.** A duplicate is untidy. A wrong merge puts readers' reviews on the wrong book and is hard to undo.
2. **Two kinds of evidence, always.** Works merge only on **title evidence + author evidence**. One shared ISBN can join editions; it never joins two people with different names on its own.
3. **Uncertain goes to `catalog.review_queue`**, never into the catalog.
4. **People win.** Overrides, and later librarian and publisher edits, are re-applied after every build.
5. **IDs and slugs never change.** Merges create redirects. Any rule change must keep `key_map`, `redirect` and `slug` consistent.
6. **Raw is never edited.** Fix things in the rules or in overrides.
7. **Sources stay private.** Pages never name the source of a fact, except a description's credit and the Rokomari price link.

## Editions and ISBNs

- **One ISBN, titles disagree** → split (`titles_agree`). NANL keeps the ISBN; the others keep it only as `isbn_claimed`. With **no NANL record** in the group nobody keeps it: every record holds it only as `isbn_claimed` (no edition shows it; an ISBN scan offers them all). Conflicted ISBNs are removed, never guessed back onto one side (decided 2026-12-12: 3,111 of the 4,778 unowned ISBNs sit on one publisher's different books, so no evidence can pick an owner); an owner comes back only through the registry correction below or a later NANL record. A split is an `isbn_conflict` item only when the two could still be one book (`isbn_conflict_worth_review`): a person credited on both (loose names), a title that is the other's person, or titles partly alike in any script (romanized ≥ 0.5, one inside the other, a shared phonetic key). Otherwise it is plain ISBN reuse and only counted (measured 2026-12-12 on 6,537 open items: 897 stay, 5,640 not queued; 30 + 30 sampled drops, 0 could be one book). Year, format (hardcover/paperback), edition statement and publisher differences on one ISBN never split: a reprint keeps its ISBN, and where publishers differ NANL's wins (102 Rokomari records on 2026-12-10).
- **Years that say nothing** (`build.believable_year`) are no year: Rokomari's 1820, 1899, 1900 and 1905 and Open Library's 1900 (typed when unknown: James Bond "1st Edition, 1905"), a year after next year, and an ISBN registration before 1967 (often a birth year). Other old Rokomari years stay: "1st Published, 1931" on a reprint is the book's first year. Losing a few real 1900s is the price; an unknown year is better than a wrong one.
- **Registry ISBN correction** (`build.registry_isbn_fix`, step 2 after the split, before the ISBN-less attach). A group of records with no ISBN of its own (split off a claimed ISBN, or none, or an invalid one) joins the registry (NANL) edition of its book when **every** record of the group has:
  - the same `title_key` as the NANL record's own title (never its English title: often a translation, "Acupuncture Treatment and Cure in Bangladesh" ≠ বাংলাদেশে আকুপাংচার চিকিৎসা);
  - an author compatible with a registry author (`names_compatible`, either script);
  - the same publisher: names without business words equal or compatible (loose), or a **registry alias** (`publisher_aliases`: the store names that publisher on 2+ ISBNs that agree with NANL and on 80%+ of all such: ঐতিহ্য = Oitijjhya, ঝিলমিল পাবলিকেশন = Akkharbritto). Never the full-name fallback of `publisher_names_ok` ("রিয়া প্রকাশনী" ~ "Alogar Prokashona" by their business words).
  - **Exactly one** registry edition fits; with several, the one whose ISBN is one digit or one adjacent swap away from the claimed ISBN (`isbn_close`), if only one is.
  - Never onto a registry edition whose Rokomari record has another title (the store already lists that ISBN as another book: সাধুসঙ্গ onto "সাধুসঙ্গ - দ্বিতীয় পর্ব").
  - A record dated 2+ years before the registry edition is an earlier edition: kept apart.
  - With a claimed ISBN, that ISBN must be shown wrong: **registered to another book** in NANL, or in **another publisher's registrant block** (`RegistrantBlocks`: the longest 978-984 prefix, 8–11 digits, with 3+ registry ISBNs 80%+ of one publisher; leave-one-out 2026-12-10: right 4,913 of 4,913). In the record's **own** publisher's block and unregistered, it may be another printing's or format's own ISBN: kept apart. Block unknown, or no ISBN at all: the years must be within one.
  - The claimed ISBN stays on the edition as `isbn_claimed` (an ISBN scan still offers it); the record's `isbn_conflict` item is dropped (settled). Counted in `build:` stats `registry_edition_match`.
  - Measured 2026-12-10 (dry run over raw): 209 split-off records (206 groups; 126 claimed ISBNs registered to another book, 11 in another publisher's block, 69 same year) and 1,385 ISBN-less ones moved, 1,592 Rokomari offers with them; 182 of 6,721 `isbn_conflict` items settled. Three samples of 30 (two on the final rule) and every case where it disagreed with the title+publisher attach: 0 wrong. Kept apart: publisher differs (another house's edition, 218 + 223 cases), registry author or publisher missing, several editions (8 + 37).
- **ISBN-less attach** (`build.isbnless_attach_ok`): what is left attaches by exact title + publisher when one ISBN edition has both, **and** a credited person (author, translator or editor) agrees; on a generic title two different authors stay apart even with one translator; without a shared person only when the title is not generic or a selection and the years match (same year when both sides credit different people, within one when one side credits nobody). Title + publisher alone joined different writers' books of one series or genre title (Humayun Ahmed's and Nasrin Jahan's নির্বাচিত গল্প on another writer's registry edition, two দণ্ডবিধি law books). Checked 2026-12-10 over all 1,396 Rokomari records the old rule had put on registry editions: every wrong pair found (18) is now kept apart, about 8 right ones are missed, the 16 that pass on year alone are all right.

## Merging works

| Evidence | Rule |
|---|---|
| Same `title_key` + any shared author | merge |
| Generic title (3+ first authors, none on most editions: কবিতা সমগ্র, রচনাবলী) | merge on first author only |
| Open Library work key | merge, except adaptations |
| Phonetic title + shared author | merge only when one title is in Latin script; two Bangla titles never merge by sound; keys under 6 consonants ignored; skipped if two different English spellings share the key |
| Romanized title + shared author | a Latin title spelled like a Bangla one, vowels included (Mayurakshi = ময়ূরাক্ষী; `text.title_rom`, 4+ letters); only when that author has exactly one Bangla and one Latin title with that spelling. For short titles the phonetic key can't handle. Two Bangla titles never merge here |
| Converted (ALA-LC) title + author | a library-romanized title ("Acenā mānusha.", "Bāṃlādeśera itihāsa") converted to Bangla (`alalc.to_bangla`: অচেনা মানুষ, বাংলাদেশের ইতিহাস) whose `title_key` (4+ letters) is a Bangla work's of the same **first** author joins it. Never a generic or selection title (`text.is_generic_title`, `is_selection_title`, the build's 3+-first-authors test); a title the converter cannot read confidently is left alone. Stat "converted title + author". Measured 2026-12-11 (dry run on the built catalog, `small estimate`): ~1,090 work pairs, 30 of 30 sampled right |
| Wikidata item (high confidence) | merge, still needs the title to agree with the item's label |
| Self-subtitle + shared author | "MAIN : SUB" / "MAIN - SUB" is also keyed by MAIN when SUB only repeats it (`text.self_subtitle_main`): MAIN spelled in English words ("1984 : Nineteen Eighty Four", "Nineteen Eighty-Four" = 1984, numbers of 3+ digits), the same title in the other script (phonetic key or romanized spelling: "দেয়াল : Deyal"), or a binding/format word (পেপারব্যাক, হার্ডকভার, Paperback, Text). A real subtitle never counts ("Diary of a Wimpy Kid: Old School", "ভাষা আন্দোলন : ইতিহাস ও তাৎপর্য", a translation "দ্য গ্র্যান্ড ডিজাইন : মহান রূপরেখা"), nor a collection ("1984 and Animal Farm"), an adaptation, a generic title or a volume. Measured: 10 of 10 joins right (the whole set) |
| Series tag + shared author | a title that only adds a series tag is also keyed by the book's own title (`series.series_tag_base`): "গ্যাংটকে গন্ডগোল ( ফেলুদা সিরিজ ৫ )" = গ্যাংটকে গণ্ডগোল, "মাসুদ রানা ৪৫২ : কালো কুয়াশা" = কালো কুয়াশা (leading numbers only for configured series). Never an unnamed "(Series 2)", several books, a collection or a volume |
| Registry author misspelt in Latin | a NANL-only edition with one author typed in Latin with no Bangla spelling and 3 or fewer titles (Manik Bondhopadhay, Adoyto Mallobarman, SOYAD OLIULLAHA) joins the work of the same `title_key` (4+ letters, not generic, not a genre/selection title) whose author has 10+ editions of it, when the names pass the loose sound check (below, Linking people). Measured 2026-12-10: 35 editions, 30 of 30 sampled right |
| Publishing house credited as author | an author, translator or editor credit that names a house (লাইব্রেরী, প্রকাশনী/প্রকাশন/প্রকাশনা, পাবলিশার্স, পাবলিকেশন্স, কুতুবখানা, মাকতাবা, বুক হাউস/ডিপো, Library, Publications, Publishers, Publishing, Press, Prokashani …; not bare প্রকাশ/Prokash, a given name; not an editorial board): এমদাদিয়া লাইব্রেরী, সেবা প্রকাশনী, Oxford University Press. Build `extract` drops it from the authors and uses it as the publisher when the record names none (`text.is_house_credit`; counted as `moved`). Author = Publisher alone proves nothing: many people publish their own books |
| Office credited as author, translator or editor | a Rokomari or NANL credit made of an office title (Director General, Executive Director, Registrar, Chief, মহাপরিচালক, পরিচালক, সচিব …) and an organisation ("Director General Bangladesh Bureau of Statistics", ~300 BBS reports, also as "translator" মহাপরিচালক বাংলাদেশ পরিসংখ্যান ব্যুরো), or a library catalogue heading for a government body (Open Library: "Bangladesh.", "Bangladesh. Parisaṃkhyāna Byuro"), or a bare title with the organisation credited right after it ("Director General", "Bangladesh Bureau of Statistics"; "Dr. Iftekharuzzaman", "Executive Director", "TIB": the person stays). Build `extract` drops these credits; the organisation becomes the publisher when the record names none (`text.office_credits`; counted as `moved`) |
| Editorial group credited as author, translator or editor | a Rokomari or NANL credit naming a publisher's editorial or expert group: Expert Panel, Editor Panel, Panel of Experts, Editorial Board / Team / Committee / Panel, Board of Editors, Pedagogy / Content Team, সম্পাদনা পর্ষদ / পরিষদ, সম্পাদকমণ্ডলী ("GENESIS Expert Panel", "পাঞ্জেরী সম্পাদনা পর্ষদ"). Build `extract` drops the credit (`text.is_group_credit`; counted as `moved`). Bare "Team X" / "টিম X" stays (টিম is also Tim: টিম মার্শাল), and so does an institution called a board (The College Board) |
| Splitting a credit into names | commas, ;, &, and, ও, এবং and / separate names, but not inside brackets; a pen-name note is dropped: "সমরেশ বসু (ছদ্মনাম- কালকূট, ভ্রমর)" is সমরেশ বসু (`text.split_names`). The house, office and editorial-group rules apply to every source, Open Library included. An author credit that is also the name of a publisher of other authors' books is **not** dropped by rule (Nīlalohita, সব্যসাচী are people and imprints): such names go to review |
| Placeholder credit | "NA", "N/A", "Not Applicable", "Not Translated", "-", "No", "None", "Self", "Anonymous", "Various", "The book does not have a translator", "The original book is in English", or a degree or title left alone by a split (PhD, psc, ndc, MBBS, Md, Dr, Editor): dropped from every role at extract (`text.is_junk_credit`) |
| One person in two roles (ISBN registry) | a registry record whose translator is its author again, often in the other script (Kali Baral / কলি বড়াল; 2,360 records): the author stays and the translator credit is dropped. If the author credit itself says "translated by", the person is the translator and a name before those words is the author ("Jules Verne Translated by Kamrul Huda"). One of several authors repeated alone is left as written (`build.one_person_two_roles`) |
| Memorial and felicitation volumes | "X স্মারকগ্রন্থ / স্মরণগ্রন্থ / সম্মাননা গ্রন্থ / সংবর্ধনাগ্রন্থ" with X named: the person in the author field becomes the editor; X, when credited as author, is dropped (`build.memorial_volume`). A bare "স্মারক গ্রন্থ" is left alone |
| Sales words in a title | a shop's prize or bestseller bracket at the end of a title ("(রবীন্দ্র পুরস্কারপ্রাপ্ত)", "(পুরস্কারপ্রাপ্ত লেখকদের বই)") and the same fixed phrases at the end of its Latin name ("… award winning authors books", "… paperback") are taken off when the record is cleaned (`text.strip_sales_text`; Rokomari only). A bracket that names a volume, a series or an edition stays |
| Impossible letters | keyboard slips that are never Bangla: a vowel sign typed twice (জীবনমুুখী), ৌ as ে + ী (কেীশল), চট্র/ভট্রা for চট্ট/ভট্টা; set right in titles, publishers and names (`text.fix_typing`). A sign with two readings (পাহােড়) is left for a patch. 87 titles and names on 2026-12-25 |
| Original title of a Bangla book | the shown title again, misspelt or with a series tag, becomes the shown title (`build.same_original`); a really different title stays. 282 looked at on 2026-12-25 |
| Credit with role labels | "Fatematuz Zohra Editor: Vishal Kumar Taunk.", "Author: A Author: B Language Editor: C", "Illustrated by: D Editor: E": split at the labels (`text.labelled_credits`); Author/Written → author, Translator/Translated → translator, Editor/Edited/Language Editor/Consultant Editor/Standardized/Compiler/Reviewed → editor, Illustrated by/Designed/Executed → not credited (no such role); text before the first label keeps the field's role. Bangla labels, written with ":" or visarga "ঃ": লেখক / রচনা / মূল → author, অনুবাদ / অনুবাদক / ভাষান্তর / রূপান্তর → translator, সম্পাদনা / (প্রধান, ভাষা, সহযোগী) সম্পাদক / সংকলন / সংকলক / গ্রন্থনা / টীকা → editor, অলংকরণ / চিত্রাঙ্কন / প্রচ্ছদ → not credited. Only these exact words count: a Bangla colon is also an abbreviation mark ("মো:", "ডা:", "(অব:)") |
| Corporate author (user, 2026-12-11) | an organisation (বাংলা একাডেমি, Asiatic Society, Bangladesh Bureau of Statistics, a ministry, university, society or conference) credited as author stays the author when the book has no person author: editors and translators do not count, so a Bangla Academy dictionary with a person editor keeps Bangla Academy as author. With a person author it is dropped. An office title around it is removed ("Director General Bangladesh Bureau of Statistics" → Bangladesh Bureau of Statistics). A publishing house, magazine, editorial team or panel, or placeholder is never the author. Applies to `not_person` decisions labelled organisation, to the office rule and to organisation credits found by name (next row) |
| Not a person (by name) | build `extract`, every role, every source (`text.credit_kind`): **junk** (dropped): initials only (M.H., A. A., T. I. M. E.), one Latin word of 1–2 letters, a one-word non-name (বাংলা, ঢাকা, বই, গৃহ), a role word alone (অনুবাদ, সম্পাদনা, editor). **Organisation** (the corporate-author rule above; never made the publisher: a conference or a department is no publishing house): a whole organisation or event word in either script, library romanization too: committee/কমিটি/Kamiṭi, সংঘ/Saṅgha, কেন্দ্র/Kendra, সমিতি/Samiti, পরিষদ/Parishada, Association/Esosiẏeśana, Society/Sosāiṭi, Trust/Ṭrāsṭa, ministry/মন্ত্রণালয়/Mantraṇālaẏa, department/বিভাগ/Bibhāga, university, academy/একাডেমি/Ekāḍemī, institute, bureau, foundation, commission/Kamiśana, board, bank, centre, club, forum, project/প্রকল্প, conference, seminar, workshop, symposium, congress, Sammelana, Pradarśanī, "(Organization …)". Kept as people: সরকার and an all-caps name alone; a Bangla organisation word as the first word (প্রকল্প ভট্টাচার্য), Kendra as a given name (Kendra Elliot), a word inside a name (সংঘমিত্রা, Saṅghamitrā, Banks, Boardman, Trustman), a disambiguator in brackets ("মামুন রশীদ (ব্যাংকার)", "(Of University of Burdwan)"); East Asian names (Mo Yan) and one Bangla word of 2+ letters (অপু, ভাস: a nickname or pen name). Measured 2026-12-11 on the built people with credits: 710 organisation (100 of them with 3+ editions, all organisations or events) and 42 junk; 30 of 30 sampled right after the fixes named here |
| Not a person (AI review) | a `not_person` decision: names an AI labelled publisher, organisation, editorial group or junk and a second, independent pass (asked to protect real people) also judged not a person; disagreements are decided by a person reading the titles. A personal name is never one, even when a house is named after it (সব্যসাচী, Maxim Gorky Samya); pen names stay authors (রকিব হাসান, বনফুল, Geronimo Stilton). Trial 2026-12-11: 4,000 names, first pass 6 wrong of 506, both passes agreeing 0 wrong of 490 read |
| Registry submitter credited as author | a person credited as sole author of NANL-only editions of 3+ famous titles (another author has 10+ editions of each) by 3+ different real authors, with no 10+ edition title of their own, those reprints being at least half of their editions ("soma khan" on কৃষ্ণকুমারী, যোগাযোগ, পুতুলনাচের ইতিকথা …): their author credit on those editions is dropped (like a `drop_credit` decision) and each joins its real author's work. A title with two such authors is left alone. Measured 2026-12-10: one person, 10 of 10 editions right |
| Translator credited as author | a small work S (≤ 3 editions, all Bangla, no translator credited) and a translated work T whose title it carries (title_key; or a Bangla title of S that sounds like T's Latin title). **T must really be a translation**: original language known and not Bangla, with a real translator credit (not "Not Applicable", "NA", "N/A", "No", "Unknown", a publisher's name: `text.is_junk_credit`) or 2+ translated editions. T is never a selection or anthology (X-এর কবিতা/গল্প, চীনের রূপকথা, রচনাসমগ্র, Selected Poems, Tales from …: `text.is_selection_title`), a collection, or a generic title (Bangladesh, Spoken English, নার্সারি রাইমস: `text.is_generic_title`). **S's title**: 6+ letters, a single word needs 8+. Exactly one T matches. Then: (a) **every author of S is T's own author spelled otherwise** (name keys equal or one edit apart, or compatible spellings: H G Wels = এইচ. জি. ওয়েলস) → same work: S joins T when the title_key is equal, else review `merge_work`; (b) the authors of S who are not T's authors must **each** sound like a translator credited on T: they become translator credits (only they; a real co-author stays author). Someone who only translates other books, or no translator match → review `translator_author`. A T with an unknown original language whose editions mostly (2+, at least half) credit a real translator (হিসনুল মুসলিম) → review only. Bangla originals are never targets |

**Volumes stay separate:** ১ম খণ্ড ≠ ২য় খণ্ড, and Vol. I ≠ Vol. II.

**Adaptations stay separate** (graphic novel, comic, abridged, young readers, stage or screen version). They are linked with `work_relation 'adaptation_of'` when exactly one original matches.

**Collections stay separate** (সমগ্র, রচনাবলী, অমনিবাস, সংকলন, ভলিউম N, box set):
- `work.kind = collection`, with its own ratings.
- "Contains" links come only from Wikidata "has part", Wikipedia series lists, publishers, librarians, or a reader a second one agreed with (decision `holds`, below).
- Never guessed from a title alone.

**First published** (`work.first_year`, `build.first_year`, D-063): the earliest edition year the catalog holds, or
the publication date (P577) of the work's Wikidata item when that is earlier (a classic or a translation's original:
Devdas 1917, not the 1992 edition held). Only a Gregorian date to the year or finer. A Wikidata year later than an
edition held is left alone and counted (`works: wikidata` in the build log): either side may be wrong (হাজার চুরাশির
মা: an Open Library 1970 vs Wikidata 1974).
**A printing is not a first publication** (`build.drop_reprint_years`, D-097): no first year is shown when the
earliest year held is only a Bangla edition's of a book written in another language, or when every author had been dead
for more than three years (শরৎচন্দ্র's আগামীকাল "first published 2018"). A year Wikidata states, a year from a checked
list of first editions (`wl:`) and a year a person set all stay. The edition keeps its year, and lists still sort by it.
A true posthumous first edition loses its line until a source states it.

## Collections, volumes and series

Code: `series.py` (run by `build`, or alone with `series`). Ratings stay per work: a collection, a volume and each book are rated separately.

**Kind** (`work.kind`, from the display title; an override on `kind` wins):
- `collection`: a collection word (সমগ্র, রচনাবলী/রচনাবলি, অমনিবাস, সংকলন, গল্প/কবিতা/প্রবন্ধ…সংগ্রহ, গল্পগুচ্ছ, শ্রেষ্ঠ গল্প/কবিতা…, box set, complete works, "N Books in 1"), or several numbers in one book (১ম ও ২য় খণ্ড, ১-৫ খণ্ড, সকল খণ্ড একত্রে, মাসুদ রানা ১০১ ও ১০২, "(১ ও ২)").
- `part`: one volume or part: ভলিউম/ভলিয়ম N, N খণ্ড/খন্ড, N পর্ব/পার্ট, N ভাগ, Part/Vol. N, ordinal words (প্রথম, দ্বিতীয় …; Sanskrit ordinals past দশম before a part word: একাদশ, ত্রয়োদশ, ঊনবিংশ, ঊনচত্বারিংশ = 39, একপঞ্চাশত্তম = 51 …), roman numerals after the part word. A number written twice ("স্বরবিতান-একপঞ্চাশত্তম (৫১তম খন্ড)") is one position.
- **Part vs volume of a set.** A `part` is a piece of **one continuous work** whose volumes share its title and are read as one text (শ্রীকান্ত ১ম পর্ব, বর্ণপরিচয় ২য় ভাগ, তাফসীরে মাআরেফুল কুরআন ৪র্থ খণ্ড, an encyclopaedia volume, one story in two খণ্ড). A numbered volume of a **set of distinct books** (each volume its own book with its own contents, often its own title: স্বরবিতান ১২ = তাসের দেশ) is a `single` work placed in the series by its number. Titles alone cannot tell these apart, so a set is named in config (`WIKI_SERIES[…]["distinct_volumes"]`: স্বরবিতান) or set by a librarian (`kind` override). A count of volumes is no position: "(২ ভলিউম)", "(2 Volumes)".
- **Open Library volume sets** (2026-12-12): Open Library may file a numbered set as one work with one edition per volume, the number only in `by_statement` ("Rabindranath Tagore. Vol.29."). When 3+ editions of one Open Library work state 3+ different volume numbers (and the title has no number), each becomes its volume: the number joins the title ("Swarabitan Vol. 29") and the Open Library work no longer joins them. A volume record not attached to any Open Library work, with no author, joins the set when its title is the set's and its `by_statement` names the set's author (it takes the set's authors). Measured: 2 sets (Swarabitan, 62 volume records; Subhas Chandra Bose's Samogro Rachonaboli, 3). "Swarabitan" is an alias of the configured series স্বরবিতান, so its volumes join it by number (64 of 66 numbers now known); the same volume from Rokomari and Open Library is joined by `merge_work` decisions (run 147: 52).
- **Series set by a person** (override `series` / `series_pos`: staff, the curator or an owner): the work joins the series of that name (an existing series with the same `title_key`, else a new one, source `manual`) at that number, shown "Nম খণ্ড"; series found from titles stay. Fixed 2026-12-12: before, the build dropped these overrides at the swap and the series step never read them, so no set series was ever shown.
- Not a number of the book: years ("(১৯৯৮)"), class/grade/paper/chapter (শ্রেণি, ক্লাস, পত্র), a year of study (অনার্স (পার্ট-৪)), magazine issues (a month name or "‘ ১২"), a count of volumes in a set ("৮ খণ্ড একত্রে", "7 Volume Boxed Set", "Set of 5 Vols.", "(২ ভলিউম)"). A part word must start a word (বিভাগ is not ভাগ).
- A collection word wins over a volume number (রচনাবলী ৫ম খণ্ড is a collection, position ৫ম খণ্ড in the series রচনাবলী).

**One book in volumes** (`volumes.py`, D-122): one work printed in volumes has one page. Internally each such cut is a **segment**, its edition a **segment edition** (never shown in the app). Readers decide (`briefs/one-book-volumes.md`), never the title: a number is a cut of one book, a book in a series, or a volume of a set.
- Not asked: a volume whose others we do not have (nothing to join), and collected works by their title (সমগ্র, রচনাবলী: each volume is a book of its own). Titles are compared by sound too (কাছীর, কাসীর). Two readers who cannot tell or do not agree: `own_volumes` with `unsure`, `open.tsv` of that round keeps both answers for a person.
- A shop's set of the volumes (`box`) goes: `sets` of a `one_book` line, or `set_out` {id, into: a book or a series; not said: its series}. A set under the book's plain title, or the only full record of the work, is the page of the work, not a box.
- `volumes deal` finds pages of one writer whose titles differ only by a volume, two blind readers answer, `volumes decide` writes `one_book` lines for `desk apply` where both name the same pages and volumes. `own_volumes` lines keep the others from being asked again.
- An edition's volume is its fixed value `volume`, else what its title says; an edition that holds all volumes is the whole book. Shown as `catalog.edition.extra.volume`, the work's as `extra.one_book` {volumes, pages}. Pages: of a complete edition, else one publisher's volumes added up when all are there, else unknown.
- The page has the abouts of all the pages it came from: its own first, and never one that speaks of a single volume ("the second volume of …", `volumes.of_a_volume`).
- Where publishers cut the book differently (বেহেশতী জেওর: 11 parts or 3 volumes) the same number is not the same text: volumes are numbered by the parts they hold (4-7), and the app shows one publisher at a time.
- A new record that names a volume of such a book by the same writer goes to its page (`core_import`), never into an edition of another volume. `volumes check` lists volume pages that stand beside a one-book page.

**Sets of volumes** (`sets.py`, D-065): several volumes sold together are not a book.
- A title covers several volumes when it names a range (১-৩০ খণ্ড, ভলিউম ১-১০), a count ("(৩০ খণ্ড)" is thirty volumes, never volume 30; "(১ খণ্ড)" is volume 1) or all of them (সকল খণ্ড). "একত্রে" proves nothing: "রচনাবলী (২৫ খন্ড একত্রে)" has 9,733 pages, "বেহেশতী জেওর (১-১১ খণ্ড একত্রে)" about 600. Nor does an ISBN: the ৩০-volume রবীন্দ্র-রচনাবলি has one.
- **Set** when, in this order: 2,000+ pages; the title says সেট / বক্সসেট / আলাদা খণ্ড; 1,000+ pages for 3+ volumes without "একত্রে"; pages unknown, and 2,400+ taka or 2+ of its volumes listed one by one (never under 400 taka). "রচনাবলি - ১০ খণ্ড" is ten volumes only at 1,800+ pages or 2,400+ taka, else volume 10. Otherwise it is one book. Neither side proven for 3+ volumes: `unsure`, kept and listed by `series`.
- The **complete** set (starts at volume 1, and no title by that author names a higher volume) is listed as the whole work, unless half its volumes or more have entries of their own (`sets.keep_set`), counted after the volumes no second source backs have left. A **part of a set** (১১-২০ খণ্ড, ১-৫ of ten) is a shop's bundle: never an entry. `catalog.set_bundle` keeps the title, ISBNs and series of a set left out, so its old page redirects to the series and an ISBN scan offers the volumes. (User 2026-12-22; before, a set of collected works was never listed.)
- A `kind` or `visibility` override keeps an entry. Volumes are never invented for a set.
- Measured 2026-12-22: 230 titles cover several volumes: 78 sets (58 removed, 20 kept as the whole work), 140 single books, 12 unsure; all 78 and the 12 read.

**Kinds of series** (`catalog.series.kind`, `sets.series_kind`): `story` (books in reading order: হিমু), `set` (volumes of collected works), `parts` (one long work), `list` (3+ authors, none with half: a publisher's or theme's series).

**Publishers' own sets** (`series_entry.set_publisher_id`, `set_tag`): when two publishers both number the same volume and hold 2+ each, every volume says whose set it is in: volume 5 of ঐতিহ্য's রবীন্দ্র-রচনাবলি is another book than volume 5 of বিশ্বভারতী's. `set_tag` is a second arrangement by one publisher (কালানুক্রমিক, সুলভ). Since D-128 one number held by two publishers is enough, and it holds for the collections of a story series too (কাকাবাবু সমগ্র); `sets.fill_sets` works it out whenever the series are written, a stated set (`core.series_book.set_publisher`) goes first.

**Named without a number** (`series._named_series`): a single book by the same author whose title states a series of 3+ books ("আর্টেমিস ফাউল: দ্য টাইম প্যারাডক্স", "… ( কিশোর মুসা রবিন সিরিজ )") joins it. Its number is read ("Goosebumps : 27 …", "(Fear Street, No. 13)") only when one book claims it.

**Fixes by people** (`catalog.decision` kinds `series_add` {pos}, `series_drop`, `series_name` {title}, `series_kind` {kind}, `same_series`; `series.series_fixes`): applied last, over everything the rules decided. They come from approved suggestions on the series page (D-066).

**Listed by hand** (`WIKI_SERIES[…]["books"]`): Harry Potter's 8 books with the spellings of each title, Bangla and English in one series. `unnumbered` lists (কাকাবাবু, প্রোফেসর শঙ্কু, টেনিদা, ঘনাদা, ঋজুদা, শুভ্র) join books that carry no number; none is made up. A work whose own title has no number takes it from an edition's title when the rest of that title is the work's title (`edition_info`), so merging "সাইমুম সিরিজ ৫৮ : রত্ন দ্বীপ" into রত্ন দ্বীপ keeps it in its series.

**Series** (`catalog.series`, `catalog.series_entry` with `position` text, numeric `sort_key`, `is_collection`):
- From titles: works whose series name or base title has the same `title_key` (তিন গোয়েন্দা ভলিউম ১২, উপন্যাস সমগ্র-২, শ্রীকান্ত ২য় পর্ব, "(Series-6)", "মাসুদ রানা ৪৫২ : কালো কুয়াশা").
- Same main author required. Works with no author join on a shared publisher, or on their editor (so do anthologies of 3+ authors), whom another volume may credit as its author; a publisher never joins two authors (two writers' উপন্যাস সমগ্র at one publisher are two series).
- At least 2 distinct positions.
- An unnamed "(Series N)" group is named by the common start of the author's titles (Harry Potter).
- Configured series (`WIKI_SERIES`: তিন গোয়েন্দা, মাসুদ রানা, ফেলুদা, হিমু, মিসির আলি, ব্যোমকেশ, শার্লক হোমস, স্বরবিতান) need one of their configured authors or publishers. Every spelling in `aliases` is the same series (রবীন্দ্রনাথের স্বরবিতান = স্বরবিতান).
- **Collections of a configured series stay in it:** "<series> সমগ্র / অমনিবাস / রচনা সমগ্র / রচনাবলী / সংকলন", numbered or not (মিসির আলি অমনিবাস-১, হিমু সমগ্র, শার্লক হোমস সমগ্র (সটীক সংস্করণ)), is a collection entry of the base series (position "অমনিবাস ১", "সমগ্র"), never a series of its own. Sort keys keep each kind together after the numbered volumes (ভলিউম N, then অমনিবাস, then সমগ্র).
- A number after " - <configured series>" belongs to that series and the text before it is the book's title ("তাসের দেশ (স্বরলিপি - সহ) - স্বরবিতান ১২").
- From Wikipedia lists (`wikipedia_list`): a list member is placed only on a title (or its series-stripped base) with the same `title_key` **and** the author the list names (a configured author when it names none): রকিব হাসান's own দুর্গ রহস্য is not শামসুদ্দীন নওয়াব's no. 179. A number listed as "২১৩.১" and "২১৩.২" is one book of two stories. A title fitting two list entries is left out.
- The same plain title by the same first author gets the same position as its numbered edition ("জয় বাবা ফেলুনাথ" = "জয় বাবা ফেলুনাথ (ফেলুদা সিরিজ ১২)").
- The source can be wrong: a misspelled author (মরৎচন্দ্র) keeps a book out. That is intended.

**Series author inference:** a series member with no credited author on any edition gets one only when (a) 3+ other members of the same series credit an author, (b) every one of them credits exactly one main author and it is the same person, (c) its title contains the series name (`title_key`), and (d) no live `drop_credit` decision names that person for the work. The credit is added to each edition of the work with no author credit and marked `field_source ('edition', id, 'author', source 'inferred', source_id 'series:<series id>')`; `series` recomputes these every run (old ones are removed first and never count as evidence).

**Series names and search** (`series.py`, `catalog.series.names` / `phon`, app `db.ts`):
- Every Bangla series gets a `title_rom`: the configured one, else the spelling most member titles use in Latin (work and edition `title_rom`, i.e. registry / Open Library spellings: the run of words that folds to the name, `text.title_rom` ≥ 0.85 alike; each title votes once), else `romanize_bn`. A trailing সিরিজ is spelled "Series".
- `names` = title, `title_rom`, configured aliases, other Latin spellings seen on 2+ members, the name without সিরিজ; folded by `catalog.series_fold` (`search` = them joined, trigram-indexed, for weak name matches). `phon` = their `text.title_phon_keys` (4+ letters; the app computes a Latin query's key the same way, `phon.ts`).
- **Strong match** (series shown above the books, its members ranked right after exact title matches): the folded query equals a name (spaces ignored), or starts with a name plus more words ("tin goyenda volume 5"), or a Latin query's phonetic key equals one in `phon`. Anything else is weak: shown below the books, and only at name similarity ≥ 0.3 (`আলী` does not lead with বেসিক আলী).
- Book ranking: exact title, then strong-series member, then (2+ word queries) every word in the title or its romanization, then text score.
- Header author: per person over the larger section (books, or volumes and collections), everyone on ≥ 1/3 of the entries, at most two, earliest first (তিন গোয়েন্দা: রকিব হাসান · শামসুদ্দীন নওয়াব). The page opens on the larger section.

**Author pages: sets** (`src/server/catalog/db.ts` `AUTHOR_SETS`, `authorSets`): a series holding 2 or more of an author's listed volumes or boxed sets (the author a main author) is one card under "খণ্ড ও সেট" / "Sets and volumes" on their page, and those volumes leave their book list and book count; the set counts as one book. A volume is a collection or part (`work.kind`), or a book its series numbers as a খণ্ড: each স্বরবিতান volume is its own book (a `single`, see "Part vs volume of a set") but folds into the set here (decided 2026-12-12; it is the only such series). Novels of a series, numbered ১, ২ … (হিমু, মিসির আলি), stay in the list. A search on the page finds the volumes again. The book count is of listed works only, as the list shows. Measured 2026-12-12: 980 authors, 1,347 sets, 4,934 volumes folded; রবীন্দ্রনাথ ঠাকুর 5 sets (রবীন্দ্র-রচনাবলি, রবীন্দ্রসমগ্র, চিঠিপত্র, সহজ পাঠ, স্বরবিতান), his count 815 credited works → 590.

**Part of** (`work_relation 'part_of'`, detail = the part's position): a part's base title matches exactly one unnumbered work by a shared author (শ্রীকান্ত ৩য় পর্ব → শ্রীকান্ত). Several matches → review (`part_of`).

**Contains** (`catalog.work_content`: position, listed title and author, `contained_work_id` when linked):
- Only from a source that lists the contents: তিন গোয়েন্দা volumes (Wikipedia table, matched by volume number), Feluda and Sherlock Holmes named collections.
- A named collection is used only when it holds 2 or more of the series' stories and its title names the series (পাহাড়ে ফেলুদা, ফেলুদার সপ্তকাণ্ড). Mixed anthologies (এক ডজন গপ্পো) and a single story's own book are skipped: a partial list would mislead.
- A story with a number of its own in the series' list is linked to the book at that number (কঙ্কাল দ্বীপ in ভলিউম ১/১ → তিন গোয়েন্দা ২). Any other contained title is linked to a work only on `title_key` + the same author; two candidates → review (`contains_link`). An unlinked item is still shown, by its listed title.
- No same-author match: review `contains_link` only when a candidate shares an author with the collection or with the series' configured authors (a রকিব হাসান single-story edition of a story in a তিন গোয়েন্দা volume credited to শামসুদ্দীন নওয়াব), at most 3 candidates and a title of 6+ letters. Other writers' books that share a story title are not offered (51 of 57 rejected in curation run 12).
- **Contents lists** (`contents.py`, D-068): the contents notes of library records (Open Library `table_of_contents`), in library romanization, shown in Bangla (`alalc.to_bangla`; a title without a diacritic is read when at least half the list has them). A list is used whole or not at all: under 3 or over 120 lines, volume names, skipped numbers, verse lines, a note among the titles, or one title that does not convert drop it. The display word check ("Library titles shown in Bangla") does not apply: 90 titles with a word it does not know were read, 83 right, the others cataloguers' typing slips; the slips found are fixed by a word list. Measured 2026-12-22: 1,523 records, about 500 used.
- **Lists from Bangla Wikisource and Wikipedia** (`contents.wiki_book_list`, stored by `piece-lists fetch`): a book's printed table of contents, else the list in its article, for the one work of that title whose only author the item names. Whole or not at all, like the above; also dropped: a table over several pages (only the first is stored), one volume's index, an article that names another author, a novel, play or song book (by the article, or by the shop's subjects), and chapter or scene numbers. Page numbers beside the titles are skipped. A poetry book's or a memoir's titles get no links: a poem named like another book is not that book. A library's list, a configured series and an owner's list win. Run `series` after a build: only then are the works no second source backs gone, whose copies of a title make it ambiguous (measured 2026-12-22: 16 lists during the build, 42 after).
- Contents named in a title ("ভলিউম ৬৩ (ড্রাকুলার রক্ত, …)") are never used.
- **What a person says a book holds** (decision `holds`, `series.held_books`, D-119): all it holds, in order, each with the book itself or without a link. It comes before every list above, makes a single book a collection, and follows merges; a book that is gone keeps its line. A book is held once, never by itself.

**Series and collections named by readers** (`series_look.py`, briefs `series-look.md` and `series-check.md`, D-119): one reader goes through the writers' books and names trilogies, series with their numbers, and collections with all they hold; a second one, who does not know which proposals were spoilt on purpose, says yes or no. Only a yes is applied: `series_new` (with the real numbers in `pos`), `series_add` for a series the writer has already, or `holds`. Every foreign writer with 3+ books is read, however new; `--after` leaves out those of earlier rounds. A book has one series here. A series set by name joins the one of that name whoever wrote it (James Bond by two writers is right), so two writers' "The Trilogy" get distinct names. A collection of a trilogy's own books holds them and has no number in it. Measured 2026-12-28: 727 series and 292 collections named, 683 and 290 agreed, all 100 spoilt ones refused.

**Title folding** for `title_key` and phonetic keys:
- Drop paper, size and edition words (`catalog.title_key`): (সাদা) (নিউজ) (অফসেট) (ডিমাই) (প্রিমিয়াম) (নিউজপ্রিন্ট) (হোয়াইট) (পেপার ব্যাক), spaces inside the parentheses allowed; the same words after a dash or slash ("- অফসেট", "/সাদা") or right after a parenthesis ("(১-৩ খণ্ড) সাদা"); "দাওয়াহ সংস্করণ"; "( Bengali Edition )". Never a bare trailing word: "কলঙ্কের রং সাদা", "ব্রেকিং নিউজ" are titles. Measured 2026-12-10: 181 keys changed, 26 new joins between works, all right (the whole set).
- Drop these from the end of a title: edition, binding and marketing tags, and novel tags: ": A Novel", "- A Novel", "...A Novel", "(A Novel)", "(Novel)", "(উপন্যাস)", ": উপন্যাস", " - উপন্যাস". The page shows the title without it too (the owner, 2027-01-01: "Klara and the Sun", 228 books); a title a person set stays as they wrote it.
  - Never a bare trailing "a novel" or "উপন্যাস" (How to Write a Novel, দশটি উপন্যাস, কিশোর উপন্যাস are titles), "A Mistborn Novel", or "(উপন্যাস)" after a collection or volume word (রচনাবলী ১ম খণ্ড (উপন্যাস) names a sub-volume).
- Ignore articles.
- Fold common Bangla spelling variants (য়্যা = য়া: ভেজিটেরিয়্যান = ভেজিটেরিয়ান; ভলিয়ম = ভল্যুম = ভলিউম).
- Keep anything that can tell two books apart: volume and part numbers (with their slash: ভলিউম ২/১ is not ভলিউম ২১; measured 2026-12-23: 34 keys changed, all তিন গোয়েন্দা, 5 pairs of fused volumes apart), adaptation words, years in a title.

## Linking people

- **Same person:**
  - the only author of the same ISBN in two sources, if the names are compatible. "Compatible" here is loose (`names_compatible(loose=True)`): g = j (KESHAB GIPSY = কেশব জিপসী), one edit on name keys of 5+ letters (Ashalaa Sen = আশালতা সেন), ঁ written as n (Noor Ankhi = নূর আঁখি), initials for the given names with the same surname (G. M. Quader = Ghulam Muhammed Quader). Otherwise review `person_link`. Measured 2026-12-10 on run 12's decisions: 7 of 8 approved pairs now link, 0 of 7 rejected; 110 of 822 held pairs would link (the 7 approved among them, none rejected), 30 of 30 sampled right; or
  - two or more shared ISBNs; or
  - Open Library alternate names.
- **Our own lines' checked person** (`build.link_person_hints`): a purok line's `person_id` joins its spelling to that person when no
  other source uses the spelling and no two lines with it were checked against different people; a not_same_person decision wins. A
  line's `person_tag` sets it apart from its namesakes, as a clean.patch tag does. A tag `p-<person>` lapses when a `same_person` decision
  joins that person to the holder of the plain name (161 lines, 37 people, 2026-12-25: the tag had vetoed the decision). Measured 2026-12-25: without it 3,184 new books
  of 916 writers stood on second person pages; 98 of those spellings were also used by other sources and were read one by one.
- **Across scripts by sound:** the name keys match **and** both are credited on the same title. Common or short names need 2+ titles. Matching several Bangla-named people → review.
- **Wikidata labels and aliases** link only people credited on editions of the matched work, never by label alone.
- **Two Bangla-named people** are never joined by sound alone.
- **"Md." before a one-word name** (D-064): when a name is a single word once honorifics are removed, a leading
  Md./মোঃ/মো. stays in its name-node key (`build.node_name_key`): "Md. Zainuddin" (a 2025 author) and "Zainuddin"
  (the medieval poet) are two nodes, joined only by the evidence above (a shared ISBN, title or publisher), never by
  the name. Titles before it (Dr., Prof., ড.) still go: "ড. আনিসুজ্জামান" = "আনিসুজ্জামান". Measured 2026-12-21: 32
  people mixed the two forms, none with an "Md." and a bare credit on the same work.
- **Name keys** (`text.name_keys`) ignore honorifics before and after a name (মাওলানা, শায়খ/shayakh, রহ., রাহিমাহুল্লাহ/rahimahullah, Rh., Rah) and an Arabic article joined to a later word (ইবনে রজব আল-হাম্বলী = Ibn Rajab Hambali; Abdullah-AL-Mijan), but keep it when it is the given name (মোঃ আল-আমিন) or a separate word (আল মাহমুদ). Library romanization's ব-ফলা "v" is dropped (Biśvāsa = বিশ্বাস). Inverted "Surname, Given" forms already match (word order is ignored). Measured 2026-12-10: 852 of 134,686 spellings change key; 84 pairs of people newly share a key, 4 of them with a shared title, all 4 the same person.
- **Library (ALA-LC) spellings** (`dups.person_variants`, build step 3e): a person known only by library romanization (Śahīda Kādarī) whose name converted to Bangla (`alalc.to_bangla_name`: "Surname, Given" turned, a heading's dates dropped) is a Bangla-named person's spelling (শহীদ কাদরী; punctuation and nukta ignored) is that person, when they share a title, a publisher or a co-author (never credited on one edition) and exactly one such person exists. The same name key without the same spelling, or several candidates → review `person_link` (not for common names). Measured 2026-12-11 (dry run, `small estimate`): 639 links, 30 of 30 sampled right; 153 to review. (Taraknath Ganguli does **not** join তারকনাথ গঙ্গোপাধ্যায়: not ALA-LC, and nothing shared; Open Library's Taraknath Ganguli is Narayan Gangopadhyay's real name on Ṭenidā books, the Bangla record the 19th-century author of স্বর্ণলতা.)
- **Small variants** (`dups.person_variants`, step 3e): a person with 1–2 editions (any role) and one with 3+ are one person when exactly one such candidate shares a title, a publisher or a co-author with them and
  - *same title* (`title_key` 5+ letters, not generic, different editions): the names are alike: the same name key and 85%+ the same letters with vowels kept (`text.title_rom_close`: Anurādhā ≠ অনিরুদ্ধ, which share a key), compatible spellings, a middle name missing (Aditya Kumar Ohdedar = আদিত্য ওহদেদার), or the converted ALA-LC spelling; measured 142 (dry run), 29 of 30 sampled right, 1 unclear (Promita Hossain / প্রমিত হোসেন);
  - *shared publisher* (no shared title): the same name key and 85%+ the same letters, or the converted ALA-LC spelling (compatible spellings alone are not enough); measured 1,456 (dry run; 1,472 in the first measurement, 30 of 30 right).
  Never: a common name (a key carried by 3+ Bangla-named people), two Bangla-named people, first or last initials that differ, two people credited on one edition, a one-word name matched only as compatible (Asif). A shared co-author only → review `person_dup`. Spelling-only pairs (~19,500, no second evidence) are not queued.
- **Low-count near-duplicates** (`dups.person_dups`, build step 3d): a person with 1–2 titles and a person credited as author of the **same title** (title_key 5+ letters, not generic, at most 4 author clusters; different editions, never co-authors of one edition) whose names are near-duplicates (name keys equal or one edit apart: spelling, script, Md./মোঃ, honorifics, typos; or compatible spellings: initials, word order, a surname more or less) are one person, when exactly one such candidate exists. Review `person_dup` instead when: several candidates; a common name (a key shared by 3+ Bangla-named people) with one shared title; compatible names that differ by 2+ words with one shared title (often two co-authors in one credit); a generic shared title. Same name key with no shared title but a shared publisher or co-author → review only. Two Bangla-named people still never join by sound alone: the shared title is required.
- **Publishers, one shared ISBN:** when a publisher's only link to another is a single ISBN, the names must be alike (`text.publisher_names_ok`: equal after business words are removed, compatible by sound, or the same romanized title); otherwise review `publisher_link`. Two or more shared ISBNs still join. A seller's attribution (Rokomari's DHAKA PRAKASHANI on আগামী's books) used to swallow whole imprints. Measured 2026-12-10: 168 single-ISBN edges held, 120 of them joins the old rule made; 30 sampled: about 25 different houses, 4 the same house, 1 unclear (those go to review, no wrong join made).
- **Junk publishers** (`text.is_junk_publisher`): s.n., n.p., n/a, unknown, "publisher not identified", and Amazon seller names in Open Library ("imusti") are not publishers and are never linked.
- **Publishers** (`dups.publisher_dups`): a publisher with 1–2 books whose name (business words প্রকাশন/প্রকাশনী/পাবলিশার্স/Publications … removed) equals or is one letter off a bigger publisher's that has the same book by the same author → review `publisher_dup` only (সময় প্রকাশন and সময় প্রকাশনী can be two firms).
- **Over-merged people** (`dups.person_split`, review `person_split`, never split automatically): a junk credit used as a person ("Not Applicable", "NA", "No", "Various") on 2+ works; or a person with 10+ works whose spellings fall into 2+ groups that do not match each other (no compatible spelling, name key or surname in common), each with ≥ 5% of the credits (≥ 3), in the same script (a Bangla and a romanized spelling cannot be compared): Thanvi + Taqi Usmani, Harlan Coben + Joe Dispenza, an author + their translator. Homonyms under one common name (Mizanur Rahman) are not detected: works per publisher does not tell them from a prolific author.
- **Pen names** (D-057) are not joined to the person: a pen name credited as an author (নীললোহিত, বনফুল) keeps its
  own record, and the person's bio tells it ("also wrote as …"). Pen names come from Wikidata P742 (Latin or Bangla,
  not one of the person's own spellings, no placeholders such as "Edited by") and from a name the sources write in
  brackets after the person's ("সুনীল গঙ্গোপাধ্যায় (নীললোহিত)") when that name is itself credited as an author.
- **Shown name** (D-057): the person's most used spelling with a trailing bracket dropped (`build.shown_name`),
  when what is left is still a name in the same script; a bracket is a pen name, descriptor or honorific ("(নীললোহিত)",
  "(সাংবাদিক)", "(রহ)"), not the name. Every spelling stays an alias.
- **The author credited as translator** of their own book (THE OLD MAN AND THE SEA / Ernest Hemingway) loses that credit; the edition still counts as a translation with an unknown translator.

### Near-misspelt names: the scorer (D-099)

`name-score` (`name_score.py`, `name_score_run.py`, `name_score_test.py`) opens the database read-only and joins nobody itself: joins go through `curate apply`, under a run that can be undone.

- **Which pairs:** two people whose sound keys (`text.name_keys`) are equal or one letter apart.
- **Score:** a logistic regression over signals a person can read: likeness of the whole name and of its least alike word, initials, how
  rare the name is and how many hold it, a shared ISBN, book, title or original title, colleagues, publisher, Wikidata item, life years,
  years of activity, field. Every score can be printed as its reasons.
- **What always wins over the score:** a `not_same_person` decision; two Wikidata items; birth or death years more than one apart; all of
  one's books before the other could write; two entries **in one script** in one source record (the registry writes one author in both
  scripts: that is one entry).
- **Never without a reader:** a pair with nothing but the name, a publisher or a colleague in common; a book shared in different roles
  (author and translator); a name more than two people hold; a pair whose group does not fit together (A = B, B = C, but not A = C).
- **Labels:** past decisions, measured in the dump taken before the build that joined the two (after it they are one person), and random
  near pairs that two blind readers called the same way. The past ones count for a tenth: they were picked from hard cases.
- **Tests:** people and names the model has not seen, and four namesake families it is never trained on (Rafiqul Islam, Aminul Islam,
  Shawkat Osman, Ashutosh Mukhopadhyay). One wrong join there fails it.
- **Two readers agreeing is not enough either.** They join too easily on a rare name with the same kind of book. `collect` calls a pair
  `ready` only with a shared book, ISBN, original title, Wikidata item or life years behind it. The rest is `likely`: it joins only when a
  third reader names a link besides the name that decoys do not pass (`LINK_HOLDERS`), or a web page ties both sides to one person.
  Any mention of a mixed record holds its whole group. The steps: `CATALOGING.md` 6a.

## Publishers

Code: `boio_catalog/publishers.py` (pure functions), called by build step 4 (merges), the edition loop (each edition's publisher status) and the publisher rows (profile). Measured numbers: README "Publishers".

**Merging duplicates** (`plan_merges`, build `_publisher_merges`, after the ISBN links). Two kinds of evidence, always; a `not_same_publisher` decision vetoes any of them; merged ids redirect (`catalog.redirect`), so old URLs keep working.

| Rule | Name evidence | Second evidence |
|---|---|---|
| `block` | names alike (below) | every ISBN of the smaller one that lies in an owned registrant block lies in the other's block (দাঁড়িকমা প্রকাশনী = Darikoma Prokashoni, ইসলামিক ফাউন্ডেশন = Islamic Foundation) |
| `cross-script` | names alike; one cluster has only Latin spellings, the other a Bangla one | a shared book (same `title_key` by the same author) or 2+ shared authors; and it is the **only** such Bangla-named cluster (several → review) |
| `latin` | names alike; both only Latin spellings (library romanization typos: Isalāmika Phāuṇḍeśana Bāṃlādeśa / Bāṃldeśa) | a shared book (shared authors only → review) |
| `small` | one has 1–2 editions, the other 3+; names alike, or the small one's library (ALA-LC) spelling converted to Bangla is the other's Bangla name without business words (Kākalī Prakāśanī = কাকলী প্রকাশনী) | a shared credited person (author, translator or editor) or a shared book; the bigger one the **only** such candidate (several → review); not two Bangla-named clusters (→ review); not a personal name on the small side (self-published). Agami Prokashani. = আগামী প্রকাশনী, Biśvabāṇī Prakāśana = Biśvabāṇī Prakāśanī, Ashrafi Book Dipo = আশরাফী বুক ডিপো. Measured 2026-12-11: 360 in the first dry run (30 of 30 right), 308 with strict names (dry run on the built catalog, 30 of 30 sampled right); 21 to review |

- **Names alike** (`names_alike`, strict): the whole name spelled alike in either script (`title_rom`: Bidyaprakash = Bidya Prakash), or the name without business words has the **same** sound key and 85%+ the same letters, vowels kept (অনন্যা = Ananya; never one edit apart: শব্দকোষ ≠ Shabdochash, অনঘ ≠ Agamee), with the same number of words (Penguin U.K. ≠ Penguin, W B Saunders ≠ Saunders). Business words, when both names have them, must be of one family: প্রকাশনী/প্রকাশন ~ Publications/Publishers; Book House, Library, Press, Books, সংস্থা are each their own (সালমান প্রকাশনী ≠ Solemania Book House, Bantam Press ≠ Bantam Books, Sahitya Sangstha ≠ সাহিত্য প্রকাশ). Country tags, when both have one, equal.
- **Printers** (`is_printer_name`): a name with a printing word (মুদ্রণ, মুদ্রণালয়, প্রিন্টার্স, প্রিন্টিং, Printers, Printing, Mudraṇa/Mudraṇī, Prinṭārsa) and no publishing word (প্রকাশ…, পাবলি…, Publi…, Pub., Pābali…, Prakāś…; nor Library/লাইব্রেরি: a library or bookshop that prints publishes) and not a government press (Sarakārī, সরকারি, Government) is a printer named as publisher: kind `printer`, **never listed** (its page stays, unlisted), never merged into or with another cluster except by the block rule, never self-published. "Hīrā Prinṭārsa eṇḍa Pābaliśārsa" publishes; "ছাপাখানার ভূত" is a publisher's name. **Bookshops are publishers** (দে বুক স্টোর publishes). Measured 2026-12-11: 54 printers (111 editions), 30 of 30 sampled right.
- **Never merged:** countries known and different (BD from the registry or a store's country, IN from "(ভারত)" or a store's country): অক্ষর প্রকাশনী ≠ অক্ষর প্রকাশনী (ভারত), পাণ্ডুলিপি ≠ পাণ্ডুলিপি (ভারত). Two clusters that both have a Bangla name, except by the block rule: সময় প্রকাশন and সময় প্রকাশনী can be two firms, so alike Bangla names with shared books go to review `publisher_dup`; so do alike names with one shared author, Latin names with shared authors only, and several candidates. A chain of Latin spellings never carries one Bangla house into another (build refuses that union).
- **Registrant blocks** (`build.RegistrantBlocks`): the longest prefix with 3+ registry ISBNs, 80%+ one publisher, and **never shorter than the registrant element** of the ISBN agency's ranges for 978-984 (00–39: 2 digits, 400–799: 3, 8000–8999: 4, 90000–99999: 5). 978-984-55 held only আদী প্রকাশন's registry ISBNs, but 978-984-558 is দারুত তাকবীর's: the old fallback to 8 digits named the wrong house. Leave-one-out 2026-12-11: 7,855 right, 1 wrong, 144 unknown of 8,000. **No blocks in 978-984-34…37** (the agency's single registrations, one ISBN per applicant), and a publisher the build moved out of an author credit (a house or office credited as author) never counts towards a block: the first build without these two rules gave "Parole" 946 editions in 978-984-356 because a submitter named Parole was credited as author on many single registrations. Leave-one-out with both rules over all 58,141 registry 978-984 ISBNs with a publisher: 57,108 right, 6 wrong, 1,027 unknown.

**Names into fields** (`parse_name`). The source string is kept (`catalog.alias`, `publisher.name_source`); the display name drops:
- a **distributor**: "Gaṅgotrī Prakāśanī : paribeśaka De Buka Sṭora" → publisher Gaṅgotrī Prakāśanī, distributor De Buka Sṭora (paribeśaka, paribeśanāẏa, পরিবেশক, পরিবেশনা, Distributor(s), distributed by — at the start or after a separator only: "CBS Publishers and Distributors" is a name; "Paribeśa Adhidaptara" is the Department of Environment). Done at extract, so the publisher joins its other spellings; the field as given stays a node of the same cluster (its id lives on). A distributor alone ("Paribeśaka Nātha Brādārsa") names no publisher: the edition gets none (`distributor_only`).
- a **country tag**: (ভারত), (India), (ইন্ডিয়া), (Indian), (কলকাতা) → IN; (Saudi Arabia), (UK), (USA) … → other;
- a **city tag**: (চট্টগ্রাম), (ঢাকা), (সিলেট), (রংপুর), (বগুড়া) … → city. A neighbourhood or any other tag stays in the name: "(ফকিরাপুল)", "(মুগদা)", "(ইসলামিক)" tell two houses of one name apart; "(ইউ পি এল)" is part of it.
- **Which name shows:** the most used Bangla spelling; for the English name the registry's (the publisher's own), then a store's, then a plain Open Library one; library romanization (Ānanda Pābaliśārsa) only when nothing else exists. An **English-language house** (80%+ of its editions with a known language not Bangla, no registry record) shows its English name: the store's Bangla spelling (পিয়ারসন) stays a searchable alias only.

**Country** (`country_of`): a country tag on 80%+ of its records (IN, other); else in the registry → BD (the registry registers Bangladeshi ISBNs only); else Rokomari's "Country" and Open Library's place of publication agree 80%+; else 978-984 / 978-81, 978-93 / other ISBN prefixes 80%+; else unknown. Rokomari "Abroad" counts for nothing (India or elsewhere). **City:** a city tag, else 60%+ of Open Library places.

**Kind** (`kind_of`, in this order; unknown when unsure): `printer` (above); `self_published` (half its editions confirmed or likely self-published); `institution` (ministry, directorate, department, bureau, board, commission, institute, university, foundation, society, পরিষদ, গবেষণা, সরকার …, an academy only with a public body's word: বাংলা একাডেমি, শিল্পকলা একাডেমি, Sahitya Akademi, never চন্দ্রাবতী একাডেমি; not a "… Press"); `academic` (3+ editions, half its works exam guides or textbooks); `foreign` (no registry record and country other, or India with 80%+ non-Bangla editions: Pearson, Penguin, Elsevier "(India)" imports); `trade` (BD or IN with a business word, a registry record or 3+ editions); `unknown`.

**Self-published** (`edition_publisher`, per edition, never a silent rewrite). A publisher field that is a credited person's name (two or more words, no business or institution word: an organisation publishing its own report is not self-publishing; "authority" and hyphenated acronyms such as ITN-BUET or PIU-BARC count as organisation words, added after the 2026-12-11 build labelled 17 such reports confirmed_self; so do whole words for committees, associations, centres, societies, trusts and radio in either script: Kamiṭi/committee/কমিটি, Saṅgha/সংঘ, Kendra/কেন্দ্র, Samiti/সমিতি, Parishad/পরিষদ, Esosiẏeśana/association, Sosāiṭi/society, Ṭrāsṭa/trust, Redio/radio/বেতার, which had left such publishers `unknown_self`; a printer is never a person) gets a status in `edition.extra.publisher_status`, with `publisher_evidence`:

| Status | When | Publisher used | Page |
|---|---|---|---|
| `confirmed_self` | the registry record names the author as publisher, or the ISBN is in the author's own registrant block | as given | "Self-published" / "লেখক নিজে প্রকাশিত" |
| `likely_self` | nothing against it: two sources agree, or a 978-984 ISBN outside any house's block | as given | same label |
| `unknown_self` | one source, nothing to check it by (no ISBN, a foreign one) | as given | no label |
| `suspect_source_error` | the registry names a house for this ISBN, the ISBN is in another house's registrant block, or another source names a house | **that house**; the author-as-publisher value kept as `publisher_source` | the house, no label |
| `inferred_from_isbn_block` | no source names a publisher; the ISBN's registrant block does | the block's owner | the house |
| `distributor_only` | the field named only a distributor | none (`publisher_source` keeps it) | nothing |

- A person's edit wins: an override on `edition.publisher_id` (status becomes `manual`) or on `edition.publisher_status` (`not_self`, `confirmed_self` …) is re-applied after every build (`build.apply_overrides`). A later publisher feed or a claimed publisher's edit is the same kind of override.
- Registry records with no publisher (13,400, all in 978-984-34…37, the agency's ranges for single registrations) are **not** inferred to be self-published: where a store names the publisher of the same ISBN, 524 of 536 are houses.

**Listing** (`publisher.visibility`, build `_publisher_rows`; an override on `visibility` wins). Every publisher keeps its id and slug.
- `listed`: 5+ listed works, or claimed (`catalog.owner`): the publisher directory and Discover.
- `unlisted`: its page and search only.
- `hidden`: no page (404), like a hidden work: an Open Library-only imprint with no listed work and not Bangladeshi, or a publisher left with no edition (an author-as-publisher whose editions all went to their house). Book pages show a hidden publisher's name unlinked.

## Visibility

| Visibility | Condition |
|---|---|
| `hidden` | The display title's main script is not Bangla, Latin, Arabic or Urdu (Korean, Chinese, Japanese, Devanagari, Cyrillic, Hebrew …), unless the work is in the registry (`verified`) and popular (3+ editions). The display title is Bangla whenever a Bangla edition exists, so a translated foreign book is never hidden |
| `unlisted` | A box set (below); Arabic or Urdu script title; Open Library only, with no Bangladeshi (978-984) ISBN and no Bangla edition (lang `bn` or a Bangla title); Study (`kind_hint = 'academic'`, below), reports and magazine issues, also when a person chose the type |
| `listed` | everything else |

- **A photo of several volumes is not a cover** (user, 2027-01-01): a box, a row of spines or volumes laid side by side is set aside (`clean.cover_file.status` rejected, "looked at: a photo of several volumes"); the book shows another edition's cover or the drawn one. A front cover that says "১-৩ খণ্ড একত্রে" is one book and stays.
- **Box sets** (`text.is_box_set`, D-084): separate books sold in one box ("Jane Austen Boxset 1", "World's Greatest Classics - Boxed Set", "Set of 5 Books", বক্স সেট, ৭টি বইয়ের সেট) are unlisted: their books have pages of their own, and the boxes filled author pages and Discover. One work in volumes is not a box set: a title with খণ্ড or "Volumes 1-4" follows "Sets of volumes". Nor is one binding that holds several books (Jane Austen: Seven Novels). Measured 2026-12-24: 75 works, all read, 0 wrong. A `visibility` override brings one back.
- **A work is academic** (`text.work_is_academic`) only when the work itself is: its display title has an academic marker, or at least half of its editions are academic on their own; and never when any edition's seller category says fiction, stories, poetry, drama (word-matched: "History" is not "story"). Study guides and HSC editions of a novel never make the novel academic: পদ্মানদীর মাঝি (67 editions) and মেঘনাদবধ কাব্য (34) were unlisted because one or two editions carried a text-book category. Measured 2026-12-10: 4,731 → 4,726 academic works; all works with 5+ editions checked; 30 of 30 random academic works still right.
- **An edition is academic** = exam guides, school/college textbooks, job and admission test prep (`text.is_academic`):
  - a seller category for them (Class N, SSC/HSC/JSC, BCS, Admission, Job Preparation, Dakhil, Open University …), or
  - a title marker: an ordinal + শ্রেণি (নবম-দশম শ্রেণি, but not শাসক শ্রেণীর), "- ক্লাস সেভেন", এসএসসি/এইচএসসি/বিসিএস/এমসিকিউ, সাজেশন, মডেল টেস্ট, টেস্ট পেপার, প্রশ্নব্যাংক, ভর্তি/নিয়োগ গাইড, ১ম/২য় পত্র, Class 10, SSC/HSC/BCS/JEE, Question Bank, Model Test, MCQ …;
  - a title marker counts only if no seller category says fiction or poetry (ক্লাস সেভেন ১৯৭৮ is a novel). "গাইড" or "ক্লাস" alone is not enough (হজ ও ওমরাহ গাইড, ক্লাস ক্যাপটেন).
- `unlisted` works are found by an ISBN scan, and by search only when the query is their title (normalized, romanized or `title_key`). Discover, rails, browse, "popular" and author/publisher lists use `listed` only. Works that are not backed are not in the catalog at all ("Backed", below).
- `hidden` works appear nowhere; their book page is a 404.
- Visibility is computed in every build. Overrides on `visibility` (and `kind_hint`) always win.
- **Out of scope: neither Bangla nor English** (user, 2026-12-15). A book in another language written in Latin
  letters (Sanskrit texts in library romanization, Manipuri, Assamese, Kokborok, Arabic, Hindi …) is excluded like a
  store bundle: its source records carry flag 8 (`clean.patch` on `flags`, tag `ai:lang-drop-N`, reason names the
  language), so `clean patch revoke --tag` brings them back. Set only when the language was named with high
  confidence; English books stay. A Bangla or English edition of the same text is its own work and stays
  (মহাভারত, শ্রীমদ্ভাগবত, ঋগ্বেদ সংহিতা).
  - Measured 2026-12-15: of the 1,570 titles the Bangla-title pass called "not Bangla" (D-050), 1,068 had a
    language named: 774 English (kept), 278 other (128 Sanskrit, 68 Manipuri, 28 Assamese, 10 Arabic, 8 Kokborok …),
    12 unsure, 4 Bangla. The 236 named with high confidence dropped (286 records); 14 of the 278 have a Bangla or
    English counterpart in the catalog by title.

### Backed

A work is **backed** (`serving.work_backed`, the one definition) when a second source vouches for it: an edition in the ISBN registry (NANL) or Open Library; 2 or more editions; a Wikidata item for the work or for a main author; or an edition from a claimed publisher (`catalog.publisher.verified`). A numbered volume is also kept when 2+ others of its series are backed (D-065): they vouch for the set. So is a complete set of volumes, known from one shop alone (user 2026-12-22; "Sets of volumes"). Any language counts the same: an English book is backed by the same evidence as a Bangla one.

- **Backed by a known translator or publisher** (D-074, user 2026-12-22): one shop is enough when the edition credits a translator with a Wikidata item, or comes from a known publisher: a Bangladeshi or Indian trade house or institution with 200+ listed works that the reasons above vouch for (the works it brings in never count; self-publishing services and mostly-textbook houses are left out by name). 115 publishers on 2026-12-22. Only for a book whose record reads right:
  - somebody is named (an author or an editor), at most 4 authors, and nobody holds two roles on it;
  - a book in a translation category names its translator;
  - it is no academic work, report, reference work or magazine issue, and in no course category (Department of …, engineering, medicine, stickers, diaries).
  The rest wait for their credits to be fixed (a `clean.patch`), and come in at the build after. A known editor does not vouch: that brings mostly magazine issues and exam guides.
- **Books about a person** (`about_person` decision {work, person}, D-085): a memorial volume or a biography that a source credits to the person it is about. The wrong author credit goes (`drop_credit`, or `authors` patches), the editor the record names comes in (`editors` patch), and the decision puts the book under "About them" on that person's page and an "About X" line on the book. The app reads the decision as it stands: no build needed. Set by a person who read the record, never from the title.
- **A work that is not backed is excluded** (user, 2026-12-13), like a store bundle (`build.exclude_unbacked`, on the staging tables, before the swap): the work, its editions and every row about them leave `catalog.*`; then people with no credit left, publishers with no edition left and series with no book left go too. No page, not in search, lists or an ISBN scan.
- **Nothing is lost:** `raw.*` keeps the records and `key_map` the ids, decisions and overrides stay; the build after a work gets backing brings it back with the same id and slug, and its people and publisher with it.
- **Candidates for lookups come from `clean.record`, never from the catalog:** an excluded work's author or title must still be looked up in Wikidata / Wikipedia, or it could never come back that way. The author pass (`wd-authors`, D-046) does; `wiki-fetch`, `wikidata-fetch` and `enrich select` still see published works only, so they come next.
- **Kept anyway:** a work with a visibility override (a librarian's call wins); a claimed person or publisher (`catalog.owner`).
- Publishers are recounted after the exclusion: a listed publisher left with fewer than 5 listed works becomes unlisted (claimed, printer and overridden ones stay as they are).
- Discover's lists also read `book_search.backed` (`DISCOVERABLE` in `src/server/catalog/db.ts`): false only for an overridden work.
- Why: 246k of 264k listed works had one edition, and 154k came from one store listing alone (mostly the 2010–2019 backlist, before the registry went online). One store's listing is not enough for a catalog entry.
- Next: Boi-O's own verified-works registry (staff and partner publishers checking a record) will back a work too, so the rule loosens as the registry grows.
- Measured 2026-12-13 before exclusion: 130,908 of 264,009 listed works backed; 123.3k with a Bangla edition, 6k in other languages; 51.8k of 100.4k credited authors and 5.0k of 18.9k publishers had no backed work.

### Magazines

A magazine has one page, a series of kind `magazine`, and its issues are listed there (`boio_catalog/magazines.py`; D-076, user 2026-12-22).

- **Which:** the list in `magazines.json`, kept by people, each with the sources it was read from. Popular magazines only (another magazine's single issue is no book: unlisted); exam digests, trade papers, catalogues and calendars filed beside them by a shop are not on it.
- **How many issues:** 6 or more from the shops' and libraries' records. An issue from `purok` lifts the minimum. So does `popular` in the list, for a well-known magazine our sources hardly have (কিশোর আলো, দেশ; user 2026-12-22).
- **An issue** is a periodical whose title starts with the magazine's name, followed by a date, a number or punctuation (`দেশ বিদেশ - মে ’১২` is no issue of দেশ). Its place comes from its title: date (Bangla months too), then volume and number, then year. A shop's second listing of one issue is left out.
- Issues are backed by the list, stay `unlisted`, and issues of any other magazine stay out of the catalog.
- The page shows only what a source states: publisher, frequency, first and last year (`catalog.series.about`).

### purok: our own records for missing entries

`purok` (পূরক, "that which completes"; D-075, user 2026-12-22) is a fourth raw source beside `nanl`, `ol_edition` and `rokomari`, for a volume, magazine issue or book none of them has (`boio_catalog/purok.py`).

- **Evidence on every record** (`basis`): `list` (a stored list names the book or the omnibus volume: Masud Rana, Tin Goyenda), `gap` (its number is missing between volumes we hold), `source` (read from a page, with its URL). Never a guessed name, year, page count or cover.
- **A gap entry** takes its siblings' wording ("… - ৩য় খণ্ড"), the people credited on all of them and the publisher both neighbours share. Not made when: a story series has a book with a name of its own (the missing one has a name too, and may be listed under it); more than 10 numbers, or more than we hold, are missing; a story series lacks its first book, or a book with the plain title exists (that may be volume 1); a textbook or exam-guide house. Volumes after the last one we hold are never assumed.
- **Lowest priority:** a record of the same title or volume that shares a person or publisher joins it in one edition (`purok.attach`), its fields win, and the page keeps its id, slug and readers' data.
- **A record made from a Wikidata item** (`wikidata`: its QID; `build.own_items`) is tied to that item without matching, so the original title and language and the authors' items come from it: Houellebecq's Submission is a French book.
- It backs its own work, but is no second source for a shop's edition and never makes a publisher "known".
- A wrong record is retired with a reason (`purok retire`), never deleted; a retired id does not come back.

### Popularity

Until there is reading data, `serving.book_search.popularity` uses catalog facts only: the number of publishers that print the work (each counted once, so a store listing the same book twice adds nothing), +3 if the work has a Wikidata item, +1 if a main author has one. Being in the ISBN registry adds nothing: the registry starts in 2020, so it ranked new books above older classics. It orders "popular", rails, author top works, new slugs' tie-breaks and the curation and enrichment targets.

- Measured 2026-12-13: the top 30 are unchanged in kind (পথের পাঁচালী, শেষের কবিতা, বিষাদ সিন্ধু …); 2,184 of the old top 5,000 stay; registry-only two-edition books (exam guides, recent titles) leave the top 5,000; works by authors on Wikidata come in (author on Wikidata in the top 5,000: 1,740 → 3,940).

### Library titles shown in Bangla

A work whose display title is a library (ALA-LC) romanization ("Tistāra pāṛe") shows its conversion (`alalc.to_bangla`: তিস্তার পাড়ে) as the title, when the converter reads it confidently and **every Bangla word of the conversion appears in 3 or more distinct Bangla-script edition titles** of the catalog (`alalc.title_lexicon`, `alalc.displayable`). The library spelling becomes the work's `title_rom` (shown as the alternate title; search keeps both). Otherwise the romanized title stays.

- Why the word check: the conversion is faithful to the cataloguer's romanization, so their slips come through as misspellings (Shātera daśakera = ষাতের for ষাটের, Nādīra = নাদীর for নদীর); a word no Bangla title uses keeps the romanized title.
- Not caught: a slip that makes another real word ("bibāha hāoẏā ucita" = হাওয়া for হওয়া). The page showed the same slip romanized before; fixes come through Suggest edit / the review queue.
- Measured 2026-12-13: test pairs (an edition with both a Bangla title and a library romanization, `small alalc-eval`): 1,543 converted, 961 pass the word check, 854 of them equal the Bangla title (title_key); 40 of the other 107 read: subtitles or volume numbers, the store's own typos, accepted spelling variants, different books sharing an ISBN, and 1 cataloguer slip. On the catalog: 27,292 works titled in library romanization, 26,269 converted, **14,466 shown in Bangla**; 30 random shown titles read: 29 clean, 1 copies the record's own slip (হাওয়া, above).
- Edition titles on the book page stay as each source wrote them.

### Bangla titles for Latin-only Bangla books (D-050)

A listed work whose editions are mostly Bangla but whose title has no Bangla letter (a library romanization the D-044 word check refused, Banglish such as "Gopana patra", a store's English-letter title) gets its Bangla title from an AI pass (`bn-titles export` → writer → `bn-titles load`), written as `clean.patch` rows (`title`) on the work's source records that spell that title (`text.title_rom_close`); the Latin title stays as `title_rom`, so search finds both. Tag `ai:bn-titles-N`; `clean patch revoke --tag` undoes a batch.

- **The writer** spells the title as a Bangla publisher prints it (standard spelling, cataloguer slips fixed: ষাটের, নদীর, চণ্ডীমঙ্গল), never translates or invents, and marks English, Sanskrit-only, Manipuri/Assamese titles and placeholders ("প্রযোজ্য নয়") as not Bangla. It states its confidence.
- **Accepted only with a second signal**: the writer is sure (`high`) **and** its title equals (`title_key`) the library conversion, or a Bangla title another record gives the same ISBN, or every word of it is in 3+ Bangla titles of the sources (`alalc.displayable` on `clean.record` titles before patches, so titles this pass wrote never vouch for each other). Otherwise a **second writer** reads the same evidence without seeing the first answer (`bn-titles load --second`): accepted when it is sure (`high`), the first was not guessing, and both write the same title (`title_key`). Anything else stays Latin (`unsure`), for Suggest edit. A title with Latin letters is never accepted.
- Measured 2026-12-15: 19,619 works in scope. `ai:bn-titles-1` accepted 13,270 (9,535 by the library conversion, 3,735 by title words; 15,885 records); a second reading of the 4,779 unsure (`ai:bn-titles-2`, 2,900 records) brought it to **15,799** (2,423 by two agreeing readings, the rest by the sources' title words), 2,250 left in Latin, 1,570 not Bangla or unreadable. Read: 45 random first-pass titles and 30 random agreeing-readings titles, 0 wrong.

### English titles for Bangla books (D-052)

A listed work with a Bangla title shows a Latin-letter title next to it (`work.title_rom`, searched too). The
sources give a mix: store spellings in lower case ("pother pachali", "boro k"), library romanization with diacritics
("Pathera pām̐cālī"), the registry's word-for-word English ("Game with Foods"), typos and placeholders ("NOT
APPLICABLE"). `clean.work_title_en` (work id → title, `en-titles export / load / revoke`, tags `ai:en-titles-N`)
replaces it with the title as written in English letters; build keeps the source's spelling as a search alias.

- **The writer** writes the usual spelling of the Bangla title (Pather Panchali, Shesher Kobita, Title Case, no
  diacritics), never a translation of its meaning; English words in Bangla letters as the English words
  (অপারেশন = Operation); for a book from English, or with a well-known English title, that title (দ্য আলকেমিস্ট =
  The Alchemist, নক্ষত্রের ধূলিকণা = The Stars, Like Dust).
- **Accepted** when the title is one a source already gives the work (case and punctuation ignored), or when a
  blind second writer wrote the same title, sure of it (or both not guessing and every word in 3+ Latin titles of
  the sources). Readings that differ keep the source's title: most are two valid styles (Golpo / Galpo).
- First writers sometimes generated titles with their own script and set confidence by rule; so a first reading's
  confidence is not trusted alone, and the second writers were told to write every title themselves.
- Measured 2026-12-15, wave 1 (works with no Latin title or only library romanization, the 5,000 most popular,
  translations with a Latin original title): 33,592 works, **20,657 titled** (2,751 matching a source title,
  17,279 two sure readings, 627 two readings and common words), 12,930 left; 65 random accepted read, 0 wrong.
  Wave 2 (`--top 20000`, the most popular of the ~91k with a readable store or registry title): **13,502 more**
  (7,306 matching a source title, 8,533 two readings; 2,337 were wave-1 works read again, 97% the same title, wave
  1's kept), 4,155 left; 40 random read, 0 wrong.

### Shown titles and names (D-118)
What a page shows is chosen last, by `boio_catalog.titles` (a step of `close_session.sh`), and kept apart in
`catalog.title_shown` and `catalog.person_script`. `catalog.work.title` stays the title books are matched by, so
showing another title never joins, splits or relinks a book; pipeline steps read `built_title`, pages `title`.

| First written in | Title shown | Second line |
|---|---|---|
| Bangla | the Bangla title | its spelling in English letters (Amar Bondhu Rashed), else the translated title, labelled |
| English | the usual English title | the Bangla edition's title |
| Arabic, Urdu, Persian, Sanskrit | the Bangla title | as held |
| any other language | the usual English title, else the Bangla one | the Bangla edition's title |
| unknown | as built | as built |

- The usual English title, first that holds: a title read and written down (`clean.work_title_shown`), Wikidata's label,
  the original title of an English book, an English edition's title, the Latin title we hold when it spells the Bangla one.
  Its words must be words of English book titles; no subtitle, no title page of 1726, no word-for-word translation.
- A title that would lose a part number (`খণ্ড ২`) is not changed.
- A writer is shown in English letters when every book of theirs whose original is known was first written in a language
  other than Bangla and the four above, and Wikidata does not make them Bangladeshi. A writer known to Wikidata may have
  one book in five that says otherwise (a wrong label). Bengali family names and writers whose English books come out
  in Bangladesh count as ours. Unknown: Bangla letters.
- Editions keep the title printed on them. In the app: `NAME()` (server), `useNames()` and `By` (screen); a guard checks.

### Spellings left for review (D-053)

Names and titles the passes above could not settle are kept with every reading (`clean.spelling_unsure`, `spelling-review
load`, tag of the pass). Build makes a review item ("Spellings" / "বানান", kind `spelling`) for the 1,500 most
popular of each field still missing (Bangla name, English spelling, English title): the librarian picks one of the
readings or rejects all. A pick is an override of that field, so every later build keeps it; a field filled another
way drops its item.

Before the librarian, a **third blind reading** (`spelling-review third-export / third-load`, tag `ai:third-N`) of the
queued items: the reader sees the name or title and its context, not the earlier readings; when it writes one of them
(case and punctuation ignored) and is not guessing, two of three readings agree and that spelling is stored in the
pass's own table. A library romanization (Acintya Biśvāsa) counts as missing an English spelling.

### Search: typo matches

A query is matched as a substring of the work's search text, or, failing 300 substring hits, by close spellings of
its words: each word (2+ letters, spelling-folded) looks up its 6 nearest words (trigram similarity 0.5+) in
`serving.search_word`, every word of the titles, English titles and author names of works; works having the
rarest query word's spellings are candidates, and every query word's when even the rarest is in 2,000+ works.
A Latin query word (3+ letter skeleton) also takes the words with its phonetic key (`serving.search_phon`,
`search.refresh_phon` = `text.title_phon_keys`, the app's `phon.ts`), up to 40, most used first: jafar = জাফর =
zafar, ikbal = ইকবাল = iqbal, so "jafar ikbal" and "bangladesher itihas" find the Bangla books. A multi-word query
ranks works having every word (in one of those spellings) in their title or author words before the others, after
exact and all-words title matches.
Publisher, subtitle and contributor names are found only as substrings, not with typos. Score (app, `db.ts`): the
author term is 0.9 when the query is a whole word of an author name; for a common word (300+ substring hits) it is 0
for a book whose author names do not contain the query.

### Bangla names for Latin-only people (D-051)

A person credited on listed works whose record has no Bangla spelling (store and library records in Latin: "Md Habibur
Rahman", "Āhamada Naoẏāja", "R.L. Stine") gets a Bangla name from `clean.person_name_bn`: Latin spelling
(`bn_names.spelling_key`: case, dots, commas and spacing ignored) → Bangla name. Keyed by spelling, not person id, so
the name stays with the spelling when people are joined or split. Build uses it only for a person with no Bangla
spelling of their own; an override on the person's `name_bn` still wins. The Latin spelling stays as `name_rom`.

- **Where names come from** (`bn-names export` → writers → `bn-names load`, tag `ai:bn-names-N`; `bn-names revoke
  --tag` undoes a batch):
  - **Wikidata's Bangla name** for a person matched to Wikidata (D-046), unless the writer names them differently
    (Wikidata has Satis Chandra Vidyabhusana as সতীশচন্দ্র আচার্য): then the person is left for review.
  - **An AI writer** reads the person's spellings, books, roles and publisher and writes the name as Bangla books
    print it: Bengali names in their usual spelling (মোঃ, মোহাম্মদ, চৌধুরী), library romanization read letter by
    letter (Āhamada = আহমদ), foreign names as Bangla editions print them (আর. এল. স্টাইন). Organisations,
    publishers in the name field and unreadable names get none.
- **Accepted only with a second signal**: the writer is sure and every word of the name is in 3+ different Bangla
  names the sources credit (`name_lexicon`, from `clean.record`, never this pass's names); or a **second writer**,
  blind to the first, writes the same name (joiners ignored) and is sure of it; or both wrote the same name, neither
  guessing, and every word is common. Anything else stays Latin-only. A name with Latin letters is never accepted.
- Measured 2026-12-15: 43,518 people in scope (Latin-only, on listed works). **26,013 named** (27,828 spellings):
  792 by Wikidata, 7,634 by a sure writer and common words, 6,526 by two readings with a sure second, 11,061 by
  two readings and common words. 16,616 left (8,644 one unsure reading, 6,566 guesses, 1,270 rare words, 136
  differing from Wikidata), 889 refused (organisations, non-names, unreadable). Read: 30 random of each AI rule
  (90), 0 wrong.

### English spellings for Bangla-only people (D-051)

The mirror of the rule above: a person on listed works credited only in Bangla script gets an English spelling from
`clean.person_name_en` (Bangla spelling → English), shown as `name_rom` when the person has no Latin spelling of
their own (`en-names export / load / revoke`, tags `ai:en-names-N`). `--scope library` takes people whose shown
Latin spelling is library romanization with diacritics (Yāyābara, Acintya Biśvāsa): build shows the English spelling
instead; every source spelling stays an alias.

- **The writer** writes the spelling the person is known by in English (their English books, Wikipedia: শামসুদ্দীন
  নওয়াব = Shamsuddin Nawab), else the usual Bangladeshi/Indian English spelling of each word (মোঃ = Md., চৌধুরী =
  Chowdhury), plain letters only (never library romanization). A pen name stays the pen name (যাযাবর = Jajabor).
- **Accepted only with two readings** (or Wikidata's English name, when the writer agrees): a second writer, blind
  to the first, writes the same spelling (case, dots and spacing ignored), sure of it; or both wrote it, neither
  guessing, and every word is in 3+ Latin names the sources credit. One reading alone is never enough (a sure
  writer turned প্রফেসর into "Dr.").
- Measured 2026-12-15: 5,536 people in scope; **3,840 spelled** (160 Wikidata, 1,975 two sure readings, 1,705 two
  readings and common words), 1,627 left (14 of them Wikidata giving the legal name, not the pen name the books
  use), 69 refused. Read: 60 random two-reading spellings, 0 wrong.

### Authors matched to Wikidata (D-046)

| Step | Rule |
|---|---|
| Candidates | every author spelling in `clean.record` (not the catalog), after junk credits (digits, brackets, group words, placeholders, organisations) |
| Exact lookup | Wikidata humans whose label or alias is the spelling: Bangla `@bn`; Latin `@en` / `@mul`, also title-cased; a library spelling also converted to Bangla |
| Fuzzy lookup | only spellings with no exact candidate and 2+ credited titles: full-text search, each word fuzzy, top 5 humans |
| Evidence (required) | one of the candidate's Wikidata works (P50) has the title key of a title credited to the spelling (4+ letters, not generic), or its bn / en Wikipedia article names such a title (6+ letters, 2+ words or 8+ letters, not generic) |
| Outcome | one candidate with evidence → `match`; several → `review`; none → nothing (a namesake label is never enough) |
| Profile only | no title evidence, but one Wikidata person with that exact Bangla label, a writer, Bangladeshi or Indian → `review` with the candidate, never `match` (2 of 30 sampled were wrong: a film director credited on a computer book) |
| Namesakes | a spelling shared by more than 10 Wikidata people (Wei Wang: 405) is not followed |
| Common name | 2+ Wikidata namesakes and 10+ titles credited to the spelling, but one title as evidence → `review`: the spelling may stand for several people (রফিকুল ইসলাম, matched to the educationist on one of many books). 31 names |
| One QID, one person | clusters tied to the same Wikidata person by different sources (Open Library on "Bhabatosh Datta", a match on ভবতোষ দত্ত) join, unless a not_same_person decision forbids it |
| Measured 2026-12-13 | 123,373 spellings; 25,451 with candidates; 5,409 matched (2,450 by Wikidata works, 642 by Bangla and 2,317 by English Wikipedia articles); 30 of 30 sampled correct; 753 to review (701 profile only, 31 common names, 21 with two candidates) |
| Build | a matched spelling counts like a name credited on a matched Wikidata work: the person gets the QID (conflicts with another QID go to review), and the QID backs their books |

## Author profiles and AI summaries

Code: `enrich.py`, `sources/wikiprofile.py`; storage `sql/008_profiles.sql` (README "Author profiles"). An author page and About the author show a short bio and a compact facts box; a book with nothing else to show gets a short description. **Precision over recall**: no text is better than a wrong one.

**Sources by tier.**

| Tier | What | Shown | Sources |
|---|---|---|---|
| 1 | **Boi-O summary**: author bio, work description, Bangla and English, written by AI from a fact list | yes, labelled "Boi-O summary" / "বই-ও সারসংক্ষেপ" | catalog facts (works, series, translators, categories); Wikidata (CC0); facts read from Wikipedia intros and Open Library descriptions. Never Rokomari text |
| 2 | **Facts box**: life dates and places, awards with year, genres, notable works (linked to catalog works), photo | yes, as data (no source named) | Wikidata (CC0); award winner lists (a list of winners is a fact); the catalog's own genres. Photo only when the Commons file is public domain or CC0 |
| 3 | Credited sources: Wikipedia intro text (CC BY-SA), photos under CC BY / BY-SA | **no** (no credit line approved yet) | stored in `catalog.enrichment` with `tier = 3`. Exception: a book's matched Wikipedia text is shown with "Source: Wikipedia" linked, and only where the book has no Boi-O summary |

**Linking an author to Wikidata** (`enrich link`): a person gets a QID only when exactly one candidate is a human (P31 Q5) whose label or alias spells one of the person's catalog names (Bangla by `title_key`, Latin by equal words or `names_compatible`) **and** has work evidence: author (P50) of a work item already matched to one of the person's works, a notable work (P800) titled like one of their works, or **2+ of their titles named in the person's bn/en Wikipedia article** (titles of several words or 7+ folded letters, not generic, not a selection, not named like a collection (সমগ্র, রচনা, সংকলন …), not the person's own name). A run found that article-title evidence can still catch subject words ("Dhaka", "তথ্য ও যোগাযোগ প্রযুক্তি"): links resting on only 2–3 article titles are read by a person before the texts are published, and doubtful ones go to review. Two candidates with evidence, or a writer with the name but no evidence → `review_queue` (`person_wikidata`, key `person_wikidata:<name node>|enrich`, re-produced by every build until decided). A QID already on another person → review. Links are `catalog.override` rows on `person.wikidata_qid` with `source` = the run tag; they set the column only and never join people (only a librarian's `person_wikidata` decision does).

**Who gets a profile.** The main authors of the most popular listed works, and award winners (Bangla Academy Literary Award, Ekushey Padak, Ananda Puraskar, Sahitya Akademi Award for Bengali, Rabindra Puraskar) whose Wikidata label spells a catalog author with 3+ listed works. Skipped: people an open `person_split` item says may be several people; a QID whose Wikidata names don't spell the person's catalog names (pre-existing Open Library QIDs are checked again); a QID whose exact label other Wikidata humans share (namesakes) when the link rests on article titles only — one catalog record may mix those namesakes. A record that turns out to hold two writers' books goes to review as a split, with no profile.

**Writing (tier 1).**
- Every sentence rests on listed facts or on facts read from a source text with an exact quote (a program checks each quote is in the source; a fact whose quote isn't is withheld from the checker, so claims resting on it are dropped).
- Fresh sentences from facts: never a sentence-by-sentence translation or close paraphrase of Wikipedia, Open Library or Rokomari text. Background knowledge may choose what to say, never add a claim.
- Work descriptions never name translators: the book page already lists each translation with its language and translator, and the catalog's translation list covers every language (a first run labelled English translators of Demian, Poetics and A Doll's House "Bangla translators").
- Author bio: 2–3 sentences, ≤ ~350 characters per language (load cap 420). Work description: 2–3 sentences (cap 600); fiction: premise only, no spoilers.
- **Both languages, always** (user, 2027-01-01): an About is Bangla and English; the desk refuses one alone (`"value": {"text": Bangla, "en": English}`). It is shown as "Boi-O summary", also when it answers a suggestion: there are no librarians beside Boi-O yet.
- Neutral: no praise or opinion words (renowned, popular, masterpiece, বিখ্যাত, জনপ্রিয় …), no source names.
- **Living people** (no death date from any source, born 1906 or later or birth unknown; a death year in the Wikidata author record (BCE dates) or a Wikipedia lead counts, D-063): public career facts only (works, awards with years, roles, birth year). No family, health, religion, politics, controversies, birthplace; no photo shown. Everyone: no controversies, family or cause of death.
- **A work with no source beyond bare catalog fields gets nothing** (no facts-only line: the page already shows title, author, series and translations).
- **Quotes are checked by program** (`enrich quotes`): a source fact whose quote is not word for word in the source it names is withheld before the checker sees the facts.
- **Verification**: an independent checker (a separate AI pass given only the fact list and the text) marks each sentence supported or not, removes unsupported claims and rejects texts left empty. Then whoever runs it reads a random sample of 30 bios and 30 descriptions against the facts: 0 wrong facts required, else the cause is fixed and a new sample read.

**Facts box (tier 2).** Dates with Wikidata's precision (a year when that is all it says; living people: year only, no places). Awards: Wikidata P166 with the P585 year, plus winner-list entries whose linked article is the person's QID (names are never matched, only article links); a list year is not added for an award Wikidata already dates (lists and Wikidata disagree by a year often enough); one row per award and year, and one award under two names in one year ("Sahitya Akademi Award" / "… in Bengali") is shown once. The Sahitya Akademi list page counts only its main winners section (not translation or youth prizes).

**Cross-check (dates and years).** Every birth, death and award year in a box is compared with the person's bn and en Wikipedia intros (stored, tier 3). If an intro states that year differently (the lead's dates; a sentence naming the award), the year is withdrawn: the box shows no birth year, or the award without a year, and texts may not state it. If an intro's lead gives a birth date only (and no intro's lead gives a death: a bracket that closes before 'মৃত্যু: … ২০০৩' still gives one), a death date is withdrawn and the person is 'living or dead: uncertain'. A death year in a lead's first bracket ('(১৯৫৯ - ২০২১)') or after 'মৃত্যু' / 'died' in its first sentence makes the person not living when Wikidata has no death yet (`enrich.intro_death_year`); a span later in the sentence is a term of office, not a life. This is cautious on purpose: a sentence naming an award next to an unrelated year also withdraws it. Genres: the person's Boi-O genres from their listed books (2+ books and a fifth of them, at most 3, linked) and Wikidata P136 labels with both a Bangla and an English label. Notable works: P800 labels, linked to a catalog work when the Wikidata item is matched to one of the person's works or exactly one of their works has that Bangla title.

**Precedence.** People win: field overrides on `person.bio_bn` / `bio_en` (an owner's own bio: `bio_source 'author'`, anyone else `'librarian'`; the Boi-O summary in the other language is dropped with it), `awards`, `genres`, `photo` are applied after the enrichment, at every build and at once in the app. Work descriptions (D-038): an owner's or a librarian's text first, then a Boi-O summary, then Wikipedia's text (shown with its source link) only where there is no summary. Wikipedia stays a fact source for the summary. Revoking a summary brings the Wikipedia text back.

**Knowledge notes (D-054).** Most popular Bangla books have no Wikipedia article and no Open Library description. For those, two AI readers, blind to each other, each write what they know of the book as short facts with a confidence (`notes.py`): form, genre, subject, main characters, setting, premise, audience. No awards, publishers, translators, prices or reception; years only as below.
- Years: only the year of a historical event the book is about (1857, 1971), when both readers give it; never publication or life years.
- **Stored internally only**: `catalog.enrichment` field `notes`, tier 3, tag `ai:notes-<n>`. Never shown, never copied into a page or the snapshot.
- **A summary rests only on facts both readers state** with high confidence: the writer cites each with `src: "notes"`, `quote` from reader A and `quote_b` from reader B, and `enrich quotes` withholds it unless both quotes are word for word in those notes. A book only one reader knows, or one where they disagree on what it is, gets nothing.
- Readers say "no" when the title is common or they cannot place this author's book; a guess is a no.
- Then the usual independent check, and a sample read of 30 against the notes. Work descriptions only for now; bios need a Wikidata link or a publisher's author page (next).

**Publisher author pages (D-100).** A bio may rest on the author page of a publisher of that author, with no Wikidata link:
- The page's name matches exactly one person in our catalog who has a book at that publisher, and the page describes the writer of the titles we hold. A page that fits another namesake, or a record holding two writers' books, gets nothing.
- Every fact has a word-for-word quote from the page (checked by program), `src` the publisher's name in `enrich.AUTHOR_PAGES`: only those bios show without a Wikidata link. The text is ours, never the page's phrases, and names no source.
- Everyone counts as living unless a fact says they died: the rules for living people apply. The 1971 Liberation War may be named as taken part in; nothing else political.
- Pages are often years old. Nothing they call current is repeated ("is a professor at", "এখন"): say what the person has worked as.
- A writer who thinks the person has since died marks it, and the text makes no claim either way.

**Shop descriptions (D-101).** A work's About may rest on the description its Rokomari page gives (`shop_abouts.py`, process: CATALOGING.md 6b):
- Fetched slowly: one page every 5 seconds, never faster; the first 429 or 403 ends the run. Readers' reviews, ratings and pictures are not kept.
- The page's text is kept as it was in `raw.record` (source `rokomari_page`, by the shop's number), so a claim can be checked again and no page is asked for twice. Readers' verdicts are kept too (`shop_about_verdict`).
- The text is a private source: never shown, never in the snapshot, never reworded closely. A checker compares runs of words.
- First, is it this book? The page's title and author must be ours, and the text must describe this title: a shop also pastes another volume's, a series' or the author's text.
- What counts as a fact: form, subject, setting, main characters, the premise. Not: praise, sales, "best", prizes, a publisher's claims about readers, years, or anything about the author.
- An excerpt, a preface or a table of contents gives a fact only when it plainly says what the book is. A page that holds sales words only gives nothing.
- Fiction: the premise, never the ending; a shop's text often tells it.
- A summary that names nobody and nothing, or has emoji headings, is probably machine-written from the title: it gives nothing.
- Every fact has a word-for-word quote (checked by program), then an independent checker, then a sample read of 30. Each round also holds planted texts of other books; the writers must catch them.

**Shape check at load.** The checker only deletes, so a deletion can leave a broken text. `enrich load` holds back any text with fewer than two sentences in either language, a sentence that lost its start, a library romanization, or Bangla script in the English text. When Wikidata gives a death date but a Wikipedia lead gives a birth date only, the person is "living or dead: uncertain": the rules for the living apply (no birthplace, no photo) and the bio states neither (no "is", no "was", no present roles). Wikidata's Grammy years are recording years, so they are not stated.

**Two people under one name** (D-056). Split a record only with evidence that tells the groups apart:
what the sources wrote about the author (Dr / Md, field, dates), publishers, subjects and years together, never
the spelling alone. `curate person-groups --person P` gathers it; `split_person {person, works, label}` with
high confidence moves the smaller group out; the largest group stays on the record (and its Wikidata item).
The credit moved out also stays apart from every other spelling of the person it left (`build.split_siblings`).

**Mixed records.** A writer that finds a person record holding a namesake's books (or a Wikidata item that fits none of them) skips it and reports it; that person's facts box, photo, intro and bio are revoked (`ai-enricher:flagged-mixed-or-wrong-qid`) until curation splits the record or unsets the QID. `enrich select --new` skips people and books that already have a live AI text (a build clears `bio_source` until `enrich apply`), award winners included.

**Revoking.** Every row carries its run tag (`ai:enrich-<n>` for texts and links, `open:enrich-<n>` for boxes and photos). `enrich revoke --tag <tag>` revokes those rows and reverts the run's overrides (QID links); then `enrich apply` and a serving refresh (or the next build).

## Translated (D-058)

The Translated genre is a **Bangla edition of a book first written in another language**. A work is in it when it
has a Bangla edition, is not Quran tafseer, and

- its original language is known and is not Bangla; or
- a seller or library category says it was translated **into** Bangla ("Translated Novel", "Translations into
  Bengali"). Categories about translations **out of** Bangla ("Translations into Arabic", "Translations from
  Bengali") do not count: they put গীতাঞ্জলি and ঘরে বাইরে in the genre. Such a category outranks a recorded Bangla
  original, which the build infers from Bangla editions that credit no translator (রুবাইয়াৎ-ই-ওমর খৈয়াম); or
- its original language is unknown, a Bangla edition credits a translator, its main author is a translated author
  (2+ Bangla editions credit a translator, and at least 30% do), and no category marks a Bangla original ("Poem-
  Bangla"). One stray translator credit, or the author's own name in another spelling, is not enough.

**Original language** (build `_original`, `author_languages`): it stays unknown rather than guessed. Two additions
with this rule: a work whose editions are all Bangla with no translator is not called a Bangla original when a
category says it was translated into Bangla; and a work whose only author has exactly one writing language on
Wikidata (P1412) other than Bangla takes that language (Ruskin Bond, Khushwant Singh: English; Zahir Dehlvi: Urdu).
Measured 2026-12-15: 313 such authors, about 1,050 listed works with an unknown original; every South Asian author
among them (9) writes in that language.

A category such as "Translated & English" alone puts nothing in: the book must have a Bangla edition. Translations
of a Bangla book into other languages stay on that book's page (its translations), not in the genre. The rule is
SQL in `serving.book_search` (`sql/002_serving.sql`, CTE `tr`), which adds the subject "Boi-O: translated into
Bangla"; the app's genre is that marker (`lib/genres.ts` `mark`). Measured 2026-12-15 on listed works: 2,025 → 4,445;
108 left (Bangla originals, English-language books), 2,528 joined (classics, Islamic and self-help translations
without a category); 30 random joins read, 29 translations, 1 a retold English tale.

## Genres (D-073)

The app maps raw categories to genres by rules (`src/lib/genres.ts`). `genres.py` corrects single books in `catalog.work_genre`:
`add` a genre ("Boi-O genre: philosophy") or `drop` a category that is wrong for the book. `serving.book_search` applies the live
rows, following merges; the build never touches the table. Precision over recall: no signal, no genre.

| Signal | Rule |
|---|---|
| Votes (`votes`) | Each edition's shop or library record votes with its category. In a book with 5+ such editions, a genre that at most one of them, or a tenth, gives is taken off. Not the qualities a single shop may notice (classics, romance, horror, historical, SF, humour), not a genre the title names, and Novel stays on a thriller |
| Class number (`lc`) | Library of Congress class of an Open Library edition (BP Islam, HB–HJ economics, N art), only for a book with no genre. An author number (PK1718) says nothing about the form |
| Title (`title`) | A word that names the form or subject (কবিতাসমগ্র, মুক্তিযুদ্ধ). Not when the title is *about* the form (কবিতার কথা, উপন্যাসে নারী), not a subject word on made-up writing (রাজনৈতিক গল্প), no subject for textbooks |
| Author (`author`) | A book with no genre and one author, who has 5+ books of known genre with 90% in one. Never essays, history, biography, politics or science |
| By hand (`checked`) | `genres fix FILE --tag ai:genres-<n>`. Wins over the rules: a genre dropped by hand is not added back. In batches (most popular first): two readers answer the same list without seeing each other, `-` when they do not know the book; what both say is used, what only one says needs a second look |

Run `genres plan --out DIR` and read the samples before `genres apply`; after a build, `genres apply` again (it replaces the last
rules run) and refresh serving. `genres revoke --tag` takes a run back.

## Topics (D-125)

What a book is set in or about, finer than a genre: an event, a period, a place, a person, a belief, a theme. The rules are in `topic_rules.py`, the command is
`topics.py`, names and groups are the app's: `src/lib/topics.ts` (same slugs, a test compares them).
A row of `catalog.work_genre`, action `add`, subject "Boi-O topic: <slug>"; `genres apply` leaves these rows alone.

- **The rules only propose**, from words in the title and library subjects. Only 8% of the books have a text, so the text is not asked.
- **Every list is read before it is written.** `topics plan --out DIR`, read by `catalog/briefs/topic-reader.md`, then a file of what to take out and what to add (`catalog/briefs/topics-2.jsonl`), then `topics apply FILE --read DIR --tag ai:topics-<n>`. Only books on the lists in DIR are taken: one imported since was read by nobody.
- **A person's topic** holds books about them, not by them; Lalon is the exception, since his songs are only found in collections.
- **Take out:** the word means something else (মেঘে ঢাকা, Indigo the novel, বনপলাশির পদাবলী), the topic is only a boundary of the title ("from Plassey to 1971" stays under British rule, "up to Plassey" does not), a book on literature that merely calls itself old.
- **Add** a well-known book whose title says nothing (কালবেলা, The Book Thief), only when it is certain.
- Partition is 1947; বঙ্গভঙ্গ of 1905 belongs to British rule. Histories of Dhaka University are not "Dhaka".
- A topic is offered from 15 books (`TOPIC_MIN`).
- No topic for what every second novel has (love, mothers, ghosts, detectives) and none that repeats a genre.
- A new topic: a rule in `topic_rules.py`, an entry in `topics.ts`, the reading. `topics revoke --tag` takes a run back; both show after a serving refresh.

## Book types

A work's type (`work.kind_hint`) decides where the app lists it and what readers can do with it. The app reads one map, `src/lib/book-types.ts`; change a type's rules there only.

| Type | `kind_hint` | Where | Log / progress | Rate | Review | Highlight | Shelve |
|---|---|---|---|---|---|---|---|
| Book | NULL | everywhere | ✓ | ✓ | ✓ | ✓ | ✓ |
| Scripture | `scripture` | search and the "Sacred texts" page only | private | — | — | — | ✓ |
| Study | `academic` | the "Study & reference" group in search, the Study page, a tab on author and publisher pages | ✓ | — | — | ✓ | ✓ |
| Reference | `reference` | listed, not in Discover, rails or "popular" | — | ✓ | ✓ | — | ✓ |
| Report / document | `report` | the same group in search; own tab on the publisher page | — | — | — | — | ✓ |
| Periodical (magazine issue) | `periodical` | the same group in search | — | — | — | — | ✓ |

**Scripture** (D-121): one page for each text of **our own list**, `src/lib/sacred-texts.json`; nothing a shop says makes or changes one.
- **The list** names every text we show: faith, group, name in both languages, other names people search by, a short About, and a credit only where the
  tradition names one person (a hadith's compiler, Vyasa, Valmiki). A text has its page whether or not we hold a copy.
- **A record of the text itself is filed under it** (`{"action": "sacred", "id": …, "text": "al-quran"}`, undone like any other): whole or a part, the original or
  a plain translation, whoever translated it. Its translator, publisher, year and ISBN stay in the core and are shown nowhere, so a page of editions stays
  possible later. An ISBN or a shop's name for it finds the page.
- **Not the text:** a tafsir or commentary, a retelling (Krittibas, a children's Mahabharata), verse of a modern poet after it, a modern person's selection by
  theme, a book about it. Those are books. In doubt it stays a book and is asked about.
- **Two readers who do not see each other** say it is the text before it is filed; never title words. `python -m boio_catalog.sacred unfiled` lists what nobody has read
  yet (after every import too); a book gets `{"action": "not_sacred", "ids": […]}`. A book typed `scripture` and not filed is hidden until it is.
- **A new text:** a line in the list, its About checked against sources by a second reader and shown to the owner, then `python -m boio_catalog.sacred make`.
  A text's `id` and `slug` never change.
- **The About** has one pattern for every faith: what it is, what its believers hold (said as theirs), what is in it. No disputes, no dates scholars argue over,
  nothing on other faiths.
- **The page:** name, our cover, credit if any, About, the private reading log. No translator, publisher, year or editions, on any card either.

Islam comes first on the Sacred texts page, the others by English name; in each, its main texts first, then its groups.
**Covers:** ours, never a shop's picture (`public/sacred/`), without letters: the name is set on them in the reader's language. Each of a faith's main texts has its own; every
other text has a plain one in its group's colour (`plain/<faith>-<group>.svg`: a new group needs one). No figures of any person on them.
**Names:** a sacred text shows its English name when English is chosen, unlike a book, which has one title in both languages (D-118).
**On a public shelf** only the owner sees a sacred text: others get the shelf without it.

**Who made it.** The line under a title names the first there is, with the role: author, organisation, editor or compiler, translator, publisher.
"Unknown author" only when a source says so; a folk work is "Traditional". A name is never guessed to fill the line.

Order when several apply (`text.book_type`): periodical, report, academic, reference.

- **A report** (`text.is_report`) needs both: its main publisher is an **institution** (publisher kind, "Publishers") and its title names a report. Strong words count alone: প্রতিবেদন, রিপোর্ট, গেজেট, জরিপ and শুমারি (also closing a compound: ব্যয়জরিপ), Report(s), Census, Proceedings, Yearbook, Gazette, Working paper, Policy brief. Weak words (সমীক্ষা, Survey, Baseline, Evaluation, Assessment) need a year in the title: Bangla Academy's বাংলা কারক সমীক্ষা and the Asiatic Society's সাংস্কৃতিক সমীক্ষামালা are studies. Never: books about writing reports (টেকনিক্যাল রিপোর্ট প্রণয়ন, Report Writing), a trade house's "রিপোর্ট" (মুহিতের গোয়েন্দা রিপোর্ট is a novel), or any work a seller files as fiction or poetry. Measured 2026-12-11: 447 works; 40 of 40 random ones right; all Bangla Academy hits checked.
- **A reference work** (`text.is_reference`): অভিধান, ডিকশনারি, বিশ্বকোষ, এনসাইক্লোপিডিয়া, শব্দকোষ, পরিভাষা as bare words (অভিধানের বাইরে is a book), Dictionary, Encyclopedia, Thesaurus, Glossary, Lexicon; Atlas only as "Atlas of …" or "World / Colour / Pocket … Atlas" (Atlas Shrugged, Cloud Atlas are novels). A fiction or poetry category vetoes. Measured 2026-12-11: 1,361 works; 30 of 30 random ones right.
- Readers' data follows the type: an app write that the type does not allow (a rating on a report) is refused by the API, not only hidden on the page. If a book's type changes, what readers gave it stays stored but is not shown or counted, and the book still saves.
- **No book at all** (2026-12-28, D-121): colouring books, planners, registers and logs, calendars and prospectuses are left out; single issues are periodicals; yearly reports and abstracts of a meeting are reports. Primers to read and colour, handwriting and drawing books stay.
- A type chosen by a person wins over the title rules, and where the book shows follows from it (`core_pages2.listing`); a widely read report (a commission report sold as a book) can be made a book.

## Anthologies

A work is an **anthology** when it is marked `together`, or when 4 or more people are its **main authors** (`serving.work_author`: an "author" credited on a strict minority of editions, usually an editor, does not count), or when it is a collection outside any series whose Contents (`catalog.work_content`) name 2 or more authors. Served as `serving.book_search.anthology` (`src/server/catalog/db.ts` `ANTHOLOGY`, `getWork`).

- **`together`** (D-127, 2027-01-01): one volume that binds separate works of two or three writers (সী উলফ, কালো তীর, প্রাইড অ্যান্ড প্রেজুডিস). The number of authors cannot tell it from a book written together, so a reader says so: `{"action": "set", "entity_type": "work", "id": …, "field": "together", "value": true}`. Not marked: co-authors, letters between two people, a book the writers put out jointly, one writer's text with another's commentary. New volumes: `python -m boio_catalog.together` lists those nobody has read yet.

- **Book page**: the credit line names the editors ("সম্পাদনা: X" / "Edited by X") when any are credited, else the first two authors and "সহ আরও N জন" / "and N others" (three or fewer are all named); everyone is listed under "লেখকসূচি" / "Contributors". About the author shows the editors (catalog people) only, never a tab per writer. Ratings and reviews stay with the anthology.
- **Author pages**: an anthology they wrote for (not edited) is listed under "যে সংকলনে আছে" / "Appears in", not in their books, their book count, More by this author, a genre's top authors, or their genres. An editor or a translator keeps it in their own list.
- A co-written textbook or report with 4+ authors counts too (Corporate Finance, a four-author nursing manual): the display rule suits it as well.
- Measured 2026-12-11: 1,308 works (1,222 with 4–9 main authors, 86 with 10+; 817 listed, 488 unlisted, 3 hidden); counting every author credit instead would add 40 classics with stray credits (ঠাকুরমার ঝুলি, গীতাঞ্জলি, রবিনসন ক্রুসো), so main authors only. 138 of the 1,308 credit an editor. 3,450 people author a listed anthology; রবীন্দ্রনাথ ঠাকুর has 11 (ইস্কুলের গল্প, কালজয়ী লেখকদের পাঁচটি উপন্যাস …, all real anthologies). The Contents rule matches 42 collections, all তিন গোয়েন্দা volumes (several writers inside one series: not anthologies), so it marks none today. A random sample of 30: all 30 really credit 4+ authors (22 textbooks, exam guides or reports, 8 anthologies or co-written books); 0 wrong.

## Pieces

A **piece** is a poem, short story, novella or essay. It is **not** a catalog work: no editions, logs, ratings, reviews or highlights; readers can only heart it (an experimental signal of which famous pieces they care about; never on books). Levels: a book (`catalog.work`) → a piece listed in a book's Contents → a **notable piece with its own page** (`catalog.piece`, `/piece/<slug>`). Code: `boio_catalog/pieces.py`, storage `sql/010_pieces.sql` (README "Pieces").

**Who gets a page** (experimental scope: famous pieces by Bangla writers, from Wikidata):
- its own Wikidata item is a poem (Q5185279), short story (Q49084), novella (Q149537) or essay (Q35760): by P31, P7937 (form of creative work), or P136 essay on a literary work (Q7725634). Most Bangla items say "literary work" with the form in P7937. A novella also typed short story is a novella; other mixed kinds are skipped;
- its only author (P50) is a catalog author with that QID (of the people holding a QID exactly one has author credits) who writes in Bangla: half or more of their author-credited editions are Bangla with no translator;
- it is in Bangla (P407 / P364 Bengali; when no language is stated the author must also have a Bangla name: কালিদাস's Sanskrit poems are out) and has a Bangla label (the page title);
- it is notable: a Bangla or English Wikipedia article, a Bangla Wikisource text, or a source that places it in a catalog book;
- **it is not already a catalog work** (user, 2026-12-11): a work matched to its own item, or a work (not a collection) of the same `title_key` whose only main author is the author, is its own book (দেবদাস, সোজন বাদিয়ার ঘাট) or a book named after it (বনলতা সেন, ছাড়পত্র). No page: the book page stands for it (ratings, no heart), and collections link to that book. If such a book appears after a build, `pieces apply` sets `piece.work_id` and `/piece/<slug>` redirects (308) to the book for good;
- capped (`--cap 1000`, most Wikimedia sitelinks first). "3+ collections' contents" will also qualify a piece once Contents cover enough books (today 529 Contents lines, mostly series volumes).

**Appears in** (`catalog.piece_in`), the author always a main author of the book, the book not hidden:
- `published_in`: P1433 names a Wikidata item matched to exactly one catalog work;
- `contents`: the book's Contents list the title (`title_key`), shown as a link on that Contents line.
- Never from a title alone: a poem and a story can share a title (রবীন্দ্রনাথের "ছুটি" poem and the story's own book), so an eponymous book is not a link.

**Appears in from editions** (2026-12-11): Bangla Wikisource records each printed text of a piece as a Wikidata *edition* item (P629 → the piece) that names the book it was printed in (P1433; that volume's P629 is the book as a work). `pieces editions` fetches them; the piece is linked (`evidence = edition`) to the catalog book of that Bangla title (volume note dropped: "গল্পগুচ্ছ (প্রথম খণ্ড)" → গল্পগুচ্ছ) whose only main author is the piece's author, when exactly one such book exists (or exactly one collection among them). A link makes a piece notable. Measured: 3,316 items, 3,398 editions; 634 edition links + 349 published-in links; random samples of 15 + 15 links, 0 wrong. Cap raised to 3,000 (user: classic writers as fully as found).

**From book contents** (2026-12-12, `piece-lists`, code `boio_catalog/piece_lists.py`): for authors whose poems and stories have few Wikidata items (in copyright: কাজী নজরুল ইসলাম had 3), pieces come from the contents of their books. User: "ensure verification that appears in are correct or these are really by nazrul". Checks, all required:
- **the book**: its Wikidata item names the author as its only author (P50); its Bangla Wikipedia infobox, if it names an author, names this author; no novel, play or song book (infobox genre). The link needs exactly one visible catalog work of that title (title_key) whose only main author is the author. Two Wikidata items of one title by the author (article item and Wikisource edition item) count as one book;
- **the piece**: an item of a contents list (Wikipedia: the list items, top level only, directly under a contents heading: কবিতার তালিকা, কবিতাসমূহ, গল্পের তালিকা …; Wikisource: the links of a first edition's printed table of contents). The title must be Bangla letters only, at most 8 words, not a heading word, not a count ("৮টি গজল"), not a translation (Hafiz, Khayyam), and not broken letters. When the book has both lists, both must name it (title_key, phonetic key or close letters). A title in only one list is held. Kind comes from the heading, or the book's genre, or the catalog book's subjects when they name exactly one kind. A short title (under 3 words) in two books is held unless a list notes the other book. Not a piece if it is already a catalog work (pieces rule). An existing piece of the author with the same title_key is reused and gets the link;
- **title shown**: Wikipedia's modern spelling, both spellings searchable; the printed title when the two matched only as close letters (জাগর তূর্য্য, not Wikipedia's জাগর সূর্য);
- **evidence levels**: `wikipedia+wikisource` and `wikisource` (checked against the printed contents): `apply --printed-only`. `wikipedia` alone (the book is the author's, the titles checked against nothing else): `apply --list-only`, its own run tag, and only pieces linked to a catalog book (user 2026-12-12: "as long as the contents map to actual / verified catalog book"). Where both lists exist, about 1 Wikipedia item in 22 was wrong (not in the book, or misspelled). Hand fixes of a typo: `TITLE_FIX`.
- Measured 2026-12-12 (নজরুল, `wp:lists-1`): 14 books with lists. 38 pieces applied (31 poems from অগ্নিবীণা and ফণি-মনসা, 7 stories from রিক্তের বেদন), 41 links (with the 3 existing pieces বিদ্রোহী, প্রলয়োল্লাস, রক্তাম্বর-ধারিণী মা). Then `wp:lists-2` (`--list-only`): 158 pieces (153 poems, 5 stories) and 171 links, from 11 books (চক্রবাক, জিঞ্জীর, ঝড়, সন্ধ্যা, দোলনচাঁপা, বিষের বাঁশি, নতুন চাঁদ, নির্ঝর, ছায়ানট, সাম্যবাদী, ব্যথার দান). Held: 1 Wikipedia item not in the printed book (অন্তর-ন্যাশনাল সংগীত), 1 wrong spelling found by the check (জাগর সূর্য), 1 broken title, 9 Hafiz translations, 3 short titles in two books. Undo: `piece-lists revoke --tag wp:lists-2` (Wikipedia-only), `--tag wp:lists-1` (printed).

**Read free** ("বিনামূল্যে পড়ুন"): only a Bangla Wikisource page that holds the text (an edition's page; never a "রচনা:" page, which lists editions and holds no text: all 140 links before 2026-12-11 were such lists) of a public-domain text: the author died before 1955 (Bangladesh: life + 60 years). A death year unknown is not public domain.

- Measured 2026-12-11 (`pieces plan`): 4,925 Wikidata items by 593 Bangla-writing catalog authors with a QID; 173 pieces (124 poems, 21 stories, 5 novellas, 23 essays; রবীন্দ্রনাথ ঠাকুর 78, সুকান্ত ভট্টাচার্য 51, বঙ্কিমচন্দ্র 10, শহীদুল জহির 6 …); 139 with Read free. Skipped: 177 already catalog works (64 stories, 62 poems, 31 novellas, 20 essays), 2,913 not notable, 1,607 with no Bangla label, 52 not in Bangla, 3 with several authors. 3 Appears-in links, all `contents` (Feluda collections). Wikidata rarely says where a Bangla piece was published (no P1433 hit). Samples: 30 + 30 random pieces, 0 wrong (title, author, kind); all 3 links right; 30 random "already a work" skips: 28 the piece's own book, 2 a play of the same name by the same author (মুক্তির উপায়, প্রায়শ্চিত্ত: a missed page, not a wrong one).
- **Read here** (2026-12-11): a public-domain piece's text is shown on its own page, from `catalog.piece_text`, fetched once from its Bangla Wikisource page (`pieces pages`, MediaWiki `action=parse`, kept in raw `wikisource_piece_page`), never at page-view time. `pieces texts` keeps only the text: paragraphs, poem stanzas and line breaks with their indents, centred / right lines, headings, emphasis; it drops the Wikisource header and footer, page numbers, images, footnotes, styles and links (text kept), and the first line when it repeats the title. A page that is mostly links (a table of contents), the index of a work in parts (it links to 2+ of its own subpages: ব্রজাঙ্গনা কাব্য) or under 40 letters is skipped. Measured 2026-12-11: 1,903 public-domain pieces with a text page → 1,897 texts (5 indexes, 1 too short; 1,615 poems, 123 stories, 1 novella, 163 essays), 13.4 MB in all, median 1.9 KB, 90th percentile 17 KB, largest 169 KB; random sample of 30: 0 broken. 29 recordings (28 Tagore stories read by Paramanu Sarkar, CC BY-SA 4.0; Tagore reciting দুঃসময়, public domain), all checked. The stored fragment uses a closed vocabulary that the app checks tag by tag again before rendering (anything else: not shown). Credit in the page's info popup: "Text: Bangla Wikisource" with a link to the page, "Public domain". Only while `public_domain` holds.
- **Listen** (2026-12-11): recordings embedded in that Wikisource page, Wikidata P51 (audio) on the piece, or a Commons "Spoken Wikisource - Bengali" file used on the piece's own or an edition's Wikisource page (never matched by title), when Wikimedia Commons says Public domain, CC0, CC BY or CC BY-SA (never -NC / -ND, never unknown). Stored with file, licence, reader (Commons "Artist") and duration in `catalog.piece_audio`; played with `<audio preload="none">` (nothing loads before play); reader and licence in the info popup.
- **Order** of an author's pieces (author page list, full list `/piece?by=<person id>`, previous / next on a piece page, which stays within one kind): year first published, then pieces with no year by Bangla title (ICU `bn`). "Most loved" (hearts) is an optional sort on the author page, which carries the author's 100 most famous pieces (Wikimedia sitelinks) and links to the full list.
- **Revoking**: every row carries its run tag (`wd:pieces-<n>`; texts `ws:texts-<n>`, recordings `ws:audio-<n>`: `pieces revoke-media --tag <tag>`); `pieces revoke --tag <tag>` sets `revoked_at` (rows, ids and slugs are kept; pages 404). Slugs never change or get reused.
- Persistent: build never truncates `catalog.piece` / `piece_in`; work and person ids are followed through `catalog.redirect` (views `catalog.piece_live`, `piece_in_live`), a hidden or vanished book is not shown. Re-run `pieces apply` after a build to pick up new books (and redirect pieces that became books).

## Trivia

"জানেন কি?" / "Did you know?" on the book page: short facts about famous works. Code `boio_catalog/trivia.py`, storage `sql/011_trivia.sql` (README "Trivia"). **Precision over recall, and interesting over routine**: no fact is better than a wrong or a dull one.

- **Facts from data only.** Each fact is a template sentence in Bangla and English built from Wikidata claims (CC0) or a catalog count; never free AI text, never an opinion, a quote or a plot fact (no spoilers). Each stores its basis (`wikidata:P144`, `catalog:publishers` …) and the QIDs it rests on. Sources are not named on the page.
- **Which works.** Listed books (not academic, report, periodical or reference) whose main author has a Wikidata QID, plus the 3,000 most popular listed books (catalog counts only).
- **Matching a work to its item.** Build's own Wikidata match, else an item whose author (P50) is the work's main author's QID, that is not an edition (P629), is book-like (novel, play, poetry or story collection, written / literary work, series …) and is **never a poem, a short story or a song** (a book named after its title poem is not that poem), with a Bangla or English label or alias equal by `title_key` to the work's title, romanized title or original title. One to one only: an item matching two works of the author, or a work matching two items, is skipped. A pair a person rejected (`not_work_wikidata`: চিত্রা, the 1896 poems, is not Chitra, the 1913 English play) is never matched, by build or here.
- **Interest score**, shown when 50 or more (`TRIVIA_MIN_INTEREST`): adaptation into film, TV, play, opera … with director and year (P144 based on / P4969; 90); banned or censored (P793; 85); a real award won by the work, with its year (P166 + P585; 80); a famous character's first appearance (P4584, a character item with 3+ Wikimedia sitelinks, the best known three; 75); serialised in a periodical (P1433 naming a magazine or newspaper; 70); a "best books" list (P166 values that are lists: Le Monde's 100 Books of the Century; 55); inspired a notable work or was inspired by one (P941, the other work with 5+ Wikimedia sitelinks; 65 / 60); translated into at least 10 languages (Wikidata edition items' languages; 60). **Stored, not shown** (already on the page or plain metadata): first-publication year (20), setting (30), "published by N publishers" (catalog count, 5+; 30). A work with only routine facts shows no block.
- **Not stated**: an award given to a person or a production, never to a book (Nobel, Jnanpith, Goethe Prize, Bangla Academy Literary Award, Ekushey Padak, Tony, Olivier, Grammy …); an award dated outside first publication −1 … +5 years (an illustrated edition's medal on Alice); a first-publication year when Wikidata gives two; adaptations of unknown medium. Three or fewer adaptations of one medium are named; more are counted ("at least N films, among them A (year) and B (year)": the two best known, by Wikimedia sitelinks, never called first or last).
- **Shown** as a small card under About this book: the 3 strongest facts, the rest behind "আরও" / "More"; hidden when none. Pieces and author pages: later.
- **Revoking**: every row carries its run tag (`wd:trivia-<n>`); `trivia revoke --tag <tag>` sets `revoked_at`. Persistent: build never touches `catalog.trivia`; work ids are followed through `catalog.redirect` (view `catalog.trivia_live`). Re-run `trivia plan` / `apply` after a build: ids are stable, counts refresh, facts no longer made are revoked (`superseded`).
- Measured 2026-12-11 (`wd:trivia-1`): 31,131 works in scope (874 QID authors' listed books + the top 3,000); 1,928 matched to a Wikidata item (471 by build, 1,457 by author + title; skipped: 193 items matching two works, 47 works matching two items, 17 items already on another work; 15,912 author items not book-like). 3,068 facts stored on 1,703 works; **890 shown on 504 works** (adaptation 642, award 108, best-books list 37, inspired 29, first appearance 25, serialised 24, translated into 10+ languages 20, inspired by 5; banned: none in Wikidata). 1,199 works have only routine facts and show no block. Classic Bangla works shown: পথের পাঁচালী, দেবদাস (17+ films), চোখের বালি, তিতাস একটি নদীর নাম, লালসালু, আরোগ্য নিকেতন (Rabindra Puraskar 1955) … Three random samples of 30 shown facts read against Wikidata: the first two found wrong kinds of fact (lists and person-level prizes as "won", an illustrated edition's medal, concepts as characters, stub labels such as a director "বি", English text falling back to Bangla when the English label is Wikidata's "mul"), all fixed by rule; the final sample: 0 wrong. 30 random title matches: 0 wrong.

## Editions

Which edition a reader sees (D-034). An edition is a printing *or* a translation, so the language
comes first:

1. **The reader's own edition:** the one picked on the page (`?edition=`), else the one they tagged
   when they logged or reviewed the book.
2. **Language:** Bangla editions if the work has any (the original or a translation, every
   translator alike); else the original language; else all.
3. **Data level** within that language: cover and ISBN, then cover only, then ISBN only, then
   neither.
4. **Daily rotation** among the editions tied at the best level, ordered by edition id:
   `serving.daily_pick(work id, n)` hashes the work and today's date (Asia/Dhaka), so everyone
   sees the same edition that day and every tied edition gets its turn.

Discover covers follow the same rule (`book_search.cover_urls`, rotated by `serving.daily_cover`).

**Covers** (D-061): Open Library and Rokomari covers, shown as small copies in Boi-O's own storage.
- `covers mirror` fetches each cover once (listed works by popularity first) and keeps two WebP thumbnails, 128
  and 256 px wide, named by the sha256 of the source image (`clean.cover_file`). `covers apply` (also run by
  build) sets `catalog.cover.file`; the app shows the file, and an outside URL only for an Open Library cover not
  copied yet. A Rokomari cover is never shown without our copy (no hotlinking a store).
- Not a cover: an image that does not decode, a side under 80 px, a blank image, a height/width ratio outside
  1.1–2.2, or one image on 5+ works (a store placeholder). They are dropped from `catalog.cover`.
- `rejected` (set by a person or the curator, with a note: wrong book, tilted, a photo of the book, a removal
  request) drops the cover and is never fetched again; setting it back to `ok` undoes it.
- Rokomari's blank blue book is not a cover either (`covers.is_blank_book`): it is saved as many slightly different files, so it is known by its look, not by its checksum. New covers are checked as they come; `covers blanks` checks the stored ones. Measured 2026-12-24 over 95,718 pictures: 13 versions, no real cover near them.
- Rokomari covers carry a watermark: any other cover wins, for an edition and, within the best data level, for
  a work's rotation (`serving.book_search`), so publisher uploads and Open Library covers replace them as they arrive.
  Rokomari has given permission to show its covers without the watermark: the watermark-free copies in
  `.data/covers_recovered` (same names) are served for Rokomari covers only; other sources keep our own copy
  (`covers serve` → `.data/covers_serve_new`, hard links; `push` uploads that). Without such permission a
  watermark is never removed or cropped (it names the source).
- **A Rokomari cover is never handed out with its mark** (`cover_marks.py`). The measured mark is subtracted from Rokomari's own file,
  so the picture below comes back; it is not smudged over.
  - `covers mirror` does it for each new cover, before the cover counts as stored. If it fails, the cover waits as `error` and is not shown.
  - A cover under a solid white band cannot be got back: it becomes `rejected`, and the book gets its drawn cover.
  - `covers serve` leaves out and names each Rokomari cover without a clean copy; `covers push` stops. `covers treat` makes the missing ones.
  - Rokomari's files stay in `.data/covers_original` (a better method will need them), the measured marks in `.data/cover_marks`. Neither
    can be made again from our small copies: never delete them. Doubtful results are listed in `covers_recovered/_to_check.csv`.
  - On 185x265 covers the shop's name as an outline lies at any place, in three drawings, so it is looked for over the whole cover; the round
    logo in the corner fits less well on busy artwork, there its edges decide. The name on a grey band has five measured places. Not removable: an outline printed solid (nothing left below); such a cover is set to `rejected` by hand, like a white band.
  - The check asks for a clean copy, it does not see whether the mark is really gone: a kind of mark nobody measured gets no flag. So look at a sample.
  - After a new kind was measured, the old covers are treated again in two steps: `covers treat --again FOLDER --size 185x265 --without strip,corner`
    writes only covers where a mark was found that was not found before; look at them; `covers treat --swap FOLDER` keeps the old files in
    `FOLDER-before`, compares them, and only then replaces. Same file names: a browser and the CDN keep the old picture until they are told.
- **Publishers' own sites** (`sources/publisher_sites.py`, `clean.publisher_media`): a site author is a person when
  exactly one person credited as author on that publisher's editions has the same Bangla or Latin name
  (`catalog.norm`); a site book is an edition when one of that publisher's editions has the same title and its work
  credits the site's author, in exactly one work. Measured 2026-12-21 on Kathaprokash: 259 of 468 authors, 519 of
  1,341 books; 15 + 15 sampled, all right. Unmatched ones are not guessed (spelling differences stay out).
  `covers apply` adds them: covers as source `publisher`; photos only for people with no Wikidata photo.
- **Books printed wider than tall** (`covers.LANDSCAPE`): a landscape picture is refused as a banner or logo, unless its
  address is on this short list, added after a look at the picture. It is shown whole and upright, with blurred bands
  above and below: turned on its side the title cannot be read, and a crop cuts names off. A **square** cover from Open Library
  (height at least 0.88 of the width: picture books, audio boxes) is kept and framed the same way; a shop's square picture is a logo.
- **Publishers' own shops** (`sources/site_books.py`, D-077): each book page gives facts (title, people, ISBN, year,
  pages) and the cover's address; descriptions are never kept. Each book becomes a `purok` record (`basis: source`, the
  page as its evidence, id `site:<site>:<page>`). One reader per site, slower where asked; a site that answers 403 or
  429 is left alone. How a book is matched:
  - to an edition we hold: the same ISBN with a similar title or the same person; the same title and person; a title of
    its own (3+ words) at that publisher. People are compared without titles (ড., বিচারপতি, মোঃ) and with small spelling
    differences. It `joins` that record: it fills blanks, never replaces a value, and brings the cover.
  - a reprint (another ISBN, or a year more than one apart) is another edition of the work, never an ISBN on the old one.
  - an ISBN we hold on a different book by different people is left out (the registry's word stands).
  - an ISBN the site shows on two books is left out, and so is one that differs from the national registry's for the
    same printing. A 13-digit ISBN with a year before 2005 loses the year (it is the first edition's).
  - a shop that sells other houses' books too: only its own are taken; one it does not label can join, never be new.
  - sites whose rules (robots.txt) refuse AI readers by name are not read, under any client name.
  - a new book needs someone named; the same short title with other names, a package or a whole set is skipped, not guessed.
  - A book we held and left out (one shop only) is listed then: its publisher is the second source.
- **A line of ours from a list or a scan** (`purok.other_edition`) joins an edition of the same book only when it can be that
  edition: another named translator, or a printing more than five years before the ISBN's registration, is another edition of the
  same work, with its own translator (Dinesh Gangopadhyay's অলিভার টুইস্ট beside Asif Mahtab's).
  - one edition of ours, one page: when two pages match it the title nearest ours keeps it, the same book again is left
    out, another book stands alone. Annuals of two years ("একুশের প্রবন্ধ ২০২১", "২০২২") are two books. An edition of
    ours without a publisher is joined only when its number or year agrees.
  - who made a book is read, not guessed: unclear ones are settled by a person from the page and the cover (`--fixes`,
    kept in `.data/catalog/publisher-sites/fixes.jsonl`). `credits` in a settled book means its cover was read: those
    people replace ours. What cannot be settled waits in `catalog.review_queue` (kind `site_book`) and is not listed.
  - a picture a site uses for two books is not a cover.
  - a shop may show a store's pictures as its own: look at a sample before taking covers. Jhingephul's carry Rokomari's watermark
    (14 of 15, 2026-12-23), so only its facts are taken; Ittadi's and Annesha's are their own (80 of 80).
  - what a person did is often typed into the name ("ক খান সম্পাদিত", "অনু:ক খান", "ভূমিকা : ক খান"): it is read as the role, and a foreword's
    writer is nobody (`site_books.roles_in_names`). A shop's plain "author" of a foreign classic is its translator: read the list, use `--fixes`.
  - pictures smaller than the copy we show (Abosar, APPL: under 180 px wide) are used only for an edition without a cover.
  - Patra Bharati's shop has English-letter titles and names nobody: a book is matched only when its ISBN is ours and the
    romanized titles agree (268 of 279 agreed; most of the rest were mixed-up ISBNs, e.g. "Chanakya" on আমি প্রেম করেছি).
  - a `purok` record is never evidence that two different names are one person or one publisher (`build.one_name_edges`):
    shops put the translator where the author goes, and two such books are enough to fuse the two. A shop's spelling joins the
    author of the same edition only when the two sound alike, the name is not a common one, and they are not two people
    we already hold by Bangla names (`build.link_alike`); a spelling only shops use never makes a name common or ambiguous.
  - on an edition we hold, the page adds the people that are missing and never changes who did what: its "author" whom we know as
    the translator or editor is not an author, and people other than ours are left out. Only a page that names author and
    translator apart, or credits a person checked, corrects ours (`purok.set_credits_right`). Names are compared by sound across scripts:
    "Manish Roy" of a library and মণীশ রায় of the shop are one person.
- **Which picture came from where**: `clean.cover_file` (key = file name, source, address, date); `.data/covers-sources.csv` is the
  same list for people, made again by every `covers mirror`, `serve`, `takedown` and by `covers sources`.
- **Which cover wins**: the publisher's own, then Open Library, then Rokomari (the fallback). Publishers' covers are low
  resolution, for discovery, while the app is small and until a partnership; they go when asked:
  `covers takedown publisher|work|url|site VALUE --reason "…" [--yes]` removes them from the catalog and our storage,
  keeps every later build and mirror from bringing them back, and `covers push` removes them from the bucket
  (`covers restore ID` undoes it).
- **Author photos**: the same files and checks, cut to a square around the face (OpenCV face finder; the top square when none is found; a head the photo itself cuts stays cut), 128 and 256 px; CC BY / CC BY-SA ones shown with a © link to the Commons page, only when the facts box says not living (`enrich.CREDIT_LICENSE`),
  `profile.photo.copy`. Wikidata portraits (`covers photos --top N`): public domain / CC0 shown; other free
  licences and living people stored only (tier 3). A publisher's own photo is shown for a living author.
- Low resolution on purpose: never a full-size copy.
- **Taken down for a rights holder** (D-078): staff confirm who asked, then every stored cover of the editions showing it
  is blocked (`cover_block` with `file` and `edition`), whatever the source. No later source may fill that edition again.
- Never in an ad or a paid placement without the publisher's consent (D-078).
A work whose chosen language has no cover gets the generated cloth cover, not another language's.
A confirmed wrong cover (a reader's "wrong cover" report, approved by staff or the curator) is a `set cover = null` patch on each source record carrying that URL (`clean.patch`), or a `cover_block` decision on the URL when no record is found (README "Decisions"). A confirmed wrong author is likewise a `drop` patch of that name on each record crediting the person (`catalog.credit_source`), else a `drop_credit` decision.

Never used to pick: publisher, partner status, payment, sales, or how often an edition is read on
Boi-O (it would feed itself).

The page shows store links and seller prices only for partner sellers (`PARTNER_SELLERS` in
`src/server/catalog/db.ts`, empty for now). The registry list price shows with its year.

**NANL dates** (`build._reg_date`): the registry's "Year" is a typed registration date and is
believed only when it is ISO, 1970 or later, and not after the record was read. Slips (9999-08-09,
0024-01-12, 12024-01-12, 2123-02-01, a future 2027-01-01) leave the edition with no registration
date, and its list price is dated by when the record was read. A publication year from NANL is
dropped past the year after it was read. Measured 2026-12-12: about 1,900 editions had a price date
outside that range.

Format (paperback, hardcover, e-book, audiobook) shows as a badge only when a source states it
(Rokomari title, Open Library). The national registry has no binding field, so about half the
editions have none. Never inferred from price or pages: "Suggest an edit" and librarians fill it in.

**Ebooks and audiobooks** (D-115) are editions of the book. A line of ours for one (`kind: edition`) names its format, an ISBN of
its own and the book's line (`edition_of`), and no author: it takes the book's title and never changes what the book is called, its
first year, publisher, popularity or shown edition; its cover shows only when no printed edition has one. A **narrator** is credited
only on an audiobook, and only when the record names them as one ("X (Narrator)", "read by X"). A narrator is a person apart from a
writer of the same name, except where the author reads their own book. From Open Library (`ol_formats`): English, unabridged, the
book's title, a stated format, one per publisher and format; an ISBN that a printed edition also carries is not an ebook's.

Credits are per edition (`catalog.contribution`). The page lists this edition's credits, and the
work's other credits folded under "Credited on other editions".

Readers may tag the edition they read and give it one optional 1–5 rating for how well it is made
(print, binding, editing). Star ratings and reviews stay with the book. Publishers see quality totals only once there are
5 or more ratings, with no names.

## Decisions

People's decisions (`/admin/catalog/review`, reader reports, owner edits) are stored in `catalog.override` and `catalog.decision` and must survive every build. README "Decisions" lists each kind and exactly what build does with it.

- Decisions beat rules: a `not_same_*` decision blocks a merge even when two kinds of evidence agree; a `same_*` / `merge_work` decision merges without evidence.
- Undone decisions (`revoked_at`) are ignored, never deleted.
- A `not_same_*` decision is a cannot-link pair: no rule (names, ISBNs, sound, Wikidata, titles) and no `same_*` / `merge_work` decision may put the two in one cluster. Build counts refused links. With `a_key` it splits one spelling (a name node) out of the cluster it was wrongly merged into: the node against the cluster's other names.
- Decisions find their entities again through `key_map` (name keys, edition keys), so they survive id changes. One that no longer finds its entities is counted and skipped, never guessed.
- A rule change must keep every live decision applying: after `build`, check that `same_*` / `merge_work` pairs share an id and `not_same_*` pairs don't.
- Owners change only subtitle, year, series and number, description and contents of their own books, never ratings or reviews.

## Checking a rule change

1. Run `build`. Only one at a time: peak memory is about 1.6 GB.
2. Compare counts before and after: works, people, and merges per rule (in `build:` stats).
3. Pull a **random sample of 30–40** new merges or links and read them. If any is wrong, tighten the rule and repeat until 0 are wrong.
4. Check the known cases: পথের পাঁচালী, দ্য আলকেমিস্ট, The Vegetarian, The Old Man and the Sea (no "Hemingway as translator"), ময়ূরাক্ষী, ১ম/২য় খণ্ড pairs, Microeconomics/Macroeconomics.
5. For visibility changes, read 30 random `hidden` and 30 random `unlisted` works.
6. Write the rule down here and in README.
7. Run `slugs` after any build that changed works (new works get slugs; existing slugs never change).

## External links

Outside resources shown or linked on pages (Open Library covers, Commons photos and audio, Wikisource text pages) can move or vanish (docs/11 §9). Measured 2026-12-11: 3,436 stored outside URLs; a sample of 40 all loaded.

- **On the page**: a cover that fails to load is replaced by the generated cloth cover, a photo is hidden, audio reports itself when it fails on play. The reader never sees a broken box.
- **Report**: the browser sends one beacon per URL per visit to `/api/catalog/link-issue` (URL, kind, entity; no user data). Only URLs the catalog stores are recorded (`catalog.link_issue`, `sql/012_link_issue.sql`); rate-limited; repeats count up.
- **Confirm**: `links check` re-tests reported links; **two failures at least a minute apart** (HTTP 4xx/5xx or no answer) = `confirmed`, one success = `ok`. `links sweep --sample N` tests a random sample of all stored outside URLs (weekly). At most one request per second per host; Wikimedia gets the project User-Agent.
- **Fix**: staff see "Broken links" on /admin/catalog. A curation session works confirmed links first: find the new location (Wikidata or Commons rename, Wikisource move, new Open Library cover id) or retire the link with a tagged, revocable decision; unclear → a person. A fixed link is set `fixed` with its `resolution`.
- `catalog.link_issue` is persistent: build never touches it (open review items are rebuilt by every build, so link issues don't live in `review_queue`).
