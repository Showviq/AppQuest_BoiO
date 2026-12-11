# Catalog rules

These are the rules to follow when changing how the catalog merges, splits, lists or hides works. [`README.md`](README.md) explains how each rule is implemented. [`docs/07-catalog-plan.md`](../docs/07-catalog-plan.md) is the plan.

## What is a catalog entry

A catalog entry (`catalog.work`) is **one original work**: a novel, a poem collection the author or a publisher put out as one book, a textbook. Its editions, translations and reprints are editions of it. A store's bundle or a product is not a work.

| Record | Rule |
|---|---|
| **Retail bundle** (a store's combo of separate books): Rokomari publisher "রকমারি কালেকশন", a price list in the record (`No.` = "Current Price", `01`, `02` …, 2+ items), or a title saying "(রকমারি কালেকশন)" / রকমারি প্যাকেজ / কম্বো. Without an ISBN also: কম্বো, combo, বান্ডেল, bundle (not "bundle of"), "৪টি বই", সকল/সব বই, বই সমূহ, বইয়ের সেট/কালেকশন/প্যাকেজ, খণ্ডের সেট, "set of N", "N books set" (`text.bundle_marker`, `text.rokomari_flags`) | **excluded**: no `work`, `edition`, slug or serving row. With an ISBN it goes to `catalog.bundle` (below) |
| **Not a book** (`text.is_non_book_product`): a Rokomari product with no Publisher, Author, Translator, Editor and no ISBN (stickers, notebooks, pens, T-shirts, attar, routers …); any record credited to a seller of products only (Sports World: jerseys, balls, boots; Games World: console games; Matador Group: pens); and, without an ISBN, a CD / DVD sold on its own ("(Video CD)", "-সিডি", "(ডিভিডি)", the "Multimedia CD/DVD" category; not a book that comes with one: সিডিসহ, with CD, বই ও সিডি), a sticker sheet (not "স্টিকারসহ"), or stationery filed under "Stationary" (খাতা, নোট বুক, flashcards, puzzles, charts, dominoes, learning pens) | **excluded**, counted only |
| **Periodical** (a magazine issue: a Rokomari magazine category, no ISBN, Rokomari only; `text.entry_kind`) | a work with `kind = 'periodical'`, always `unlisted`; never a member of a series, list or omnibus |
| everything else | a work (`kind` single / collection / part) |

- Raw records are never edited: exclusion happens in build `extract`, and the counts are printed (`extract: … excluded {bundle, non_book, bundle with an ISBN}`) and stored in the `build:` stats.
- A bundle word on a book **with** an ISBN does not exclude it: a publisher's box set with its own ISBN (International Bestselling English Classics – Combo Set of 4 Books) is a `collection`. Only the store's own markers (রকমারি কালেকশন, a price list) exclude a record that has an ISBN.
- Bare প্যাকেজ / package / কালেকশন are not markers (আমলী প্যাকেজ, ফোটন কালেকশন are books).
- **`catalog.bundle` (source, source_id, isbn13, title, authors, contains_work_ids)**: one row per excluded bundle ISBN, so an ISBN scan can still help. `contains_work_ids` is filled when the parts are identifiable (`series.bundle_links`): the title without the store words reads as a volume range (মিসির আলি অমনিবাস (১ম-৩য় খণ্ড) → অমনিবাস-১, -২, -৩), or as exactly one work's title; always with a shared author and exactly one candidate per part. Otherwise it stays empty. Never guessed from a title alone.
- **Works that disappear** (a bundle or product that was a work in an earlier build): there is no work to redirect to, so no redirect is written. Their `key_map` rows stay (ids never change if the record comes back); the app returns **404** for their id and slug. A bundle's parts are offered through `catalog.bundle` by ISBN scan only.

## Principles

1. **A missed merge is better than a wrong one.** A duplicate is untidy. A wrong merge puts readers' reviews on the wrong book and is hard to undo.
2. **Two kinds of evidence, always.** Works merge only on **title evidence + author evidence**. One shared ISBN can join editions; it never joins two people with different names on its own.
3. **Uncertain goes to `catalog.review_queue`**, never into the catalog.
4. **People win.** Overrides, and later librarian and publisher edits, are re-applied after every build.
5. **IDs and slugs never change.** Merges create redirects. Any rule change must keep `key_map`, `redirect` and `slug` consistent.
6. **Raw is never edited.** Fix things in the rules or in overrides.
7. **Sources stay private.** Pages never name the source of a fact, except a description's credit and the Rokomari price link.

## Editions and ISBNs

- **One ISBN, titles disagree** → split (`titles_agree`). NANL keeps the ISBN; the others keep it only as `isbn_claimed`, and each split is an `isbn_conflict` item. Year, format (hardcover/paperback), edition statement and publisher differences on one ISBN never split: a reprint keeps its ISBN, and where publishers differ NANL's wins (102 Rokomari records on 2026-12-10).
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
- **ISBN-less attach** (`build.isbnless_attach_ok`): what is left attaches by exact title + publisher when one ISBN edition has both, **and** a credited person (author, translator or editor) agrees; without a shared person only when the title is not generic or a selection and the years match (same year when both sides credit different people, within one when one side credits nobody). Title + publisher alone joined different writers' books of one series or genre title (Humayun Ahmed's and Nasrin Jahan's নির্বাচিত গল্প on another writer's registry edition, two দণ্ডবিধি law books). Checked 2026-12-10 over all 1,396 Rokomari records the old rule had put on registry editions: every wrong pair found (18) is now kept apart, about 8 right ones are missed, the 16 that pass on year alone are all right.

## Merging works

