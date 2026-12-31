# The catalog's core

D-120. A database with the schema `core` has it: there the old build and the old ways of writing `catalog.*` refuse to run.

We permanently keep what exists, what belongs together and what we corrected. Everything a reader sees is worked out from those and the
sources, one book at a time. Rules place new records and suggest; they never move what is there.

## Layers
| Layer | Schemas | Written by |
|---|---|---|
| Sources: what others said | `raw`, `clean`, sourced facts in `ref` | importers; `clean.patch` for one record's text |
| Core: our truth | `core` | the six actions only |
| Desk: who changed, who read, what waits | `desk` | the log trigger, readers, rules |
| Shown: what the app reads | `catalog`, `serving` | worked out from the two above, never by hand |

Tables and their rules: `catalog/sql/core/core.sql` (its own folder: `migrate` runs every file in `sql/`).

## Work with it
| Task | Command (`python -m boio_catalog.…`) |
|---|---|
| Correct | `desk apply lines.jsonl --who round-8` (`--dry-run` first); the lines are those of `curate apply` |
| Take in what staff and the live site changed | `desk intake`, after `snapshot pull` |
| Undo, look at one change | `desk undo 1234 --why "…"`, `desk show 1234` |
| Open questions; a line with `"task": N` answers one | `desk tasks`, then `desk apply`; for a waiting record `core_import place --answers FILE` |
| Pages that may be one book → questions | `core_import doubles --part 1/4` |
| Where the catalog stands | `progress` (`priority`, `sources`, `covers`, `all`) |
| Place new records | `clean run`, then `core_import place` (`--dry-run` first) |
| Close the session: addresses, categories, shown titles, search | `bash close_session.sh` |
| Every page anew (after a change to a formula) | `pages all`; `pages facts` when many books came in |
| Is it sound? | `tests/test_core.py`; on a copy `core_trial`, `core_import trial`, `core_check` |

`desk apply` remakes the pages it touches in the same transaction, and moves readers' rows along (`ops.reconcile_catalog_ids`,
`db/migrations/0027`): a merge moves shelves, reviews, hearts and follows; undoing it brings them back with what the reader did since.

## Actions
Everything happens inside a change set: `SELECT desk.begin(action, who, why)`, then the change, in one transaction. A write outside one is refused.

From Python always through `catalog/boio_catalog/desk.py`.

| Action | How |
|---|---|
| merge | `desk.merge(gone, stays)`; refused for a pair judged different, or for two Wikidata items |
| split | `desk.split_person(person, credits)`, `desk.split_work(work, editions)`; both can go to one that exists |
| move | `desk.move_record(source, source_id, edition)`; the record's credits go along |
| set, link | insert or update in `core.fixed_value`, `series_book`, `contents`, `work_link` |
| type | the work's `kind_hint` in `core.fixed_value`; its page works out where it shows |
| sacred | the book is merged into the text it is, one of `src/lib/sacred-texts.json` (`sacred.py`); `not_sacred`: read, and it is a book |
| leave out | `core.thing.status = 'withheld'`, reason `left out: school` / `coaching` / `form`; refused while readers have the book |
| give a page | `give_page`, with what vouches for it: a book held back as one shop's word only gets its page, with its edition, people and publisher |
| keep apart | a row in `desk.pair` |
| undo | `desk.undo(change set)`; puts the rows back exactly, or names the later change set that rests on it and changes nothing |

`catalog/tests/test_core.py` makes random changes and undoes them in random order.

## Rules
- A link never leads to a merged thing; the database checks it at commit.
- Who wrote a book is corrected in `core.credit`, never in `clean.patch`, so the two cannot disagree.
- A formula that takes "the most common" value has a fixed order for ties.
- Levels (verified, checked, read once) are worked out from `desk.reading`, not stored on values.
- Withheld books stay in core with their reason and never reach `catalog.*`.

## Pages
`pages.remake(works, people, publishers)` works out the rows of those pages and of every page that shows something of them, and writes only what
differs. A person's change reaches their books; their life years, language and "mostly translated" reach all of them. Without arguments: every page.
- Many small remakes give the same as one full remake: `core_trial` checks it with random changes on real data.
- Facts that need the whole catalog (the words of real titles, institutions, registrant blocks) stand in `core.fact` and move only with `pages facts`.
- Shown titles (D-118), categories, poems, trivia and search are not worked out per page: `close_session.sh` does them once a session.
- Some values in `core.fixed_value` only settle a tie: `tie title`, `first record` (which of two records of one source speaks), `kept name_bn` (the spelling
  shown at the switch, until a person changes it).

## New records
`core_import.py` puts a record on a book only when something names it: a shared ISBN or Open Library work the title or a name agrees with, or the same
title by the same person. Two possible books, or evidence that disagrees, become a question in `desk.task` and the record waits. The rest are new books.
Measured on records of books that readers confirmed, hidden and placed again (`core_import trial`).
