# Catalog rules

These are the rules to follow when changing how the catalog merges, splits, lists or hides works. [`README.md`](README.md) explains how each rule is implemented. [`docs/07-catalog-plan.md`](../docs/07-catalog-plan.md) is the plan.

## Principles

1. **A missed merge is better than a wrong one.** A duplicate is untidy. A wrong merge puts readers' reviews on the wrong book and is hard to undo.
2. **Two kinds of evidence, always.** Works merge only on **title evidence + author evidence**. One shared ISBN can join editions; it never joins two people with different names on its own.
3. **Uncertain goes to `catalog.review_queue`**, never into the catalog.
4. **People win.** Overrides, and later librarian and publisher edits, are re-applied after every build.
5. **IDs and slugs never change.** Merges create redirects. Any rule change must keep `key_map`, `redirect` and `slug` consistent.
6. **Raw is never edited.** Fix things in the rules or in overrides.
7. **Sources stay private.** Pages never name the source of a fact, except a description's credit and the Rokomari price link.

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
| Translator credited as author | a small work S (≤ 3 editions, all Bangla, no translator credited) joins a translated work T when a title matches (title_key of 4+ letters, not generic; or a Bangla title of S sounds like a Latin title of T), T's original language is known and not Bangla (or most of T's editions credit a translator), exactly one such T matches, nobody credited as author on S is or sounds like an author of T, and **every** author of S sounds like (name key equal or one edit apart) a translator credited on T. S's author credits become translator credits. Someone who only translates *other* books is not enough (a test build joined আদর্শ সন্তান, স্টিফেন হকিং and anthologies to the wrong book that way) → review (`translator_author`), like matches of several works. The translator is not linked to T's translator by this rule (Rizwanul Alam ≠ রিজওয়ান-উল-আলম until a second title says so) |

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
- Contents named in a title ("ভলিউম ৬৩ (ড্রাকুলার রক্ত, …)") are never used.

**Title folding** for `title_key` and phonetic keys:
- Drop these from the end of a title: edition, binding and marketing tags, and novel tags: ": A Novel", "- A Novel", "...A Novel", "(A Novel)", "(Novel)", "(উপন্যাস)", ": উপন্যাস", " - উপন্যাস". The display title is unchanged.
  - Never a bare trailing "a novel" or "উপন্যাস" (How to Write a Novel, দশটি উপন্যাস, কিশোর উপন্যাস are titles), "A Mistborn Novel", or "(উপন্যাস)" after a collection or volume word (রচনাবলী ১ম খণ্ড (উপন্যাস) names a sub-volume).
- Ignore articles.
- Fold common Bangla spelling variants (য়্যা = য়া: ভেজিটেরিয়্যান = ভেজিটেরিয়ান; ভলিয়ম = ভল্যুম = ভলিউম).
- Keep anything that can tell two books apart: volume and part numbers, adaptation words, years in a title.

## Linking people

- **Same person:**
  - the only author of the same ISBN in two sources, if the names are compatible; or
  - two or more shared ISBNs; or
  - Open Library alternate names.
- **Across scripts by sound:** the name keys match **and** both are credited on the same title. Common or short names need 2+ titles. Matching several Bangla-named people → review.
- **Wikidata labels and aliases** link only people credited on editions of the matched work, never by label alone.
- **Two Bangla-named people** are never joined by sound alone.
- **The author credited as translator** of their own book (THE OLD MAN AND THE SEA / Ernest Hemingway) loses that credit; the edition still counts as a translation with an unknown translator.

## Visibility

| Visibility | Condition |
|---|---|
| `hidden` | The display title's main script is not Bangla, Latin, Arabic or Urdu (Korean, Chinese, Japanese, Devanagari, Cyrillic, Hebrew …), unless the work is in the registry (`verified`) and popular (3+ editions). The display title is Bangla whenever a Bangla edition exists, so a translated foreign book is never hidden |
| `unlisted` | Arabic or Urdu script title; Open Library only, with no Bangladeshi (978-984) ISBN and no Bangla edition (lang `bn` or a Bangla title); academic (`kind_hint = 'academic'`, below) |
| `listed` | everything else |

- **Academic** = exam guides, school/college textbooks, job and admission test prep (`text.is_academic`):
  - a seller category for them (Class N, SSC/HSC/JSC, BCS, Admission, Job Preparation, Dakhil, Open University …), or
  - a title marker: an ordinal + শ্রেণি (নবম-দশম শ্রেণি, but not শাসক শ্রেণীর), "- ক্লাস সেভেন", এসএসসি/এইচএসসি/বিসিএস/এমসিকিউ, সাজেশন, মডেল টেস্ট, টেস্ট পেপার, প্রশ্নব্যাংক, ভর্তি/নিয়োগ গাইড, ১ম/২য় পত্র, Class 10, SSC/HSC/BCS/JEE, Question Bank, Model Test, MCQ …;
  - a title marker counts only if no seller category says fiction or poetry (ক্লাস সেভেন ১৯৭৮ is a novel). "গাইড" or "ক্লাস" alone is not enough (হজ ও ওমরাহ গাইড, ক্লাস ক্যাপটেন).
- `unlisted` works are found by an ISBN scan, and by search only when the query is their title (normalized, romanized or `title_key`). Discover, rails, browse, "popular" and author/publisher lists use `listed` only.
- `hidden` works appear nowhere; their book page is a 404.
- Visibility is computed in every build. Overrides on `visibility` (and `kind_hint`) always win.

## Decisions

People's decisions (`/admin/catalog/review`, reader reports, owner edits) are stored in `catalog.override` and `catalog.decision` and must survive every build. README "Decisions" lists each kind and exactly what build does with it.

- Decisions beat rules: a `not_same_*` decision blocks a merge even when two kinds of evidence agree; a `same_*` / `merge_work` decision merges without evidence.
- Undone decisions (`revoked_at`) are ignored, never deleted.
- A `not_same_*` decision is a cannot-link pair: no rule (names, ISBNs, sound, Wikidata, titles) and no `same_*` / `merge_work` decision may put the two in one cluster. Build counts refused links.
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