| Evidence | Rule |
|---|---|
| Same `title_key` + any shared author | merge |
| Generic title (3+ first authors, none on most editions: কবিতা সমগ্র, রচনাবলী) | merge on first author only |
| Open Library work key | merge, except adaptations |
| Phonetic title + shared author | merge only when one title is in Latin script; two Bangla titles never merge by sound; keys under 6 consonants ignored; skipped if two different English spellings share the key |
| Romanized title + shared author | a Latin title spelled like a Bangla one, vowels included (Mayurakshi = ময়ূরাক্ষী; `text.title_rom`, 4+ letters); only when that author has exactly one Bangla and one Latin title with that spelling. For short titles the phonetic key can't handle. Two Bangla titles never merge here |
| Wikidata item (high confidence) | merge, still needs the title to agree with the item's label |
| Self-subtitle + shared author | "MAIN : SUB" / "MAIN - SUB" is also keyed by MAIN when SUB only repeats it (`text.self_subtitle_main`): MAIN spelled in English words ("1984 : Nineteen Eighty Four", "Nineteen Eighty-Four" = 1984, numbers of 3+ digits), the same title in the other script (phonetic key or romanized spelling: "দেয়াল : Deyal"), or a binding/format word (পেপারব্যাক, হার্ডকভার, Paperback, Text). A real subtitle never counts ("Diary of a Wimpy Kid: Old School", "ভাষা আন্দোলন : ইতিহাস ও তাৎপর্য", a translation "দ্য গ্র্যান্ড ডিজাইন : মহান রূপরেখা"), nor a collection ("1984 and Animal Farm"), an adaptation, a generic title or a volume. Measured: 10 of 10 joins right (the whole set) |
| Series tag + shared author | a title that only adds a series tag is also keyed by the book's own title (`series.series_tag_base`): "গ্যাংটকে গন্ডগোল ( ফেলুদা সিরিজ ৫ )" = গ্যাংটকে গণ্ডগোল, "মাসুদ রানা ৪৫২ : কালো কুয়াশা" = কালো কুয়াশা (leading numbers only for configured series). Never an unnamed "(Series 2)", several books, a collection or a volume |
| Registry author misspelt in Latin | a NANL-only edition with one author typed in Latin with no Bangla spelling and 3 or fewer titles (Manik Bondhopadhay, Adoyto Mallobarman, SOYAD OLIULLAHA) joins the work of the same `title_key` (4+ letters, not generic, not a genre/selection title) whose author has 10+ editions of it, when the names pass the loose sound check (below, Linking people). Measured 2026-12-10: 35 editions, 30 of 30 sampled right |
| Publishing house credited as author | an author, translator or editor credit that names a house (লাইব্রেরী, প্রকাশনী/প্রকাশন/প্রকাশনা, পাবলিশার্স, পাবলিকেশন্স, কুতুবখানা, মাকতাবা, বুক হাউস/ডিপো, Library, Publications, Publishers, Publishing, Press, Prokashani …; not bare প্রকাশ/Prokash, a given name; not an editorial board): এমদাদিয়া লাইব্রেরী, সেবা প্রকাশনী, Oxford University Press. Build `extract` drops it from the authors and uses it as the publisher when the record names none (`text.is_house_credit`; counted as `moved`). Author = Publisher alone proves nothing: many people publish their own books |
| Office credited as author, translator or editor | a Rokomari or NANL credit made of an office title (Director General, Executive Director, Registrar, Chief, মহাপরিচালক, পরিচালক, সচিব …) and an organisation ("Director General Bangladesh Bureau of Statistics", ~300 BBS reports, also as "translator" মহাপরিচালক বাংলাদেশ পরিসংখ্যান ব্যুরো), or a library catalogue heading for a government body (Open Library: "Bangladesh.", "Bangladesh. Parisaṃkhyāna Byuro"), or a bare title with the organisation credited right after it ("Director General", "Bangladesh Bureau of Statistics"; "Dr. Iftekharuzzaman", "Executive Director", "TIB": the person stays). Build `extract` drops these credits; the organisation becomes the publisher when the record names none (`text.office_credits`; counted as `moved`) |
| Editorial group credited as author, translator or editor | a Rokomari or NANL credit naming a publisher's editorial or expert group: Expert Panel, Editor Panel, Panel of Experts, Editorial Board / Team / Committee / Panel, Board of Editors, Pedagogy / Content Team, সম্পাদনা পর্ষদ / পরিষদ, সম্পাদকমণ্ডলী ("GENESIS Expert Panel", "পাঞ্জেরী সম্পাদনা পর্ষদ"). Build `extract` drops the credit (`text.is_group_credit`; counted as `moved`). Bare "Team X" / "টিম X" stays (টিম is also Tim: টিম মার্শাল), and so does an institution called a board (The College Board) |
| Splitting a credit into names | commas, ;, &, and, ও, এবং and / separate names, but not inside brackets; a pen-name note is dropped: "সমরেশ বসু (ছদ্মনাম- কালকূট, ভ্রমর)" is সমরেশ বসু (`text.split_names`). The house, office and editorial-group rules apply to every source, Open Library included. An author credit that is also the name of a publisher of other authors' books is **not** dropped by rule (Nīlalohita, সব্যসাচী are people and imprints): such names go to review |
| Placeholder credit | "NA", "N/A", "Not Applicable", "Not Translated", "-", "No", "None", "Self", "Anonymous", "Various", "The book does not have a translator", "The original book is in English", or a degree or title left alone by a split (PhD, psc, ndc, MBBS, Md, Dr, Editor): dropped from every role at extract (`text.is_junk_credit`) |
| Credit with role labels | "Fatematuz Zohra Editor: Vishal Kumar Taunk.", "Author: A Author: B Language Editor: C", "Illustrated by: D Editor: E": split at the labels (`text.labelled_credits`); Author/Written → author, Translator/Translated → translator, Editor/Edited/Language Editor/Consultant Editor/Standardized/Compiler/Reviewed → editor, Illustrated by/Designed/Executed → not credited (no such role); text before the first label keeps the field's role. Bangla labels, written with ":" or visarga "ঃ": লেখক / রচনা / মূল → author, অনুবাদ / অনুবাদক / ভাষান্তর / রূপান্তর → translator, সম্পাদনা / (প্রধান, ভাষা, সহযোগী) সম্পাদক / সংকলন / সংকলক / গ্রন্থনা / টীকা → editor, অলংকরণ / চিত্রাঙ্কন / প্রচ্ছদ → not credited. Only these exact words count: a Bangla colon is also an abbreviation mark ("মো:", "ডা:", "(অব:)") |
| Corporate author (user, 2026-12-11) | an organisation (বাংলা একাডেমি, Asiatic Society, Bangladesh Bureau of Statistics, a ministry, university, society or conference) credited as author stays the author when the book has no person author: editors and translators do not count, so a Bangla Academy dictionary with a person editor keeps Bangla Academy as author. With a person author it is dropped. An office title around it is removed ("Director General Bangladesh Bureau of Statistics" → Bangladesh Bureau of Statistics). A publishing house, magazine, editorial team or panel, or placeholder is never the author. Applies to `not_person` decisions labelled organisation and to the office rule |
| Not a person (AI review) | a `not_person` decision: names an AI labelled publisher, organisation, editorial group or junk and a second, independent pass (asked to protect real people) also judged not a person; disagreements are decided by a person reading the titles. A personal name is never one, even when a house is named after it (সব্যসাচী, Maxim Gorky Samya); pen names stay authors (রকিব হাসান, বনফুল, Geronimo Stilton). Trial 2026-12-11: 4,000 names, first pass 6 wrong of 506, both passes agreeing 0 wrong of 490 read |
| Registry submitter credited as author | a person credited as sole author of NANL-only editions of 3+ famous titles (another author has 10+ editions of each) by 3+ different real authors, with no 10+ edition title of their own, those reprints being at least half of their editions ("soma khan" on কৃষ্ণকুমারী, যোগাযোগ, পুতুলনাচের ইতিকথা …): their author credit on those editions is dropped (like a `drop_credit` decision) and each joins its real author's work. A title with two such authors is left alone. Measured 2026-12-10: one person, 10 of 10 editions right |
| Translator credited as author | a small work S (≤ 3 editions, all Bangla, no translator credited) and a translated work T whose title it carries (title_key; or a Bangla title of S that sounds like T's Latin title). **T must really be a translation**: original language known and not Bangla, with a real translator credit (not "Not Applicable", "NA", "N/A", "No", "Unknown", a publisher's name: `text.is_junk_credit`) or 2+ translated editions. T is never a selection or anthology (X-এর কবিতা/গল্প, চীনের রূপকথা, রচনাসমগ্র, Selected Poems, Tales from …: `text.is_selection_title`), a collection, or a generic title (Bangladesh, Spoken English, নার্সারি রাইমস: `text.is_generic_title`). **S's title**: 6+ letters, a single word needs 8+. Exactly one T matches. Then: (a) **every author of S is T's own author spelled otherwise** (name keys equal or one edit apart, or compatible spellings: H G Wels = এইচ. জি. ওয়েলস) → same work: S joins T when the title_key is equal, else review `merge_work`; (b) the authors of S who are not T's authors must **each** sound like a translator credited on T: they become translator credits (only they; a real co-author stays author). Someone who only translates other books, or no translator match → review `translator_author`. A T with an unknown original language whose editions mostly (2+, at least half) credit a real translator (হিসনুল মুসলিম) → review only. Bangla originals are never targets |

