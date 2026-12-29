# Boi-O book catalog

Our own Bangla-first book database, built from open sources. Decision: [D-023](../docs/01-decisions.md).

## Sources

| Source | Role | How |
|---|---|---|
| National Library ISBN registry (`isbn.nanl.gov.bd`) | **Primary.** Authority for ISBNs, Bangla + English titles, authors, translators, publishers, registry list price | Polite crawl, 1 request/second, resumable |
| Open Library | Work grouping, author identities (Wikidata), open covers, work descriptions | Monthly dumps, stream-filtered to Bengali + ISBN group 984 |
| Rokomari dataset (Hugging Face) | **Secondary**: pages, edition, language, category to fill gaps; where-to-buy offers (`catalog.offer`); descriptions (stored, not shown); cover images (small copies only, D-061) | One-time load. Ratings are not stored |
| Wikipedia / Wikidata | Book descriptions (intro of the Bangla article, English fallback; CC BY-SA 4.0) and the work's Wikidata QID | `wiki-fetch` for the most popular works, ≤1 request/second per site, resumable |
| Wikidata (works + authors) | Work item: original language (P407/P364) and title (P1476), labels/aliases (bn, en, original language), P50 authors with their names in bn/en/native script, P577, P18 image + Commons licence (stored, not shown), bn/en sitelinks | `wikidata-fetch`: top 3000 + translated/foreign works (5000 total), ≤1 request/second, batch reads (50 ids per call), resumable |

- **Verified:** a work is `verified` when any edition is in the NANL registry. Rokomari-only books stay in the catalog (many older and Indian books will never be in NANL) but are unverified. Search gives verified works a small tie-break boost (never above an exact title match).
- **Prices:** `edition.price_bdt` is the NANL registry list price only. Seller prices live in `catalog.offer` (seller, product URL, list price, `seen_at` = the date the Rokomari dataset was scraped, i.e. its Hugging Face `lastModified`, stored in `raw.crawl_state['rokomari']` by `rokomari-load` / `rokomari-meta`).
- **Descriptions:** every source's text is kept in `catalog.description` (one row per work and source: `wikipedia`, `openlibrary`, `rokomari`; with `lang`, `url`, `license`). What the app shows is `catalog.work.description` / `description_source` / `description_url`, filled by `build` from the first source in `DISPLAY_DESCRIPTION_SOURCES` (`build.py`) that has text. **Today that list is `["wikipedia"]`**, so only Wikipedia text is shown, as "Source: Wikipedia" linked to the article (CC BY-SA 4.0). Showing Open Library too is a one-line change. `serving.book_search.has_description` follows the displayed description only. Rokomari text (store boilerplate dropped at load) is kept but not cleared for public use.
- **Wikipedia matching** (`wiki-fetch`): Wikidata search on the title (Bangla, then romanized); a hit counts only if its label equals the title (`catalog.title_key`), it is a written work (P31 in a fixed list of book classes), and one of its authors (P50) matches one of the work's main authors (or, without P50, the item description names the author: confidence `medium`). Then the bnwiki intro (enwiki fallback) is fetched, cleaned and cut to ~1200 characters at a sentence end. Hits go to `raw.record` (`source='wikipedia'`, `source_id` = QID, with the work ids, the match reason and confidence); misses are remembered in `raw.crawl_state['wikipedia']`, so reruns skip every attempted work. `build` stores the QID as identifier `wikidata` on the work. Wikimedia blocks clients without a contact: the repository URL is sent by default (D-069; `WIKIMEDIA_CONTACT` overrides).
- **Wikidata works** (`wikidata-fetch`): the same strict match as `wiki-fetch` (title = label/alias, written-work class, a P50 author matching a main author, now also by phonetic key across scripts), re-using `wiki-fetch` matches, plus a full-text label+alias search restricted to book-like items and Latin edition titles (Crime and Punishment). An edition/translation item (P629 "edition or translation of", e.g. the Bangla edition item of পদ্মানদীর মাঝি or Gorky's মা) is followed to its work item. Two equally good items → no match, listed in `review_queue` (`wikidata_match`). Raw records: `wikidata_work` and `wikidata_person` (keyed by QID); attempts and matches in `raw.crawl_state['wikidata']`. `build` then (a) ties people credited on editions of a matched work whose name spells one of the item's authors (Bangla label, Latin letters, or long phonetic key) to that author, joining those spellings (অর্নেস্ট / আর্নেস্ট হেমিংওয়ে, Fyodor Dostoyevsky) — never by label alone; a name fitting two authors or a cluster already tied to another QID goes to review (`person_wikidata`); (b) joins editions titled like any of the item's titles (bn/en/original-language labels, aliases, P1476; or a Latin label by phonetic key) when an author matches (হ্যারি পটার ও পরশপাথর = Harry Potter and the Philosopher's Stone); (c) sets `orig_lang` / `orig_title` from Wikidata where it says (The Alchemist → pt, O Alquimista), overriding the edition-based guess; (d) stores identifier `wikidata` on works and persons (`catalog.person.wikidata_qid` falls back to it). An edition that credits its own author as translator (THE OLD MAN AND THE SEA / Ernest Hemingway) loses the translator credit.
- **Visibility** (`catalog.work.visibility`, in `serving.book_search`): `listed`, `unlisted` (Arabic/Urdu titles, exam guides and textbooks = `kind_hint 'academic'`, foreign Open Library-only books) or `hidden` (titles in other scripts: Korean, Chinese …). Computed by `build` (`text.visibility`, `text.is_academic`), overridable. The app lists only `listed` works in Discover, rails, browse and author/publisher pages; search shows `unlisted` ones only on an exact title match; an ISBN scan finds all but `hidden`; a hidden work's page is a 404 (`src/middleware.ts`). Rules: [`RULES.md`](RULES.md).
- **Main author first:** editions disagree about authors (one edition of পথের পাঁচালী credits its editor আনিসুজ্জামান as author). `serving.work_author` counts, per work, the editions crediting each person as author. Someone credited on a strict minority of editions while the top person is on a strict majority is a contributor, not a co-author. `serving.book_search.authors` / `author_ids` list main authors only, most-credited first; `contributors` holds the rest (still searchable). The app's work page uses the same view, showing contributors as editors. Real co-authors credited together on most editions stay co-authors.

