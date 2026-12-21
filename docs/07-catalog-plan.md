# Catalog plan

How Boi-O's own book catalog gets organized and kept correct. Decision: [D-023](01-decisions.md). The exact rules the pipeline follows are in [`catalog/RULES.md`](../catalog/RULES.md).

## A. Cleanup

**Visibility.** Every work is one of:

| | Where it shows |
|---|---|
| **Listed** | Everywhere |
| **Unlisted** | Exact search and ISBN scan only; not in Discover, rails or browse |
| **Hidden** | Nowhere |

- Titles in scripts other than Bangla and Latin (Korean, Chinese …) are hidden unless verified in the ISBN registry and popular.
- Arabic and Urdu titles are unlisted, not hidden: religious books in those scripts are common here.
- English books known only from Open Library, with no Bangladeshi ISBN, are unlisted.
- Exam guides and textbooks (SSC/HSC, BCS, গাইড, সাজেশন, শ্রেণি …) are marked academic and unlisted.

**Better merging.**
- Tags like ": A Novel" or "উপন্যাস" at the end of a title are ignored when matching.
- When a store or the registry credits the translator as the author, the edition still joins the original work if the title matches a translated foreign work and the credited person is not that work's author. Weak cases go to review.

**Rebuilds don't block the app.** The search view refreshes outside the write lock and without blocking reads. In production, rebuilds run on a copy that is swapped in.

## B. Collections, volumes and series

**What others do.** Goodreads treats an omnibus or "Complete Works" as its own work, with its own ratings, and lists it in a series as "#1–3". LibraryThing also records "contains / contained in". Boi-O does both.

**Model.**
- `work.kind`:
  - `single`
  - `collection`: সমগ্র, রচনাবলী, অমনিবাস, সংকলন, শ্রেষ্ঠ গল্প, ভলিউম, box set
  - `part`: one volume of a single long work, like শ্রীকান্ত ১ম পর্ব
- **Contains / contained in links, in order.** A collection's page says "Contains: …", each item linked with its own rating. Each work says "Also in: …".
- **Series**, with positions as text ("3", "1–3", "ভলিউম ১২"). A series page lists single books and, separately, collections. Main ones: তিন গোয়েন্দা, মাসুদ রানা, ফেলুদা, হিমু, মিসির আলি, ব্যোমকেশ, শার্লক হোমস.

**Ratings and reviews.**
- A collection is rated on its own; its quality depends on the translation, selection and print.
- A rating is never copied into the books inside.
- Shelving a collection offers "Also mark the N books inside as read?", so reading goals count তিন গোয়েন্দা ভলিউম ১ as three books.

**Finding them.**
- Title patterns give the kind and volume number, reading Bangla numerals and ordinal words.
- Contents come from, in order:
  1. Wikidata "has part"
  2. Bangla Wikipedia series lists
  3. Publishers and librarians (D)

  Anything uncertain goes to review.

## C. Merge rules

- Title evidence plus author evidence, always.
- Every merge records its reason, so it can be explained and undone.
- Manual decisions survive rebuilds.
- Each build reports counts per rule and a random sample to check.

## D. Who keeps it right

| Who | What |
|---|---|
| **Readers** | "Suggest an edit / report a problem" on every page: wrong author, duplicate, missing volume. Suggestions go to the review queue. |
| **Librarians** (trusted readers) | Work the review queue: merge, split, series and contents. Every edit is logged and can be undone. |
| **Authors and publishers** (claimed, verified pages) | Correct their own books; add series order, contents, descriptions and later covers; list upcoming Boimela titles. Applied at once, spot-checked. They never touch ratings or reviews; an author's note is fine. |
| **Pipeline** | Monthly rebuild from all sources; every decision above is re-applied. |

**Build order:**
1. Admin review queue page. *Built: `/admin/catalog/review`.*
2. "Suggest an edit". *Built.*
3. Author and publisher claims. *Built; owner edits are spot-checked in the queue.*

Decisions are stored for the pipeline to re-apply ([README "Decisions"](../catalog/README.md#decisions)); build.py still has to read them.

## E. Bangla first

- The Bangla title leads. Romanized and phonetic spellings are all searchable ("pother pachali", "পথেরপাঁচালী", "Pather Panchali").
- Indian (Ananda, Dey's) and Bangladeshi reprints are editions of one work. Cheap reprints with wrong data are the main source of duplicates.
- "New at Boimela" comes from the ISBN registry's registration dates.
- Translations sit under the original work. A review can say which translation was read, since translation quality matters a lot to Bangla readers.

## F. Covers (started 2026-12-21, D-061)

| Source | Rights |
|---|---|
| Publisher uploads through claimed pages | Clean; the main long-term source |
| Wikimedia Commons | Free licences, credited per image |
| Open Library lookups by ISBN | Open; their API is rate-limited, so a slow background job |
| Reader photos | Moderated; the reader grants permission when uploading |
| Google Books thumbnails | Shown with a link back; storing them isn't allowed |
| Rokomari | Small copies for discovery (D-061); legal review before the public launch |

Covers are copied to Boi-O's own storage as small WebP thumbnails named by checksum (catalog/RULES.md "Covers"); source and rights live in `catalog.cover`, the fetch result in `clean.cover_file`. A work's cover is chosen in this order: manual choice, publisher upload, the most common Bangla edition with a cover, any edition's cover, then a generated cover.