**Volumes stay separate:** ১ম খণ্ড ≠ ২য় খণ্ড, and Vol. I ≠ Vol. II.

**Adaptations stay separate** (graphic novel, comic, abridged, young readers, stage or screen version). They are linked with `work_relation 'adaptation_of'` when exactly one original matches.

**Collections stay separate** (সমগ্র, রচনাবলী, অমনিবাস, সংকলন, ভলিউম N, box set):
- `work.kind = collection`, with its own ratings.
- "Contains" links come only from Wikidata "has part", Wikipedia series lists, publishers or librarians.
- Never guessed from a title alone.

## Collections, volumes and series

Code: `series.py` (run by `build`, or alone with `series`). Ratings stay per work: a collection, a volume and each book are rated separately.

**Kind** (`work.kind`, from the display title; an override on `kind` wins):
- `collection`: a collection word (সমগ্র, রচনাবলী/রচনাবলি, অমনিবাস, সংকলন, গল্প/কবিতা/প্রবন্ধ…সংগ্রহ, গল্পগুচ্ছ, শ্রেষ্ঠ গল্প/কবিতা…, box set, complete works, "N Books in 1"), or several numbers in one book (১ম ও ২য় খণ্ড, ১-৫ খণ্ড, সকল খণ্ড একত্রে, মাসুদ রানা ১০১ ও ১০২, "(১ ও ২)").
- `part`: one volume or part: ভলিউম/ভলিয়ম N, N খণ্ড/খন্ড, N পর্ব/পার্ট, N ভাগ, Part/Vol. N, ordinal words (প্রথম, দ্বিতীয় …; Sanskrit ordinals past দশম before a part word: একাদশ, ত্রয়োদশ, ঊনবিংশ, ঊনচত্বারিংশ = 39, একপঞ্চাশত্তম = 51 …), roman numerals after the part word. A number written twice ("স্বরবিতান-একপঞ্চাশত্তম (৫১তম খন্ড)") is one position.
- **Part vs volume of a set.** A `part` is a piece of **one continuous work** whose volumes share its title and are read as one text (শ্রীকান্ত ১ম পর্ব, বর্ণপরিচয় ২য় ভাগ, তাফসীরে মাআরেফুল কুরআন ৪র্থ খণ্ড, an encyclopaedia volume, one story in two খণ্ড). A numbered volume of a **set of distinct books** (each volume its own book with its own contents, often its own title: স্বরবিতান ১২ = তাসের দেশ) is a `single` work placed in the series by its number. Titles alone cannot tell these apart, so a set is named in config (`WIKI_SERIES[…]["distinct_volumes"]`: স্বরবিতান) or set by a librarian (`kind` override). A count of volumes is no position: "(২ ভলিউম)", "(2 Volumes)".
- Not a number of the book: years ("(১৯৯৮)"), class/grade/paper/chapter (শ্রেণি, ক্লাস, পত্র), a year of study (অনার্স (পার্ট-৪)), magazine issues (a month name or "‘ ১২"), a count of volumes in a set ("৮ খণ্ড একত্রে", "7 Volume Boxed Set", "Set of 5 Vols.", "(২ ভলিউম)"). A part word must start a word (বিভাগ is not ভাগ).
- A collection word wins over a volume number (রচনাবলী ৫ম খণ্ড is a collection, position ৫ম খণ্ড in the series রচনাবলী).

