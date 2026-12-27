# Catalog quality and maintenance plan

_2026-12-11. Follows [07 Catalog plan](07-catalog-plan.md), D-029 to D-032. Rules stay in [catalog/RULES.md](../catalog/RULES.md)._

> The plan of 2026-12-11, kept for its reasons; several parts are built or were replaced by later decisions. How the work is done today: [CATALOGING](../catalog/CATALOGING.md).

What to fix in the work so far, what to add next, and how the catalog keeps improving without breaking. Order: fix what is wrong on pages, then fill gaps on popular books, then make every step repeatable.

## 1. Fix now (wrong or broken on pages)

| # | Problem | Cause | Fix |
|---|---|---|---|
| 1 | Author photos don't load | Wikimedia now serves thumbnails only at standard widths; stored 240 px links return 400 | Request a standard width (250 / 330 px); then copy photos to Boi-O's own storage (§4) so a source change never breaks a page |
| 2 | "Read free" opens a page with no text | Links point to Wikisource `রচনা:` pages, which list editions, not the text | Link only to an edition page that holds the text (checked by length); otherwise no link |
| 3 | Mayurpankhi shown as an author | A house name without a publishing word is not caught by the house-credit rule | A credit equal to the edition's own publisher (a trade house) is not an author; measured on all houses with 20+ editions |
| 4 | "Ganguli, Taraknath" | Library-style "Surname, Given" names (234 people, 608 credits) stay inverted and apart from the same writer in Bangla | Turn "Surname, Given" into "Given Surname" at extract, then the usual cross-script linking joins them |
| 5 | Popular books show Wikipedia text | `DISPLAY_DESCRIPTION_SOURCES = ["wikipedia"]` (D-023) | Show a Boi-O summary written from facts instead; Wikipedia stays a fact source (D-029 tier order) |
| 6 | Co-written textbooks under "Appears in" | Anthology rule counts authors only | Literature only for "Appears in"; academic and report types show "Co-written / যৌথ বই" in the author's own list |

## 2. Fill gaps on what readers see first

Scope first: the 5,000 most popular listed works and their authors, then classics.

- **Covers** (07 §F, starts now):
  1. Today only 2,428 works have a cover (1,403 listed, of 265,199). Check the stored links for size and placeholder images first.
  2. Fetch Open Library covers by ISBN for the top 5,000 works (slow background job; their API is rate-limited).
  3. Wikimedia Commons covers of public-domain classic editions.
  4. A generated cover in the Mela Kantha style for every book without one, so no page shows an empty box.
  5. Publisher uploads through claimed pages and the outreach kit: the long-term source.
- **Author photos:** public-domain and CC0 first; Creative Commons (BY, BY-SA) photos with a small credit in an info popup, for famous and classic authors (user, 2026-12-11). No photos of living people taken from third parties without a free licence.
- **Author bios and book summaries:** next run covers the top 5,000 works' authors and the 269 works now showing Wikipedia text; then classics.
- **Pieces:** widen for classic writers (Nazrul, Jibanananda, Jasimuddin, Sukumar Ray, Madhusudan, Lalon …) from curated lists on Bangla Wikipedia and Wikisource indexes, not only Wikidata. Each piece page gets a one- or two-sentence "About" (Boi-O summary, from facts).

## 3. Make every step repeatable

| Area | Today | Plan |
|---|---|---|
| Running a build | `build`, then `slugs`, `enrich apply`, `pieces apply` by hand; a build from another checkout leaves new columns empty | One command `refresh` runs them in order and prints one report; old checkouts refuse to build when the database schema is newer than their code |
| Checking a build | Counts printed, read by eye | A quality report saved per build (counts per rule, type, visibility, coverage of covers, bios, descriptions). The build stops before the swap when a count moves more than a set percentage, unless approved |
| Golden pages | None | 30 famous books and authors with expected facts (author, original language, series, publisher, type); a test fails if a build changes them |
| Automated changes | Tagged and revocable (enrich, pieces, not_person) | Same for every new job; one `revoke --tag` for all of them |
| Media | Links to other sites | Copies in Boi-O storage with source, licence, credit, size and checksum; a weekly link check |
| People's edits | Overrides and decisions, re-applied every build | Owner editing for bio, photo, description and cover; staff review queue in /admin |
| Curation | `/catalog-curation` sessions | Weekly: review queue, new popular works, owner edits, reports; journal kept |
| Sources | Fetched once | NANL monthly, Wikidata and Wikipedia quarterly, Open Library yearly; each run tagged |
| Production | Snapshot export and load | Snapshots also carry profiles, pieces and media lists; tested restore |
| Tests | 170 unit tests, one old failure | Fix the old failure; run tests and the golden pages in CI before any build reaches production |

## 4. Media storage