Downloaded data lives in `/.data/catalog/` (git-ignored). Never commit source data.

- **Series lists** (`wiki-lists`): 7 Bangla Wikipedia pages that list a series in order (তিন গোয়েন্দা with volume contents, মাসুদ রানা, ফেলুদা with its collections, হিমু, মিসির আলি, ব্যোমকেশ বক্সী, শার্লক হোমস), fetched in **one** MediaWiki request (`sources/wikilists.py`). Stored raw as `source='wikipedia_list'` with revision id, timestamp, URL and licence (CC BY-SA 4.0). Used only by `series.py`. See RULES.md, "Collections, volumes and series". স্বরবিতান (Tagore's song notations, 66 volumes) is configured without a list: its volumes are single works ordered by volume number (`distinct_volumes`), its sets ("১-১৯ খণ্ড") collections in it. "<series> সমগ্র / অমনিবাস" collections are listed in their base series.
- **Inferred authors** (`series.py`, RULES.md "Series author inference"): a series member with no author credit gets the single author every other credited member (3+) shares, when its title names the series. Stored as ordinary `contribution` rows marked by `field_source` (`entity_type 'edition'`, `field 'author'`, `source 'inferred'`, `source_id 'series:<id>'`), so a page can show them as inferred; `series` and `build` recompute them.

## Layers

```
raw.record           every source record exactly as fetched   (never edited)
      │  clean  (python -m boio_catalog clean run; build runs it when stale)   docs/12-clean-sources.md
      ▼
clean.record         one tidy record per source record: parsed, credits fixed, bundles flagged
clean.patch          one correction to one source record (set a field / drop one value), tagged, revocable
      │  build  (python -m boio_catalog build)
      ▼
catalog.*            work · edition · person · publisher · contribution · alias ·
                     identifier · subject · cover · field_source · offer · description ·
                     work.kind · work_relation (contains / part_of / adaptation_of) ·
                     series · series_entry · work_content (rebuilt each time)
catalog.bundle       retail bundles with an ISBN (not works): isbn → contained works
catalog.key_map      natural key → stable UUID       ┐
catalog.redirect     merged id → surviving id         │ persistent, never truncated
catalog.override     human edits (always win)         │
catalog.review_queue uncertain matches for a human   ┘
      │
      ▼
serving.book_search  one row per work, trigram-indexed (the app reads this)
serving.work_translation  per work: translations (lang × translators) with edition counts
serving.work_author  per work: main authors vs contributors
```

- **Clean sources** (docs/12): `clean run` rebuilds `clean.record` for a stale source (NANL, Rokomari, Open Library) from raw: its parser (`_from_*`; for Open Library then the volume-set step), then `build.clean_record` (credit fixes, distributor, bundle flag). `build` re-cleans a source whose cleaning code or raw records changed, and applies live `clean.patch` rows (to the cleaned record) as it reads. `clean status`, `clean show <source> <id>`, `clean patch add | list | revoke`.
- **Bangla names for people** (RULES "Bangla names for Latin-only people"): `bn-names export --out <dir>` (one folder per writer, `agent-NN/input.jsonl`, and people.json), the writer answers one line per person (`{id, bn, kind, conf}`), `bn-names load <answers> --people <dir>/people.json --tag ai:bn-names-N [--second <blind second answers>] [--apply] [--out verdicts]`; `bn-names revoke --tag`. Names go to `clean.person_name_bn` (by Latin spelling); build uses them for people with no Bangla spelling.
- **English spellings for people** (RULES "English spellings for Bangla-only people"): `en-names export / load / revoke`, the same shape as `bn-names` (answers `{id, en, kind, conf}`; `--second` for the blind second reading, required for acceptance), into `clean.person_name_en`.
- **Spellings left for review** (RULES "Spellings left for review"): `spelling-review load --field name_bn|name_rom|title_rom --export <people|works>.json --verdicts <file> --first <answers> --second <answers> --tag <pass tag>`; build makes the review items.
- **English titles for Bangla books** (RULES "English titles for Bangla books"): `en-titles export --out <dir> --wave 1|2 [--top N]`, `en-titles load <answers> --works <dir>/works.json --tag ai:en-titles-N [--second <blind answers>] [--apply]`, `en-titles revoke --tag`; into `clean.work_title_en`, shown as `title_rom`.
- **Shown titles and names** (RULES "Shown titles and names", D-118): `python -m boio_catalog.titles plan OUT.tsv` lists what would show, `titles apply` writes it (a step of `close_session.sh`), `titles said FILE --tag T` stores titles read by hand (`work id, title or second, text`). It never touches `catalog.work`.
- **Bangla titles** (RULES "Bangla titles for Latin-only Bangla books"): `bn-titles export --out <dir>` (batches + records.json), the writer answers one line per work (`{id, bn, how, conf}`), `bn-titles load <answers> --records <dir>/records.json --tag ai:bn-titles-N [--second <answers of a blind second writer>] [--apply] [--out verdicts]` (dry run without --apply; records already carrying the same live patch are skipped).
- **Restructuring:** change the schema or the rules in `build.py`, then rebuild. Nothing needs re-downloading, and IDs stay the same.
- **Search:** one SQL query with trigram matching on normalized text (`catalog.norm()`: Unicode NFC, ৎ, zero-width characters, Bangla digits, accents, punctuation). The app and the pipeline use the same function. It handles Bangla, Banglish and typos, at 10–100 ms over 190k works. Multi-word queries prefer titles holding every word; a query that names a series (`catalog.series.names` / `phon`, RULES.md "Series names and search") lists the series first and its members right after exact title matches.
- **Source priority:** NANL, then Open Library, then Rokomari, per field (`PRIORITY` / `FIELD_PRIORITY`). NANL's "Year" and "Price" are from ISBN registration, so publication data from the others wins for those. Overrides beat everything.

## Uniqueness rules

- **Edition:** a valid ISBN-13 (ISBN-10s are converted, checksums verified). If records share an ISBN but their titles disagree, they are split. The NANL record keeps the ISBN; without NANL, every record keeps it as `isbn_claimed`, and an ISBN scan returns all of them so the reader picks. Each split is logged in `review_queue`. **Registry ISBN correction** (`registry_isbn_fix`, step 2): a split-off record, or one with no (valid) ISBN, whose book NANL has under another ISBN (same `title_key`, a compatible author, the same publisher or a registry alias, exactly one such edition, years not apart) joins that NANL edition with its offer, pages and format; a claimed ISBN must be shown wrong (registered to another book, or in another publisher's registrant block learned from NANL prefixes) and stays as `isbn_claimed`; its `isbn_conflict` item is dropped. Stats: `build:` → `registry_edition_match`. Rules and measurements: RULES.md "Editions and ISBNs".
- **Work:** one work per creative work across languages (Goodreads-style): translations are editions of it, so reviews and ratings are shared. Editions join a work by (`catalog.title_key(title)`, any shared author), by Open Library work, by **phonetic title + shared author across scripts** (`text.title_phon_keys`: দ্য আলকেমিস্ট = The Alchemist, Pother Panchali = Pather Panchali; only when a Latin-script title carries the key, so two Bangla titles never merge by sound alone; keys under 6 consonants ignored; roman numerals count as digits; library romanization (Nirbācita: c = চ) recognised by its diacritics; when two different English spellings share a key — Microeconomics / Macroeconomics — nothing joins), and by Wikidata item (high-confidence `wiki-fetch` matches, plus same-author editions titled like the item's Bangla Wikipedia article). `title_key` is `norm()` without spaces, with articles (দি/দ্যা/দা → দ্য; a leading দ্য/the/a/an dropped), transliterated of/and (অফ/অভ → অব …), trailing edition labels (`(অখণ্ড)`, `(সম্পূর্ণ)`, `(নতুন সংস্করণ)`, `- 2nd Edition`, `(Bengali Edition)`, paper/binding tags) and spelling variants (ী/ি ূ/ু ঙ/ং ৎ/ত ণ/ন শ/ষ/স, ঁ ় ঃ, word-final hasanta) folded; volume tags like `(১ম খণ্ড)` stay (প্রথম খণ্ড = ১ম খণ্ড). Titles used by 3 or more different first authors, none of whom is first author on most of its editions (কবিতা সমগ্র, রচনাবলী …), group by first author only. The app uses the same SQL function, and `serving.book_search.title_key` / `title_compact` make search ignore spaces and these variants.
- **Translations:** inside a work, editions group by (language, translators) = one translation; reprints are its editions. `serving.work_translation` gives one row per (work, lang, translator_ids) with `translators`, `edition_count`, `edition_ids`, `first_year`/`last_year`, `title`, `is_original` and a display `position`. `catalog.work.orig_title` / `orig_lang` are set where the editions show them (translator-credited editions + untranslated ones in another language → that language; no translators and one language → that language, but not Bangla for an author whose Bangla editions are mostly translations). The display title stays the Bangla one when a Bangla edition exists. Where a Wikidata work item is matched, its language and title win (see Wikidata works above).
- **Romanized short titles:** a Latin title spelled like a Bangla title of the same author, vowels included (`text.title_rom`: Mayurakshi = ময়ূরাক্ষী), joins it when that author has one Bangla and one Latin title with that spelling. Catches Open Library's short romanized titles, which are too short for a phonetic key.
- **Translator credited as author** (`build._translator_as_author`): a small all-Bangla work with no translator credit (ভেজিটেরিয়ান / Rizwanul Alam) joins the translated work whose title it carries when its credited author sounds like a translator of that work and is not one of its authors; only that credit becomes a translator credit. When the credited author is the target's own author spelled otherwise (Bram Stoke = ব্রাম স্টোকার), it is the same work: joined on an equal title_key, else review `merge_work`. Targets must be real translations (original language known and not Bangla, a non-junk translator credit or 2+ translated editions) and never selections, anthologies, collections or generic titles; short or one-word titles of S are skipped (RULES.md "Merging works"). Weaker matches go to `review_queue` (`translator_author`).
- **What is not a work** (RULES.md "What is a catalog entry"): build `extract` drops retail bundles (`text.bundle_marker`, `text.rokomari_flags`: রকমারি কালেকশন, a Rokomari price list, কম্বো …) and non-book Rokomari products (`text.is_non_book_product`: no Publisher/Author/Translator/Editor/ISBN; product-only sellers such as Sports World and Games World; CDs/DVDs sold on their own, stickers, "Stationary" items), and counts them. Bundles with an ISBN are kept in `catalog.bundle` (`sql/007_bundle.sql`); `series.bundle_links` fills `contains_work_ids` (a volume range or one title, a shared author, one candidate per part). Magazine issues (`text.entry_kind`) become works with `kind = 'periodical'`, always unlisted.
- **Near-misspelt names of people** (RULES "Near-misspelt names"): `name-score people`, `pairs`, `past --dumps DIR`, `sample`, two readers, `train`, `check`, two readers, `report`; then `queue --backed --folder queue-N`, two readers, `collect`, a third reading, `joins` (steps: `CATALOGING.md` 6a). Read-only; files in `.data/catalog/name-score/`.
- **Library (ALA-LC) spellings and small variants** (`dups.person_variants`, step 3e; `alalc.py` converts library romanization to Bangla script): an ALA-LC-only person whose converted name is a Bangla-named person's spelling joins them on a shared title, publisher or co-author (stats line `people: small variants and ALA-LC spellings {…}`, keys "ALA-LC spelling converted = a Bangla spelling: converted", "small variant, same title: key|compatible|middle|converted", "small variant, shared publisher: key|converted"); a 1–2-edition person joins a 3+-edition one with a near-identical name and a shared title or publisher. Key-only or ambiguous ALA-LC matches → `person_link`, co-author-only variants → `person_dup`. Step 5 joins a converted ALA-LC title to the same first author's Bangla work (stat "converted title + author") and stores the converted title of a work known only by ALA-LC titles as a work alias (`catalog.alias` kind `converted`: searchable, never displayed; stats line `works: … converted (ALA-LC) title aliases N`). Extract drops credits that name no one and treats organisation credits as corporate authors (`text.credit_kind`; `moved` stats "not a name (initials, placeholder) dropped", "organisation credit dropped (role)"). Dry run of all of these on the built catalog: `python -m boio_catalog small estimate --out DIR` (counts + 30-row samples, reads only).
- **Near-duplicate and over-merged people** (`dups.py`): step 3d links a 1–2-title person to a near-duplicate name credited on the same title, or queues `person_dup`; step 4 queues `publisher_dup`; person rows with evidence of several people (junk credit, incompatible spelling groups) queue `person_split`. Their payloads (`a`, `b`, `evidence` + details; dedupe key `<kind>:<node>|<node>`) match `person_link` / `publisher_link`.
- **Self-subtitles and series tags** (build step 5, after the title rules): an edition titled "MAIN : SUB" whose SUB only repeats MAIN (`text.self_subtitle_main`: MAIN in English words "1984 : Nineteen Eighty Four", the other script "দেয়াল : Deyal", or a binding word "- পেপারব্যাক") or whose title only adds a series tag (`series.series_tag_base`: "গ্যাংটকে গন্ডগোল ( ফেলুদা সিরিজ ৫ )", "মাসুদ রানা ৪৫২ : কালো কুয়াশা") is also keyed by (`title_key(MAIN)`, each author), so it joins the same author's work of that title. Counted in `build:` stats as "self-subtitle (main title) + author" and "series tag removed + author".
- **Novel tags:** `title_key` and the phonetic keys ignore ": A Novel", "- A Novel", "(Novel)", "(উপন্যাস)", ": উপন্যাস" at the end of a title (`text.strip_subtitle_tag`, same rule in SQL); a bare "… উপন্যাস" (দশটি উপন্যাস) is part of the title.
- **Adaptations** (`text.adaptation`: গ্রাফিক নভেল / graphic novel, কমিক্স, সংক্ষিপ্ত / abridged, কিশোর সংস্করণ / young readers, নাট্যরূপ / screenplay, as a parenthesis or a `: …` segment) are separate works, never merged through Open Library, phonetic or Wikidata keys. `catalog.work_relation (work_id, related_work_id, kind 'adaptation_of', detail)` links one to its original when the base title's `title_key` and an author match exactly one work (several → review).
- **Person / publisher:** spellings (including English ↔ Bangla) are linked when they are the only author of the same ISBN in two sources, or when Open Library lists them as alternate names. A single piece of evidence that would join two Bangla-named people goes to review instead, and so does a single shared ISBN between a romanized name and a name it does not sound like (`text.names_compatible`: phonetic keys equal, one edit apart, or one the start/end of the other); one such ISBN had made মাসুম খান "Michael Madhusudan Dutt". Two or more shared ISBNs still link.
- **English ↔ Bangla authors by sound** (`_link_scripts`, people only): NANL and Open Library often spell authors in English only ("Bibhutibushan bandopadhyay"). `text.name_key()` romanizes Bangla by rule and reduces both scripts to a consonant skeleton (bh/v→b, sh→s, z→j, ph/f→p, aspirate h, y/w, doubled letters and vowels folded; Md./ড./মোঃ/মাওলানা…, Bangla-spelled initials and (রহঃ) dropped; Banerjee = বন্দ্যোপাধ্যায়, Tagore = ঠাকুর; "Last, First" reordered). English c is k (or s before e/i/y) and a name with "ch" also gets a ch=k key (Victor Hugo = ভিক্টর হুগো, Michael = মাইকেল, Christie = ক্রিস্টি). A romanized-only person joins a Bangla-named person only when the keys match **and** both are credited as author of the same `title_key` or the same phonetic title (so a foreign author on an English original links to their Bangla spelling on a translation) (a title with at most 3 Bangla-named authors). Common names (key shared by 3+ Bangla-named people) and short keys need 2+ such titles; keys one edit apart need 2+ titles where that is the only Bangla author. A romanized person matching more than one Bangla person, or with weaker evidence, goes to review. Two Bangla-named people are never joined by this rule. Phonetic matches with no shared title are not linked (too many namesakes).

## Publishers

RULES.md "Publishers" has the rules; `boio_catalog/publishers.py` the code; `tests/test_publishers.py` the cases.

- **Step 4b, merges** (`build._publisher_merges` → `publishers.plan_merges`): after the ISBN links, duplicate clusters that never shared an ISBN join by registrant block + alike names, or alike names across scripts + a shared book (or two shared authors); Latin-only pairs need a shared book; a publisher with 1–2 editions joins the only alike 3+-edition one (or the one its ALA-LC name converts to) that shares a credited person or book (rule `small`: stats `merged (small)`, reviews "small publisher, …"). Printers (`is_printer_name`) are never merged except by block, get kind `printer` and are never listed. Uncertain pairs → `publisher_dup` review items. Stats line `publishers: merges {…}`. Undo a merge with a `not_same_publisher` decision (admin review "Different publishers", or `curate` `{"action":"not_same_publisher","a_key":"n:<norm>","b":<id>}`); the next build splits it and the ids come back through `key_map`.
- **Extract**: `parse_name` takes a distributor out of a publisher field (stat `distributor taken out of a publisher field`); the field as given stays a node of the same cluster so its id lives on.
- **Edition loop**: `publishers.edition_publisher` decides each edition's publisher and status (`edition.extra.publisher_status`, `publisher_source`, `publisher_evidence`); stats line `editions: publisher status {…}`. The app shows "Self-published / লেখক নিজে প্রকাশিত" for `confirmed_self` and `likely_self` only (`db.ts` `Edition.self_published`).
- **Profile** (`build._publisher_rows`, columns in `sql/009_publisher_profile.sql`, run by build): `name_bn` / `name_en` (clean), `name_source`, `distributor`, `city`, `country`, `kind`, `isbn_prefixes` (registrant blocks it owns), `website` (empty), `verified` (claimed), `works`, `listed_works`, `editions`, `visibility`, `evidence` (why country / kind; internal, never shown). Stats line `publishers: profile {…}`.
- **App**: `/publishers` lists `listed` publishers (5+ listed works or claimed); search also finds `unlisted` ones; `hidden` ones 404 (`getPublisher`) and are shown unlinked on book pages. The page shows city and country.
- **Owners** (claimed publishers) can later edit their profile through the same override path as books: `setField(c, {et: "publisher", id, field, value, source: "owner:publisher/<id>", check: true})` for name_bn, name_en, city, website (build re-applies it, `OVERRIDABLE`); no form yet. An edition's publisher is corrected by an `edition.publisher_id` override (staff, a publisher feed or the owner).
- **Outreach list**: `python -m boio_catalog publishers-export [--top 150] [--popular 5000]` writes `.data/catalog/publisher_outreach.csv` (git-ignored): Bangladeshi publishers ranked by how many of the most popular listed works they have an edition of.

## Run it

```bash
docker compose -f catalog/docker-compose.yml up -d     # Postgres 17 on 127.0.0.1:5433 (~768 MB RAM cap)
cd catalog
python -m venv .venv && .venv/Scripts/pip install -r requirements.txt
.venv/Scripts/python -m boio_catalog migrate

# sources (any order, each resumable / idempotent)
.venv/Scripts/python -m boio_catalog nanl-crawl        # full NANL: ~25 min list + ~20 h details
.venv/Scripts/python -m boio_catalog rokomari-load     # needs parquet files in /.data/catalog/rokomari/ (+ stores dataset date)
.venv/Scripts/python -m boio_catalog ol-fetch          # streams ~17 GB of dumps, keeps only Bangla records
.venv/Scripts/python -m boio_catalog ol-load
.venv/Scripts/python -m boio_catalog wiki-fetch --top 3000   # ~1–2 h, resumable
.venv/Scripts/python -m boio_catalog wikidata-fetch --top 3000 --cap 5000   # ~2 h, resumable

.venv/Scripts/python -m boio_catalog wiki-lists            # 1 request: series lists

.venv/Scripts/python -m boio_catalog build             # ~21 min, peak ~2.6 GB: run one at a time (includes series)
.venv/Scripts/python -m boio_catalog build --rehearse  # up to the gate, nothing live; then `build --resume [--accept-moves HASH]`
.venv/Scripts/python -m boio_catalog series [--dry]    # ~35 s: recompute kinds, series and contents alone
.venv/Scripts/python -m boio_catalog slugs             # after every build that changed works
.venv/Scripts/python -m boio_catalog covers mirror     # ~15 covers/s, resumable: new covers → .data/covers (D-061), then apply
.venv/Scripts/python -m boio_catalog covers treat      # Rokomari covers that still have the watermark: takes it off (mirror does it for new ones)
.venv/Scripts/python -m boio_catalog covers stats      # files per source and status; works with a cover
.venv/Scripts/python -m boio_catalog covers photos --top 2000   # Wikidata portraits for the most-read authors
.venv/Scripts/python -m boio_catalog publishers-site fetch   # publishers' own sites → raw (1 req/s), then: publishers-site match, covers apply, covers mirror
.venv/Scripts/python -m boio_catalog search "mayurakkhi"
.venv/Scripts/python -m boio_catalog stats
.venv/Scripts/python -m boio_catalog review
.venv/Scripts/python -m unittest discover -s tests     # BOIO_LIVE=1 also fetches 3 real Open Library works; SQL cases need the DB
```

Rokomari parquet files: `https://huggingface.co/api/datasets/sayurio/rokomari-bd-product-data/parquet/default/train/{0..4}.parquet`.

## Keeping it updated

| Job | How often | Command |
|---|---|---|
| NANL new ISBNs | Weekly | `nanl-crawl` (re-reads list pages, fetches details only for new ISBNs) |
| Open Library | Monthly | `ol-fetch` + `ol-load` (unchanged records are skipped by content hash) |
| Wikipedia | Monthly, or after the top list changes | `wiki-fetch --top 3000` (new works only; attempted ones are skipped) |
| Wikidata | Monthly, after `wiki-fetch` | `wikidata-fetch` (new works only; every matched item and author is re-read in batches) |
| Place new records | After any import | `clean run`, `core_import place`, `close_session.sh` (docs/16) |

**The build below is the old way**, kept to start a catalog from nothing. A database with a core refuses it: pages are worked out from `core`, see [docs/16](../docs/16-catalog-core.md).

**Rebuilds don't block the app.** `build` COPYs everything into unlogged staging tables (`build_stage.*`), applies overrides there, then swaps them into `catalog.*` in one transaction with DELETE + INSERT … SELECT (row locks only: readers see the old rows until COMMIT, then the new ones; TRUNCATE kept readers waiting 60+ s; FK triggers are skipped and the foreign keys checked with anti-joins instead), VACUUMs, and finally runs `REFRESH MATERIALIZED VIEW CONCURRENTLY serving.book_search` (needs its unique index on `work_id`), during which the app keeps reading the old rows.

Human edits go into `catalog.override` and are re-applied on every build.

**Production** gets a slim snapshot, not this database: `snapshot pull` (prod decisions → here, before `build`), `snapshot export`, then `snapshot load` on the server (new schemas, indexes, swap in ~50 ms, previous kept for `snapshot rollback`). Never run `migrate` or `build` on prod. See [docs/deploy-catalog.md](../docs/deploy-catalog.md).

## Author profiles and Boi-O summaries

Rules: RULES.md "Author profiles and AI summaries". Code: `boio_catalog/enrich.py` (+ `sources/wikiprofile.py`), schema `sql/008_profiles.sql` (idempotent; `build` also runs it).

```bash
.venv/Scripts/python -m boio_catalog enrich fetch --no-works      # award winner lists first (16 enwiki pages, ~40 requests)
.venv/Scripts/python -m boio_catalog enrich select --authors 600 --works 500   # → raw.crawl_state['enrich']
.venv/Scripts/python -m boio_catalog enrich link --tag ai:enrich-1  # people → Wikidata (~7 requests a person, resumable)
.venv/Scripts/python -m boio_catalog enrich fetch                  # profiles, Commons licences, intros, work items
.venv/Scripts/python -m boio_catalog enrich facts --out <dir>      # authors.json / works.json: fact lists for the writers
# works only (keep the authors): enrich select --works 400 --works-only --only-source wikipedia; enrich fetch --works-only
.venv/Scripts/python -m boio_catalog enrich boxes --facts <dir> --tag open:enrich-1   # tier-2 facts boxes, photos
#   (write the texts from the fact lists: drafts.json)
.venv/Scripts/python -m boio_catalog enrich quotes drafts.json --facts <dir> --out quoted.json   # withhold unquoted facts
#   (check quoted.json independently: RULES.md → checked.json)
.venv/Scripts/python -m boio_catalog enrich load <checked.json> --tag ai:enrich-1
.venv/Scripts/python -m boio_catalog enrich apply                  # → catalog.person / work now (build does it too)
.venv/Scripts/python -m boio_catalog enrich stats
.venv/Scripts/python -m boio_catalog enrich revoke --tag ai:enrich-1   # undo a run, then `enrich apply`
```

| Raw source | Content |
|---|---|
| `wikidata_profile` (person QID) | labels, descriptions, life dates with precision, places, awards (P166 + P585 year), genres, movements, occupations, notable works, languages, citizenship, native name, P18 images with their Commons licence, sitelinks |
| `wikidata_label` (QID) | bn/en labels (+ P31) of every item a profile points to, and of award winners |
| `wikipedia_person` / `wikipedia_work` (QID) | bn/en article intros (CC BY-SA 4.0): fact sources and tier-3 candidates, never shown |
| `wikidata_work_facts` (work QID) | genre, main subject, characters, setting, based on, series, P577 of the selected works' items |
| `wikipedia_award_list` (page title) | winner list pages with revision id; each winner line's linked article resolved to its QID |

- **`catalog.enrichment`** (persistent): one row per text (`bio` / `description`, `lang`), facts box (`facts`), `photo` or tier-3 candidate (`wikipedia_intro`), with `tier`, the `facts` a text rests on, the independent `check_result`, the run tag in `source`, and `revoked_at`. A newer text for the same field supersedes (revokes) the older one.
- **What pages read** (filled by `enrich apply` and by every `build` on its staging tables, before overrides): `catalog.person.bio_bn`, `bio_en`, `bio_source` (`boio` | `author` | `librarian`), `profile` (facts box JSON, photo included); `catalog.work.description` (Bangla) + `description_en` with `description_source = 'boio'`, replacing Wikipedia's text, never a person's (D-038). Tier 3 never reaches these columns. Production gets them in the snapshot (`catalog.person` / `work` ship whole); `catalog.enrichment` stays local.
- **Wikidata links** are field overrides (`person.wikidata_qid`, `source` = run tag, `editor` `ai-enricher`), so `revoke` undoes them like the admin panel's Undo. Ambiguous ones are `person_wikidata` review items (`|enrich` keys) that `build` keeps producing until decided.
- **Cross-check** (`enrich facts`): box years an intro states differently are withdrawn (`disputed:` lines in the output; the facts list says "withdrawn" so texts can't state them), and a Wikidata death date is dropped when an intro gives a birth date only (RULES "Author profiles"). A link found wrong later: revert that one override (admin Undo or `curate.revert_override`), queue it as a `person_wikidata` item, rerun `facts` + `boxes`; `apply` drops the profile because the person has no QID.
- Builds from a checkout without this code leave the new columns empty (the rows in `catalog.enrichment` survive): run `enrich apply` after such a build.

## Pieces and anthologies

Rules: RULES.md "Pieces" and "Anthologies". Anthologies are computed by the app (`src/server/catalog/db.ts`), nothing to run. Pieces: code `boio_catalog/pieces.py`, schema `sql/010_pieces.sql` (idempotent, additive; apply with psql, `migrate` also runs it).

```bash
docker exec -i boio-catalog-db psql -U boio -d boio_catalog < sql/010_pieces.sql
.venv/Scripts/python -m boio_catalog pieces fetch                    # WDQS, ~15 queries → raw 'wikidata_piece'
.venv/Scripts/python -m boio_catalog pieces editions                 # WDQS: edition items (text page, book printed in) → raw 'wikidata_piece_edition'
.venv/Scripts/python -m boio_catalog pieces plan --out plan.json     # dry run: counts, by author, random samples
.venv/Scripts/python -m boio_catalog pieces apply --tag wd:pieces-2  # catalog.piece (+ slugs) / piece_in
.venv/Scripts/python -m boio_catalog pieces revoke --tag wd:pieces-2 # undo a run
.venv/Scripts/python -m boio_catalog pieces pages                    # bn Wikisource text pages, fetched once (--refresh to refetch)
.venv/Scripts/python -m boio_catalog pieces texts --tag ws:texts-1   # cleaned public-domain texts → catalog.piece_text (no tag: dry run)
.venv/Scripts/python -m boio_catalog pieces audio --tag ws:audio-1   # free recordings in use on the piece's pages → catalog.piece_audio
.venv/Scripts/python -m boio_catalog pieces revoke-media --tag ws:texts-1   # or ws:audio-1
```

- **`catalog.piece`** (persistent): id (uuid5 of the QID: stable across revoke / re-apply), `slug` (set once, never changed), Bangla / English title, `kind` (poem · story · novella · essay), author `person_id`, `year`, `wikidata_qid`, `wikisource_url`, `public_domain`, `sitelinks`, `work_id` (set when the piece became a catalog book: the page redirects there), run tag in `source`, `revoked_at`.
- **`catalog.piece_text` / `catalog.piece_audio`** (persistent): the stored, cleaned text of a public-domain piece (read on `/piece/<slug>`, never fetched at page view) and its free recordings (played with `preload="none"`).
- **`catalog.piece_in`** (persistent): piece → book, `evidence` (`edition` | `published_in` | `contents`), `detail` (Contents position), run tag, `revoked_at`.
- **Views** `catalog.piece_live` / `piece_in_live`: live rows with person and work ids followed through `catalog.redirect`. The app reads these only (book page Contents links and "Famous pieces in this book", author page "Famous poems and stories", `/piece/<slug>`); builds without 010 show none of it.
- `build` never touches these tables. After a build, run `pieces apply` again (same or a new tag): it re-links books whose ids changed, adds new links and redirects pieces that became books. Production snapshots carry the live rows (`snapshot.py` READ).
- Hearts on pieces live in the app (demo: this browser's localStorage, `src/lib/mock/hearts.ts`), not in the catalog.

## Trivia ("Did you know?")

Rules: RULES.md "Trivia". Code `boio_catalog/trivia.py`, schema `sql/011_trivia.sql` (idempotent, additive; apply with psql, `migrate` also runs it).

```bash
docker exec -i boio-catalog-db psql -U boio -d boio_catalog < sql/011_trivia.sql
.venv/Scripts/python -m boio_catalog trivia fetch                     # WDQS + wbgetentities → raw 'wikidata_trivia_cand', 'wikidata_trivia'
.venv/Scripts/python -m boio_catalog trivia plan --out plan.json      # dry run: matches, facts by kind, 30 random shown facts
.venv/Scripts/python -m boio_catalog trivia apply --tag wd:trivia-1   # catalog.trivia
.venv/Scripts/python -m boio_catalog trivia revoke --tag wd:trivia-1  # undo a run
```

- **`catalog.trivia`** (persistent): id (uuid5 of the work's QID, or its work id for catalog counts, + kind + subject: stable across runs), `work_id` at apply time, `wikidata_qid`, `kind`, `text_bn` / `text_en` (template sentences, Bangla digits in Bangla), `data` (the QIDs and values it rests on), `basis` (`wikidata:P144`, `catalog:publishers` …), `interest` (0–100), `rank`, run tag in `source`, `revoked_at`.
- **View** `catalog.trivia_live`: live rows with the work id followed through `catalog.redirect`. The app (`workTrivia` in `src/server/catalog/db.ts`) shows only `interest >= 50` on the book page; builds without 011 show nothing.
- `build` never touches the table. After a build, run `trivia plan` / `apply` again: it re-matches works (ids may change), refreshes counts and revokes facts the new run no longer makes (`revoked_by 'superseded'`). Production snapshots carry the live rows (`snapshot.py` READ).

## External links

RULES.md "External links". Schema `sql/012_link_issue.sql` (apply with psql). The app records failed loads; these re-test them:

```bash
.venv/Scripts/python -m boio_catalog links check                # re-test reported links (two fails = confirmed)
.venv/Scripts/python -m boio_catalog links sweep --sample 300   # weekly: random sample of every stored outside URL
.venv/Scripts/python -m boio_catalog links report               # counts by status, newest confirmed
```

## Decisions

People correct the catalog in the app ([plan D](../docs/07-catalog-plan.md)); everything they decide is stored in persistent tables (`sql/005_review.sql`, never truncated) so every build re-applies it. Apply that file directly with psql (it is idempotent; `migrate` also runs it).

| Who | Where | Stored in |
|---|---|---|
| Librarians (`role` librarian/admin on the user, or `CATALOG_STAFF_USER_IDS` for local work) | `/admin/catalog/review` (404 for anyone else) | `review_queue.status` (`open → accepted / rejected / skipped`, `decided_by`, `decided_at`, `note`) + `decision` / `override` |
| Readers | "Suggest an edit" on book, author, publisher pages (5 per 10 min, 30 a day per user or IP; only the user id is kept) | `suggestion` |
| Authors, publishers | "Claim this page" → a librarian verifies | `claim` → `owner` (a row = verified badge; `demo:<id>` = the demo storefronts in `src/lib/mock/catalog-map.ts`) |
| Verified owners | "Edit" on their own books: subtitle, year, series + number, description, contents. Never ratings or reviews | `override` with `check_status 'pending'` (applied at once, spot-checked in the queue as `owner_edit`) |

Every action is in `edit_log`. **Undo** on a decided item revokes its `decision` rows (`revoked_at`; build ignores them) and deletes its `override` rows, restoring the value each replaced (`override.old_value`) unless a newer edit of that field exists. Rows carry `source` = `review:<id>`, `suggestion:<id>` or `owner:<type>/<id>`. App items live outside `review_queue` because build deletes open queue rows it no longer produces; decided queue rows survive (`ON CONFLICT DO NOTHING` keeps their status).

### Field overrides (`catalog.override`)

Applied to `catalog.*` immediately by the app, and by `apply_overrides` at every build (newest per field wins; ids followed through `redirect`), on the staging tables before the swap. Lists and search (`serving.book_search`) show them after the next refresh.

| Entity | Fields | build.py |
|---|---|---|
| work | title, subtitle, first_year, series, series_pos, visibility, kind (single / collection / part) | set as given (`OVERRIDABLE`) |
| work | `description`: value `{"text", "source": "author"\|"publisher"\|"librarian", "url": null}` | `description` / `description_source` / `description_url` replace what `DISPLAY_DESCRIPTION_SOURCES` picked; `text` null (or the value null) = the pipeline's choice. The app credits these as "From the author" / "From the publisher" / "From the Boi-O librarians" |
| work | `contents`: value = list of lines | `work.extra.contents` (swapped with the work), and `apply_contents` (run by `series.write`, so by `build` and `series`) replaces that work's `catalog.work_content` with the lines (source `owner`, unlinked) and drops its `contains` links; an empty list = the source's contents. The app shows `extra.contents` first, so an edit shows before the next build |
| person | name_bn, name_rom, born, died, wikidata_qid | set as given |
| person | `bio_bn`, `bio_en`: text | replaces the Boi-O summary; `bio_source` `author` when the override's source is `owner:…`, else `librarian`; a Boi-O summary in the other language is dropped (README "Author profiles") |
| person | `awards`, `genres` (lists of `{"bn", "en", "year"}`), `photo` (`{"url", "license", …}` or null) | replace that part of `person.profile` |
| publisher | name_bn, name_en, kind, country, city, distributor, website, visibility | set as given (profile: sql/009_publisher_profile.sql) |
| edition | publisher_id | set as given; `extra.publisher_status` becomes `manual` |
| edition | publisher_status (`publishers.STATUSES`: `not_self`, `confirmed_self` …) | `extra.publisher_status` (shows or hides "Self-published") |

### Structural decisions (`catalog.decision`)

Code: `boio_catalog/decisions.py` (`load` + helpers), applied in `build.py` at the step named below. Rows with `revoked_at` are skipped. Ids are followed through `redirect`; then entities are found again through `key_map`, so a decision still lands when ids move: people and publishers by their name nodes (`data.a_key` / `data.b_key` when present, else every `key_map` key of the id), works by their editions (`key_map` keys `ed:<edition id>`, edition merges of this build followed). A decision whose entities no longer exist is counted (`decisions:` line and `build:` stats) and skipped. `build` prints what each kind did.

| kind | From | build.py |
|---|---|---|
| `same_person` (subject a, object b) | `person_link` approved; "duplicate" report on an author | step 3, before every rule: the two clusters are unioned (`decisions.link_decisions`); the older id survives (Resolver), the other gets a redirect |
| `not_same_person` | `person_link` rejected | step 3, before every rule: a cannot-link pair in the person DSU (`DSU.forbid`). Any union that would put both sides in one cluster is refused and counted: `_link_names` (shared ISBNs, Open Library alternate names), `_link_scripts` (sound + title), Wikidata person links, and a `same_person` decision too |
| `same_person` / `not_same_person` (also) | `person_dup` approved / rejected | as above |
| `same_publisher` / `not_same_publisher` | `publisher_link` or `publisher_dup` approved / rejected; "duplicate" report on a publisher | the same, step 4, in the publisher DSU |
| `not_same_person` / `not_same_publisher` with `data.a_key` + `data.b_keys` | `curate` (`{"action":"not_same_publisher","a_key":"n:<norm>","b":<id>}`) | splits one spelling out of a cluster it was wrongly merged into: the cannot-link pair is that one name node (`a_key`) against the cluster's other key_map name keys at decision time (`b_keys`), so the next build keeps the node apart while the rest of the cluster stays together |
| `merge_work` (subject from, object into) | "duplicate" report on a book | step 5, before the rules: every edition of `from` joins `into`'s; `Resolver.resolve(prefer=…)` keeps `into`'s id (the end of a from → into chain), `from` gets a redirect |
| `translator_credit` (subject S, object T; `data.edition_id`, `data.person_ids`) | `translator_author` approved with the target picked | step 5: S's editions join T; on S's editions, the author credits of exactly `person_ids` become translator credits and every other author stays (`decisions.recredit_translators`; this still finds S's editions after S was redirected into T). `person_ids` should be the translator(s) the reviewer picked, not every author of S |
| `isbn_same_edition` (`data.isbn`, `data.source`, `data.source_id`) | `isbn_conflict` "Same book" | step 2: that record stays in the group keeping the ISBN (`decisions.split_isbn_group`). The queue item's dedupe key `isbn:<isbn>:<source>:<source_id>` carries the shared ISBN (builds before 2026-12 wrote `?` for most items; decisions with `isbn = '?'` still match on the record) |
| `work_relation` (subject adaptation, object original; `data.kind`, `data.detail`) | `work_relation` approved with one candidate | the row is added to `catalog.work_relation` (works found by their editions) unless the rule already made it |
| `work_wikidata` (subject work; `data.qid`) | `wikidata_match` approved | a high-confidence match: its editions count for Wikidata person links (step 3c) and are seeds of the item in work grouping (title check skipped), the item's language/title set `orig_lang` / `orig_title`, identifier `wikidata`. An item never fetched (`wikidata-fetch`) still gives the identifier |
| `not_work_wikidata` (subject work; `data.qid`) | `curate apply` `{"action": "not_work_wikidata", "work", "qid"}` (a wrong item: another work of that name) | step 5: the work's editions never take that item (`ed_wd`, seeds), nor its Wikipedia article; `trivia` skips the pair. Applied at once too: the item's identifier, the Wikipedia text and the facts built on it leave the work |
| `person_wikidata` (subject person; `data.qid`, `data.key`) | `person_wikidata` approved | step 3c: those name nodes are tied to the QID before the Wikidata person step (over Open Library's id); names spelling another author of a matched work go to review instead of joining (also written as override `person.wikidata_qid`) |
| `not_person` (subject person; `data.label` publisher / organisation / group / junk, `data.keys` the name nodes it had) | a credited "person" that is not one (AI name review, checked twice; see RULES.md "Merging people") | after extract, before editions and people: every author, translator or editor credit whose name node is listed is dropped, except an organisation that is a record's only author (kept as corporate author, RULES.md) (all books, every source); a publisher or organisation name becomes the edition's publisher when it has none; when it was the only author, the dropped name still keeps the edition apart in work grouping (authorless editions group by title + publisher + that name, so "Proceedings … (1st 2004)" and "(2nd 2005)" stay two works) |
| `drop_credit` (subject work, object person; `data.role`) | only when no source record is traced in `catalog.credit_source` (else `drop` patches on each record, docs/12): "wrong author" report with the person picked | before work grouping, the credit is removed from the work's editions (so it cannot merge works), and at write time from every edition of the resulting work (`role` author or translator in grouping; any role in `contribution`) |
| `cover_block` (subject work; `data.url`) | only when no source record carries the URL (else `set cover = null` patches, docs/12): "wrong cover" report approved (the cover picked; a work with one cover needs no pick), or curate `cover_block` | the cover row goes at once; build never stores that cover URL again, so the work's other covers or the generated cloth cover show. Undo: the cover returns at the next build |
| `cover_block` with `data.file`, `data.edition` | a rights holder's removal approved (D-078; people only, never the curator): one row per stored cover of the editions showing it | the app leaves it out at once (`BLOCKED_COVERS`, db.ts); `covers apply` drops that URL, that stored copy and any cover of that edition; `covers serve` / `push` remove the files. Undo: back at once until a build has dropped the row, then at the next build |
| `not_same_work` | reserved (no UI yet) | step 5: a cannot-link pair in the work DSU between the two works' editions; every rule (and `merge_work`) respects it |
| `split_edition` (subject edition, object work; `data.group`, `data.into`) | `curate apply` `{"action": "split_edition", "work", "editions", "into"}` (no UI yet) | step 5: the edition takes no automatic work key and is a cannot-link pair with the work's other editions; editions with one `group` are one work, or join the `into` work |

Checking after a build (RULES.md "Decisions"): `same_*` / `merge_work` pairs share an id, `not_same_*` pairs don't.

Approvals with no durable effect: `isbn_conflict` "Keep apart" (the build already splits), `translator_author` / `work_relation` / `wikidata_match` rejected (the build already leaves them alone). Queue kinds the UI doesn't know show their payload and record the decision only.