**Series** (`catalog.series`, `catalog.series_entry` with `position` text, numeric `sort_key`, `is_collection`):
- From titles: works whose series name or base title has the same `title_key` (তিন গোয়েন্দা ভলিউম ১২, উপন্যাস সমগ্র-২, শ্রীকান্ত ২য় পর্ব, "(Series-6)", "মাসুদ রানা ৪৫২ : কালো কুয়াশা").
- Same main author required. Works with no author join on a shared publisher; a publisher never joins two authors (two writers' উপন্যাস সমগ্র at one publisher are two series).
- At least 2 distinct positions.
- An unnamed "(Series N)" group is named by the common start of the author's titles (Harry Potter).
- Configured series (`WIKI_SERIES`: তিন গোয়েন্দা, মাসুদ রানা, ফেলুদা, হিমু, মিসির আলি, ব্যোমকেশ, শার্লক হোমস, স্বরবিতান) need one of their configured authors or publishers. Every spelling in `aliases` is the same series (রবীন্দ্রনাথের স্বরবিতান = স্বরবিতান).
- **Collections of a configured series stay in it:** "<series> সমগ্র / অমনিবাস / রচনা সমগ্র / রচনাবলী / সংকলন", numbered or not (মিসির আলি অমনিবাস-১, হিমু সমগ্র, শার্লক হোমস সমগ্র (সটীক সংস্করণ)), is a collection entry of the base series (position "অমনিবাস ১", "সমগ্র"), never a series of its own. Sort keys keep each kind together after the numbered volumes (ভলিউম N, then অমনিবাস, then সমগ্র).
- A number after " - <configured series>" belongs to that series and the text before it is the book's title ("তাসের দেশ (স্বরলিপি - সহ) - স্বরবিতান ১২").
- From Wikipedia lists (`wikipedia_list`): a list member is placed only on a title (or its series-stripped base) with the same `title_key` **and** a configured author. A title fitting two list entries is left out.
- The same plain title by the same first author gets the same position as its numbered edition ("জয় বাবা ফেলুনাথ" = "জয় বাবা ফেলুনাথ (ফেলুদা সিরিজ ১২)").
- The source can be wrong: a misspelled author (মরৎচন্দ্র) keeps a book out. That is intended.

**Series author inference:** a series member with no credited author on any edition gets one only when (a) 3+ other members of the same series credit an author, (b) every one of them credits exactly one main author and it is the same person, (c) its title contains the series name (`title_key`), and (d) no live `drop_credit` decision names that person for the work. The credit is added to each edition of the work with no author credit and marked `field_source ('edition', id, 'author', source 'inferred', source_id 'series:<series id>')`; `series` recomputes these every run (old ones are removed first and never count as evidence).

**Series names and search** (`series.py`, `catalog.series.names` / `phon`, app `db.ts`):
- Every Bangla series gets a `title_rom`: the configured one, else the spelling most member titles use in Latin (work and edition `title_rom`, i.e. registry / Open Library spellings: the run of words that folds to the name, `text.title_rom` ≥ 0.85 alike; each title votes once), else `romanize_bn`. A trailing সিরিজ is spelled "Series".
- `names` = title, `title_rom`, configured aliases, other Latin spellings seen on 2+ members, the name without সিরিজ; folded by `catalog.series_fold` (`search` = them joined, trigram-indexed, for weak name matches). `phon` = their `text.title_phon_keys` (4+ letters; the app computes a Latin query's key the same way, `phon.ts`).
- **Strong match** (series shown above the books, its members ranked right after exact title matches): the folded query equals a name (spaces ignored), or starts with a name plus more words ("tin goyenda volume 5"), or a Latin query's phonetic key equals one in `phon`. Anything else is weak: shown below the books, and only at name similarity ≥ 0.3 (`আলী` does not lead with বেসিক আলী).
- Book ranking: exact title, then strong-series member, then (2+ word queries) every word in the title or its romanization, then text score.
- Header author: per person over the larger section (books, or volumes and collections), everyone on ≥ 1/3 of the entries, at most two, earliest first (তিন গোয়েন্দা: রকিব হাসান · শামসুদ্দীন নওয়াব). The page opens on the larger section.

**Part of** (`work_relation 'part_of'`, detail = the part's position): a part's base title matches exactly one unnumbered work by a shared author (শ্রীকান্ত ৩য় পর্ব → শ্রীকান্ত). Several matches → review (`part_of`).

**Contains** (`catalog.work_content`: position, listed title and author, `contained_work_id` when linked):
- Only from a source that lists the contents: তিন গোয়েন্দা volumes (Wikipedia table, matched by volume number), Feluda and Sherlock Holmes named collections.
- A named collection is used only when it holds 2 or more of the series' stories and its title names the series (পাহাড়ে ফেলুদা, ফেলুদার সপ্তকাণ্ড). Mixed anthologies (এক ডজন গপ্পো) and a single story's own book are skipped: a partial list would mislead.
- A contained title is linked to a work only on `title_key` + the same author; two candidates → review (`contains_link`). An unlinked item is still shown, by its listed title.
- No same-author match: review `contains_link` only when a candidate shares an author with the collection or with the series' configured authors (a রকিব হাসান single-story edition of a story in a তিন গোয়েন্দা volume credited to শামসুদ্দীন নওয়াব), at most 3 candidates and a title of 6+ letters. Other writers' books that share a story title are not offered (51 of 57 rejected in curation run 12).
- Contents named in a title ("ভলিউম ৬৩ (ড্রাকুলার রক্ত, …)") are never used.

**Title folding** for `title_key` and phonetic keys:
- Drop paper, size and edition words (`catalog.title_key`): (সাদা) (নিউজ) (অফসেট) (ডিমাই) (প্রিমিয়াম) (নিউজপ্রিন্ট) (হোয়াইট) (পেপার ব্যাক), spaces inside the parentheses allowed; the same words after a dash or slash ("- অফসেট", "/সাদা") or right after a parenthesis ("(১-৩ খণ্ড) সাদা"); "দাওয়াহ সংস্করণ"; "( Bengali Edition )". Never a bare trailing word: "কলঙ্কের রং সাদা", "ব্রেকিং নিউজ" are titles. Measured 2026-12-10: 181 keys changed, 26 new joins between works, all right (the whole set).
- Drop these from the end of a title: edition, binding and marketing tags, and novel tags: ": A Novel", "- A Novel", "...A Novel", "(A Novel)", "(Novel)", "(উপন্যাস)", ": উপন্যাস", " - উপন্যাস". The display title is unchanged.
  - Never a bare trailing "a novel" or "উপন্যাস" (How to Write a Novel, দশটি উপন্যাস, কিশোর উপন্যাস are titles), "A Mistborn Novel", or "(উপন্যাস)" after a collection or volume word (রচনাবলী ১ম খণ্ড (উপন্যাস) names a sub-volume).
- Ignore articles.
- Fold common Bangla spelling variants (য়্যা = য়া: ভেজিটেরিয়্যান = ভেজিটেরিয়ান; ভলিয়ম = ভল্যুম = ভলিউম).
- Keep anything that can tell two books apart: volume and part numbers, adaptation words, years in a title.

## Linking people

- **Same person:**
  - the only author of the same ISBN in two sources, if the names are compatible. "Compatible" here is loose (`names_compatible(loose=True)`): g = j (KESHAB GIPSY = কেশব জিপসী), one edit on name keys of 5+ letters (Ashalaa Sen = আশালতা সেন), ঁ written as n (Noor Ankhi = নূর আঁখি), initials for the given names with the same surname (G. M. Quader = Ghulam Muhammed Quader). Otherwise review `person_link`. Measured 2026-12-10 on run 12's decisions: 7 of 8 approved pairs now link, 0 of 7 rejected; 110 of 822 held pairs would link (the 7 approved among them, none rejected), 30 of 30 sampled right; or
  - two or more shared ISBNs; or
  - Open Library alternate names.
- **Across scripts by sound:** the name keys match **and** both are credited on the same title. Common or short names need 2+ titles. Matching several Bangla-named people → review.
- **Wikidata labels and aliases** link only people credited on editions of the matched work, never by label alone.
- **Two Bangla-named people** are never joined by sound alone.
- **Name keys** (`text.name_keys`) ignore honorifics before and after a name (মাওলানা, শায়খ/shayakh, রহ., রাহিমাহুল্লাহ/rahimahullah, Rh., Rah) and an Arabic article joined to a later word (ইবনে রজব আল-হাম্বলী = Ibn Rajab Hambali; Abdullah-AL-Mijan), but keep it when it is the given name (মোঃ আল-আমিন) or a separate word (আল মাহমুদ). Library romanization's ব-ফলা "v" is dropped (Biśvāsa = বিশ্বাস). Inverted "Surname, Given" forms already match (word order is ignored). Measured 2026-12-10: 852 of 134,686 spellings change key; 84 pairs of people newly share a key, 4 of them with a shared title, all 4 the same person.
- **Low-count near-duplicates** (`dups.person_dups`, build step 3d): a person with 1–2 titles and a person credited as author of the **same title** (title_key 5+ letters, not generic, at most 4 author clusters; different editions, never co-authors of one edition) whose names are near-duplicates (name keys equal or one edit apart: spelling, script, Md./মোঃ, honorifics, typos; or compatible spellings: initials, word order, a surname more or less) are one person, when exactly one such candidate exists. Review `person_dup` instead when: several candidates; a common name (a key shared by 3+ Bangla-named people) with one shared title; compatible names that differ by 2+ words with one shared title (often two co-authors in one credit); a generic shared title. Same name key with no shared title but a shared publisher or co-author → review only. Two Bangla-named people still never join by sound alone: the shared title is required.
- **Publishers, one shared ISBN:** when a publisher's only link to another is a single ISBN, the names must be alike (`text.publisher_names_ok`: equal after business words are removed, compatible by sound, or the same romanized title); otherwise review `publisher_link`. Two or more shared ISBNs still join. A seller's attribution (Rokomari's DHAKA PRAKASHANI on আগামী's books) used to swallow whole imprints. Measured 2026-12-10: 168 single-ISBN edges held, 120 of them joins the old rule made; 30 sampled: about 25 different houses, 4 the same house, 1 unclear (those go to review, no wrong join made).
- **Junk publishers** (`text.is_junk_publisher`): s.n., n.p., n/a, unknown, "publisher not identified", and Amazon seller names in Open Library ("imusti") are not publishers and are never linked.
- **Publishers** (`dups.publisher_dups`): a publisher with 1–2 books whose name (business words প্রকাশন/প্রকাশনী/পাবলিশার্স/Publications … removed) equals or is one letter off a bigger publisher's that has the same book by the same author → review `publisher_dup` only (সময় প্রকাশন and সময় প্রকাশনী can be two firms).
- **Over-merged people** (`dups.person_split`, review `person_split`, never split automatically): a junk credit used as a person ("Not Applicable", "NA", "No", "Various") on 2+ works; or a person with 10+ works whose spellings fall into 2+ groups that do not match each other (no compatible spelling, name key or surname in common), each with ≥ 5% of the credits (≥ 3), in the same script (a Bangla and a romanized spelling cannot be compared): Thanvi + Taqi Usmani, Harlan Coben + Joe Dispenza, an author + their translator. Homonyms under one common name (Mizanur Rahman) are not detected: works per publisher does not tell them from a prolific author.
- **The author credited as translator** of their own book (THE OLD MAN AND THE SEA / Ernest Hemingway) loses that credit; the edition still counts as a translation with an unknown translator.

## Publishers

Code: `boio_catalog/publishers.py` (pure functions), called by build step 4 (merges), the edition loop (each edition's publisher status) and the publisher rows (profile). Measured numbers: README "Publishers".

**Merging duplicates** (`plan_merges`, build `_publisher_merges`, after the ISBN links). Two kinds of evidence, always; a `not_same_publisher` decision vetoes any of them; merged ids redirect (`catalog.redirect`), so old URLs keep working.

| Rule | Name evidence | Second evidence |
|---|---|---|
| `block` | names alike (below) | every ISBN of the smaller one that lies in an owned registrant block lies in the other's block (দাঁড়িকমা প্রকাশনী = Darikoma Prokashoni, ইসলামিক ফাউন্ডেশন = Islamic Foundation) |
| `cross-script` | names alike; one cluster has only Latin spellings, the other a Bangla one | a shared book (same `title_key` by the same author) or 2+ shared authors; and it is the **only** such Bangla-named cluster (several → review) |
| `latin` | names alike; both only Latin spellings (library romanization typos: Isalāmika Phāuṇḍeśana Bāṃlādeśa / Bāṃldeśa) | a shared book (shared authors only → review) |

- **Names alike** (`names_alike`, strict): the whole name spelled alike in either script (`title_rom`: Bidyaprakash = Bidya Prakash), or the name without business words has the **same** sound key and 85%+ the same letters, vowels kept (অনন্যা = Ananya; never one edit apart: শব্দকোষ ≠ Shabdochash, অনঘ ≠ Agamee), with the same number of words (Penguin U.K. ≠ Penguin, W B Saunders ≠ Saunders). Business words, when both names have them, must be of one family: প্রকাশনী/প্রকাশন ~ Publications/Publishers; Book House, Library, Press, Books, সংস্থা are each their own (সালমান প্রকাশনী ≠ Solemania Book House, Bantam Press ≠ Bantam Books, Sahitya Sangstha ≠ সাহিত্য প্রকাশ). Country tags, when both have one, equal.
- **Never merged:** countries known and different (BD from the registry or a store's country, IN from "(ভারত)" or a store's country): অক্ষর প্রকাশনী ≠ অক্ষর প্রকাশনী (ভারত), পাণ্ডুলিপি ≠ পাণ্ডুলিপি (ভারত). Two clusters that both have a Bangla name, except by the block rule: সময় প্রকাশন and সময় প্রকাশনী can be two firms, so alike Bangla names with shared books go to review `publisher_dup`; so do alike names with one shared author, Latin names with shared authors only, and several candidates. A chain of Latin spellings never carries one Bangla house into another (build refuses that union).
- **Registrant blocks** (`build.RegistrantBlocks`): the longest prefix with 3+ registry ISBNs, 80%+ one publisher, and **never shorter than the registrant element** of the ISBN agency's ranges for 978-984 (00–39: 2 digits, 400–799: 3, 8000–8999: 4, 90000–99999: 5). 978-984-55 held only আদী প্রকাশন's registry ISBNs, but 978-984-558 is দারুত তাকবীর's: the old fallback to 8 digits named the wrong house. Leave-one-out 2026-12-11: 7,855 right, 1 wrong, 144 unknown of 8,000. **No blocks in 978-984-34…37** (the agency's single registrations, one ISBN per applicant), and a publisher the build moved out of an author credit (a house or office credited as author) never counts towards a block: the first build without these two rules gave "Parole" 946 editions in 978-984-356 because a submitter named Parole was credited as author on many single registrations. Leave-one-out with both rules over all 58,141 registry 978-984 ISBNs with a publisher: 57,108 right, 6 wrong, 1,027 unknown.

**Names into fields** (`parse_name`). The source string is kept (`catalog.alias`, `publisher.name_source`); the display name drops:
- a **distributor**: "Gaṅgotrī Prakāśanī : paribeśaka De Buka Sṭora" → publisher Gaṅgotrī Prakāśanī, distributor De Buka Sṭora (paribeśaka, paribeśanāẏa, পরিবেশক, পরিবেশনা, Distributor(s), distributed by — at the start or after a separator only: "CBS Publishers and Distributors" is a name; "Paribeśa Adhidaptara" is the Department of Environment). Done at extract, so the publisher joins its other spellings; the field as given stays a node of the same cluster (its id lives on). A distributor alone ("Paribeśaka Nātha Brādārsa") names no publisher: the edition gets none (`distributor_only`).
- a **country tag**: (ভারত), (India), (ইন্ডিয়া), (Indian), (কলকাতা) → IN; (Saudi Arabia), (UK), (USA) … → other;
- a **city tag**: (চট্টগ্রাম), (ঢাকা), (সিলেট), (রংপুর), (বগুড়া) … → city. A neighbourhood or any other tag stays in the name: "(ফকিরাপুল)", "(মুগদা)", "(ইসলামিক)" tell two houses of one name apart; "(ইউ পি এল)" is part of it.
- **Which name shows:** the most used Bangla spelling; for the English name the registry's (the publisher's own), then a store's, then a plain Open Library one; library romanization (Ānanda Pābaliśārsa) only when nothing else exists. An **English-language house** (80%+ of its editions with a known language not Bangla, no registry record) shows its English name: the store's Bangla spelling (পিয়ারসন) stays a searchable alias only.

**Country** (`country_of`): a country tag on 80%+ of its records (IN, other); else in the registry → BD (the registry registers Bangladeshi ISBNs only); else Rokomari's "Country" and Open Library's place of publication agree 80%+; else 978-984 / 978-81, 978-93 / other ISBN prefixes 80%+; else unknown. Rokomari "Abroad" counts for nothing (India or elsewhere). **City:** a city tag, else 60%+ of Open Library places.

**Kind** (`kind_of`, in this order; unknown when unsure): `self_published` (half its editions confirmed or likely self-published); `institution` (ministry, directorate, department, bureau, board, commission, institute, university, foundation, society, পরিষদ, গবেষণা, সরকার …, an academy only with a public body's word: বাংলা একাডেমি, শিল্পকলা একাডেমি, Sahitya Akademi, never চন্দ্রাবতী একাডেমি; not a "… Press"); `academic` (3+ editions, half its works exam guides or textbooks); `foreign` (no registry record and country other, or India with 80%+ non-Bangla editions: Pearson, Penguin, Elsevier "(India)" imports); `trade` (BD or IN with a business word, a registry record or 3+ editions); `unknown`.

**Self-published** (`edition_publisher`, per edition, never a silent rewrite). A publisher field that is a credited person's name (two or more words, no business or institution word: an organisation publishing its own report is not self-publishing; "authority" and hyphenated acronyms such as ITN-BUET or PIU-BARC count as organisation words, added after the 2026-12-11 build labelled 17 such reports confirmed_self) gets a status in `edition.extra.publisher_status`, with `publisher_evidence`:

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
| `unlisted` | Arabic or Urdu script title; Open Library only, with no Bangladeshi (978-984) ISBN and no Bangla edition (lang `bn` or a Bangla title); academic (`kind_hint = 'academic'`, below) |
| `listed` | everything else |

- **A work is academic** (`text.work_is_academic`) only when the work itself is: its display title has an academic marker, or at least half of its editions are academic on their own; and never when any edition's seller category says fiction, stories, poetry, drama (word-matched: "History" is not "story"). Study guides and HSC editions of a novel never make the novel academic: পদ্মানদীর মাঝি (67 editions) and মেঘনাদবধ কাব্য (34) were unlisted because one or two editions carried a text-book category. Measured 2026-12-10: 4,731 → 4,726 academic works; all works with 5+ editions checked; 30 of 30 random academic works still right.
- **An edition is academic** = exam guides, school/college textbooks, job and admission test prep (`text.is_academic`):
  - a seller category for them (Class N, SSC/HSC/JSC, BCS, Admission, Job Preparation, Dakhil, Open University …), or
  - a title marker: an ordinal + শ্রেণি (নবম-দশম শ্রেণি, but not শাসক শ্রেণীর), "- ক্লাস সেভেন", এসএসসি/এইচএসসি/বিসিএস/এমসিকিউ, সাজেশন, মডেল টেস্ট, টেস্ট পেপার, প্রশ্নব্যাংক, ভর্তি/নিয়োগ গাইড, ১ম/২য় পত্র, Class 10, SSC/HSC/BCS/JEE, Question Bank, Model Test, MCQ …;
  - a title marker counts only if no seller category says fiction or poetry (ক্লাস সেভেন ১৯৭৮ is a novel). "গাইড" or "ক্লাস" alone is not enough (হজ ও ওমরাহ গাইড, ক্লাস ক্যাপটেন).
- `unlisted` works are found by an ISBN scan, and by search only when the query is their title (normalized, romanized or `title_key`). Discover, rails, browse, "popular" and author/publisher lists use `listed` only.
- `hidden` works appear nowhere; their book page is a 404.
- Visibility is computed in every build. Overrides on `visibility` (and `kind_hint`) always win.

## Author profiles and AI summaries

Code: `enrich.py`, `sources/wikiprofile.py`; storage `sql/008_profiles.sql` (README "Author profiles"). An author page and About the author show a short bio and a compact facts box; a book with nothing else to show gets a short description. **Precision over recall**: no text is better than a wrong one.

**Sources by tier.**

| Tier | What | Shown | Sources |
|---|---|---|---|
| 1 | **Boi-O summary**: author bio, work description, Bangla and English, written by AI from a fact list | yes, labelled "Boi-O summary" / "বই-ও সারসংক্ষেপ" | catalog facts (works, series, translators, categories); Wikidata (CC0); facts read from Wikipedia intros and Open Library descriptions. Never Rokomari text |
| 2 | **Facts box**: life dates and places, awards with year, genres, notable works (linked to catalog works), photo | yes, as data (no source named) | Wikidata (CC0); award winner lists (a list of winners is a fact); the catalog's own genres. Photo only when the Commons file is public domain or CC0 |
| 3 | Credited sources: Wikipedia intro text (CC BY-SA), photos under CC BY / BY-SA | **no** (no credit line approved yet) | stored in `catalog.enrichment` with `tier = 3` |

**Linking an author to Wikidata** (`enrich link`): a person gets a QID only when exactly one candidate is a human (P31 Q5) whose label or alias spells one of the person's catalog names (Bangla by `title_key`, Latin by equal words or `names_compatible`) **and** has work evidence: author (P50) of a work item already matched to one of the person's works, a notable work (P800) titled like one of their works, or **2+ of their titles named in the person's bn/en Wikipedia article** (titles of several words or 7+ folded letters, not generic, not a selection, not named like a collection (সমগ্র, রচনা, সংকলন …), not the person's own name). A run found that article-title evidence can still catch subject words ("Dhaka", "তথ্য ও যোগাযোগ প্রযুক্তি"): links resting on only 2–3 article titles are read by a person before the texts are published, and doubtful ones go to review. Two candidates with evidence, or a writer with the name but no evidence → `review_queue` (`person_wikidata`, key `person_wikidata:<name node>|enrich`, re-produced by every build until decided). A QID already on another person → review. Links are `catalog.override` rows on `person.wikidata_qid` with `source` = the run tag; they set the column only and never join people (only a librarian's `person_wikidata` decision does).

**Who gets a profile.** The main authors of the most popular listed works, and award winners (Bangla Academy Literary Award, Ekushey Padak, Ananda Puraskar, Sahitya Akademi Award for Bengali, Rabindra Puraskar) whose Wikidata label spells a catalog author with 3+ listed works. Skipped: people an open `person_split` item says may be several people; a QID whose Wikidata names don't spell the person's catalog names (pre-existing Open Library QIDs are checked again); a QID whose exact label other Wikidata humans share (namesakes) when the link rests on article titles only — one catalog record may mix those namesakes. A record that turns out to hold two writers' books goes to review as a split, with no profile.

**Writing (tier 1).**
- Every sentence rests on listed facts or on facts read from a source text with an exact quote (a program checks each quote is in the source; a fact whose quote isn't is withheld from the checker, so claims resting on it are dropped).
- Fresh sentences from facts: never a sentence-by-sentence translation or close paraphrase of Wikipedia, Open Library or Rokomari text. Background knowledge may choose what to say, never add a claim.
- Author bio: 2–3 sentences, ≤ ~350 characters per language (load cap 420). Work description: 2–3 sentences (cap 600); fiction: premise only, no spoilers.
- Neutral: no praise or opinion words (renowned, popular, masterpiece, বিখ্যাত, জনপ্রিয় …), no source names.
- **Living people** (no death date, born 1906 or later): public career facts only (works, awards with years, roles, birth year). No family, health, religion, politics, controversies, birthplace; no photo shown. Everyone: no controversies, family or cause of death.
- **A work with no source beyond bare catalog fields gets nothing** (no facts-only line: the page already shows title, author, series and translations).
- **Verification**: an independent checker (a separate AI pass given only the fact list and the text) marks each sentence supported or not, removes unsupported claims and rejects texts left empty. Then whoever runs it reads a random sample of 30 bios and 30 descriptions against the facts: 0 wrong facts required, else the cause is fixed and a new sample read.

**Facts box (tier 2).** Dates with Wikidata's precision (a year when that is all it says; living people: year only, no places). Awards: Wikidata P166 with the P585 year, plus winner-list entries whose linked article is the person's QID (names are never matched, only article links); a list year is not added for an award Wikidata already dates (lists and Wikidata disagree by a year often enough); one row per award and year, and one award under two names in one year ("Sahitya Akademi Award" / "… in Bengali") is shown once. The Sahitya Akademi list page counts only its main winners section (not translation or youth prizes).

**Cross-check (dates and years).** Every birth, death and award year in a box is compared with the person's bn and en Wikipedia intros (stored, tier 3). If an intro states that year differently (the lead's dates; a sentence naming the award), the year is withdrawn: the box shows no birth year, or the award without a year, and texts may not state it. If an intro's lead gives a birth date only, a Wikidata death date is withdrawn and the person counts as living. This is cautious on purpose: a sentence naming an award next to an unrelated year also withdraws it. Genres: the person's Boi-O genres from their listed books (2+ books and a fifth of them, at most 3, linked) and Wikidata P136 labels with both a Bangla and an English label. Notable works: P800 labels, linked to a catalog work when the Wikidata item is matched to one of the person's works or exactly one of their works has that Bangla title.

**Precedence.** People win: field overrides on `person.bio_bn` / `bio_en` (an owner's own bio: `bio_source 'author'`, anyone else `'librarian'`; the Boi-O summary in the other language is dropped with it), `awards`, `genres`, `photo` are applied after the enrichment, at every build and at once in the app. A work description from any displayed source (Wikipedia, an owner, a librarian) wins over a Boi-O summary.

**Revoking.** Every row carries its run tag (`ai:enrich-<n>` for texts and links, `open:enrich-<n>` for boxes and photos). `enrich revoke --tag <tag>` revokes those rows and reverts the run's overrides (QID links); then `enrich apply` and a serving refresh (or the next build).

## Book types

A work's type (`work.kind_hint`) decides where the app lists it and what readers can do with it. The app reads one map, `src/lib/book-types.ts`; change a type's rules there only.

| Type | `kind_hint` | Visibility | Log / progress | Rate | Review | Highlight | Shelve |
|---|---|---|---|---|---|---|---|
| Book | NULL | listed | ✓ | ✓ | ✓ | ✓ | ✓ |
| Academic (exam guide, textbook) | `academic` | unlisted | ✓ | ✓ | ✓ | ✓ | ✓ |
| Reference (dictionary, encyclopedia, atlas) | `reference` | listed, not in Discover, rails or "popular" | — | ✓ | ✓ | — | ✓ |
| Report / document | `report` | unlisted; own tab on the publisher page | — | — | — | — | ✓ |
| Periodical (magazine issue) | `periodical` | unlisted | — | — | — | — | ✓ |

Order when several apply (`text.book_type`): periodical, report, academic, reference.

- **A report** (`text.is_report`) needs both: its main publisher is an **institution** (publisher kind, "Publishers") and its title names a report. Strong words count alone: প্রতিবেদন, রিপোর্ট, গেজেট, জরিপ and শুমারি (also closing a compound: ব্যয়জরিপ), Report(s), Census, Proceedings, Yearbook, Gazette, Working paper, Policy brief. Weak words (সমীক্ষা, Survey, Baseline, Evaluation, Assessment) need a year in the title: Bangla Academy's বাংলা কারক সমীক্ষা and the Asiatic Society's সাংস্কৃতিক সমীক্ষামালা are studies. Never: books about writing reports (টেকনিক্যাল রিপোর্ট প্রণয়ন, Report Writing), a trade house's "রিপোর্ট" (মুহিতের গোয়েন্দা রিপোর্ট is a novel), or any work a seller files as fiction or poetry. Measured 2026-12-11: 447 works; 40 of 40 random ones right; all Bangla Academy hits checked.
- **A reference work** (`text.is_reference`): অভিধান, ডিকশনারি, বিশ্বকোষ, এনসাইক্লোপিডিয়া, শব্দকোষ, পরিভাষা as bare words (অভিধানের বাইরে is a book), Dictionary, Encyclopedia, Thesaurus, Glossary, Lexicon; Atlas only as "Atlas of …" or "World / Colour / Pocket … Atlas" (Atlas Shrugged, Cloud Atlas are novels). A fiction or poetry category vetoes. Measured 2026-12-11: 1,361 works; 30 of 30 random ones right.
- Readers' data follows the type: an app write that the type does not allow (a rating on a report) is refused by the API, not only hidden on the page. If a type later loses a capability, existing rows stay stored but are not shown or counted.
- Staff, publishers and authors can change a work's type (`kind_hint` override); a widely read report (a commission report sold as a book) can be made a book.

## Anthologies

A work is an **anthology** when 4 or more people are its **main authors** (`serving.work_author`: an "author" credited on a strict minority of editions, usually an editor, does not count), or when it is a collection outside any series whose Contents (`catalog.work_content`) name 2 or more authors. Computed, never stored as credits: nothing to build, and changing the threshold changes it everywhere at once (`src/server/catalog/db.ts` `ANTHOLOGY_MIN_AUTHORS`, `ANTHOLOGY`, `getWork`).

- **Book page**: the credit line names the editors ("সম্পাদনা: X" / "Edited by X") when any are credited, else the first two authors and "সহ আরও N জন" / "and N others"; everyone is listed under "লেখকসূচি" / "Contributors". About the author shows the editors (catalog people) only, never a tab per writer. Ratings and reviews stay with the anthology.
- **Author pages**: an anthology they wrote for (not edited) is listed under "যে সংকলনে আছে" / "Appears in", not in their books, their book count, More by this author, a genre's top authors, or their genres. An editor keeps it in their own list.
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

**Read free** ("বিনামূল্যে পড়ুন"): only a Bangla Wikisource page that holds the text (an edition's page; never a "রচনা:" page, which lists editions and holds no text: all 140 links before 2026-12-11 were such lists) of a public-domain text: the author died before 1955 (Bangladesh: life + 60 years). A death year unknown is not public domain.

- Measured 2026-12-11 (`pieces plan`): 4,925 Wikidata items by 593 Bangla-writing catalog authors with a QID; 173 pieces (124 poems, 21 stories, 5 novellas, 23 essays; রবীন্দ্রনাথ ঠাকুর 78, সুকান্ত ভট্টাচার্য 51, বঙ্কিমচন্দ্র 10, শহীদুল জহির 6 …); 139 with Read free. Skipped: 177 already catalog works (64 stories, 62 poems, 31 novellas, 20 essays), 2,913 not notable, 1,607 with no Bangla label, 52 not in Bangla, 3 with several authors. 3 Appears-in links, all `contents` (Feluda collections). Wikidata rarely says where a Bangla piece was published (no P1433 hit). Samples: 30 + 30 random pieces, 0 wrong (title, author, kind); all 3 links right; 30 random "already a work" skips: 28 the piece's own book, 2 a play of the same name by the same author (মুক্তির উপায়, প্রায়শ্চিত্ত: a missed page, not a wrong one).
- **Revoking**: every row carries its run tag (`wd:pieces-<n>`); `pieces revoke --tag <tag>` sets `revoked_at` (rows, ids and slugs are kept; pages 404). Slugs never change or get reused.
- Persistent: build never truncates `catalog.piece` / `piece_in`; work and person ids are followed through `catalog.redirect` (views `catalog.piece_live`, `piece_in_live`), a hidden or vanished book is not shown. Re-run `pieces apply` after a build to pick up new books (and redirect pieces that became books).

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