Covers and photos are copied, never hotlinked: original plus 2 sizes, stored by checksum, with `source`, `licence`, `credit`, `source_url` and the date fetched. Local folder in development, S3 behind CloudFront at launch (docs/08 §12). A removal request deletes the file and blocks it from being fetched again.

## 5. Order of work

1. Fixes 1–4 (one build).
2. Fix 5 and the next summary run; covers steps 1–2 and 4.
3. The `refresh` command, quality report and golden pages, before the next large data change.
4. Photos with credits, pieces for classic writers, Commons covers.
5. Owner editing, media storage on S3, CI.

## 6. Pieces: "Appears in" (2026-12-11)

Filled from Wikidata *editions*: each printed text of a poem or story on Bangla Wikisource is an edition item naming the book it was printed in. That book is matched to the catalog book of the same title by the same author (`pieces editions`, then `pieces apply`). The same editions give "Read free" a page that holds the text. Gaps: Nazrul, Jasimuddin, Lalon and most writers after 1950 have few edition items; their pieces need curated lists (Bangla Wikipedia and Wikisource indexes, publisher contents files, curation) — §2.

## 7. Trivia: review of the idea

**Worth doing, as short facts first and quizzes much later.** Readers like "did you know" facts and they make thin pages worth a visit, but a wrong or spoiling fact costs more trust than a missing one.

| Option | Verdict |
|---|---|
| **Facts from data** ("জানেন কি?" / "Did you know?"): adapted into a film (Wikidata P4969 / P144), awards (P166), set in (P840), first published in a magazine, translated into N languages (catalog editions), most-hearted piece of the author | **First.** Template sentences from facts already stored or fetched with the profiles; no free AI text; each fact keeps its source; same revoke tags as enrichment |
| **Boi-O written facts** (AI from sourced facts, like the bios) | Second, popular and classic works only, same quote check and samples (0 wrong in 30) |
| **Reader-submitted trivia** | Later, with the app database: one fact per post, a source link required, spoiler flag, staff or owner approval before it shows, hearts to rank (fits D-027) |
| **Quizzes** | Last: needs a body of checked facts and a reason to play (clubs, events) |

Rules to add to RULES.md when built: facts only, never opinions; no plot twists unless marked as a spoiler and hidden; no quotes over a line from works in copyright; a fact about a living person only from a source; owners can hide a fact about themselves. Shown as a small accordion under About on work, author and piece pages, at most 3 facts, hidden when there are none.

## 8. Build speed

Measured before 2026-12-11: refreshing `serving.book_search` alone takes ~400 s whether plain or `CONCURRENTLY` (commit e607668: the time is in the view's query, so switching the refresh mode did not help). Next:

1. Time every stage (the build log now carries a clock).
2. Build `book_search` as a table in the staging step, from data the build already holds in memory, and swap it in with the other tables, instead of a materialized view whose query re-reads every table.
3. Skip unchanged sources: fetch stages already cache; the extract stage can reuse its pickled output when `raw.record` has not changed since the last build.
4. Parts that only touch new tables (`enrich apply`, `pieces apply`) never need a full build.

## 9. External links: detect, notify, repair

Boi-O shows or links to outside resources: Commons photos and audio, Wikisource texts, Open Library covers, Wikipedia, the Rokomari price link. Any of them can move or vanish. Goal: a reader who hits a broken one sees a clean fallback, and staff hear about it without anyone filing a report.

| Layer | How |
|---|---|
| **Fallback on the page** | Images, audio and covers have an error handler: a photo falls back to initials, a cover to the generated cover, audio and "Read free" hide. The reader never sees a broken box. |
| **Automatic report** | The same handler sends a tiny beacon (`navigator.sendBeacon` to `/api/link-issue`: URL, kind, entity, page), once per URL per session; no user data. Outbound links (Rokomari, Wikisource page) can't be observed across sites, so those rely on the checker below plus a "Report a problem / সমস্যা জানান" item in their info popup. |
| **Record** | `catalog.link_issue (url, kind, entity_type, entity_id, first_seen, last_seen, reports, status, resolution)`: one row per URL, counts repeats; the endpoint is rate-limited and only accepts URLs the catalog actually stores (no open relay, no spam). |
| **Confirm** | A light checker re-tests reported URLs (HEAD, then GET), and once a week samples all stored external URLs at ≤ 1 request per second per site. A confirmed failure opens a review item `link_broken`; a flaky one closes itself. |
| **Notify** | Staff see a count on /admin/catalog and in the daily curation summary; at launch also an email or Slack message when confirmed failures pass a threshold. |
| **Repair** | `/catalog-curation` (AI) works the `link_broken` queue first: find the new location (Wikidata or Commons rename, Wikisource page move, a new Open Library cover id), or retire the link with a tagged, revocable decision; anything unclear goes to a person. |
| **Prevent** | Copy media we're allowed to host (covers, PD and CC photos, PD texts — texts are already copied) into our own storage (§4), so most links become internal. |
