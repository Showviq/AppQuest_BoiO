# The catalog's core

D-120. In work on the branch `feat/catalog-core`; the build (`catalog/README.md`) still makes the live catalog.

We permanently keep what exists, what belongs together and what we corrected. Everything a reader sees is worked out from those and the
sources, one book at a time. Rules place new records and suggest; they never move what is there.

## Layers
| Layer | Schemas | Written by |
|---|---|---|
| Sources: what others said | `raw`, `clean`, sourced facts in `ref` | importers; `clean.patch` for one record's text |
| Core: our truth | `core` | the six actions only |
| Desk: who changed, who read, what waits | `desk` | the log trigger, readers, rules |
| Shown: what the app reads | `catalog`, `serving` | worked out from the two above, never by hand |

Tables and their rules: `catalog/sql/core/core.sql` (in its own folder, so that a build does not create them in the real database before the switch).

## Actions
Everything happens inside a change set: `SELECT desk.begin(action, who, why)`, then the change, in one transaction. A write outside one is refused.

| Action | How |
|---|---|
| merge | `desk.merge(gone, stays)`; refused for a pair judged different, or for two Wikidata items |
| split | `desk.split_person(person, credits)`, `desk.split_work(work, editions)`; both can go to one that exists |
| move | `desk.move_record(source, source_id, edition)`; the record's credits go along |
| set, link | insert or update in `core.fixed_value`, `series_book`, `contents`, `work_link` |
| keep apart | a row in `desk.pair` |
| undo | `desk.undo(change set)`; puts the rows back exactly, or names the later change set and changes nothing |

`catalog/tests/test_core.py` makes random changes and undoes them in random order.

## Rules
- A link never leads to a merged thing; the database checks it at commit.
- Who wrote a book is corrected in `core.credit`, never in `clean.patch`, so the two cannot disagree.
- A formula that takes "the most common" value has a fixed order for ties.
- Levels (verified, checked, read once) are worked out from `desk.reading`, not stored on values.
- Withheld books stay in core with their reason and never reach `catalog.*`.
