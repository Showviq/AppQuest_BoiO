# The catalog: how it works

Read this before any catalog work, then the one file for your task ([index](../README.md)). Why it is so: [decisions](../decisions.md) K1 to K3.

What exists, what belongs together and what we corrected is kept for good. Everything a reader sees is worked out from that and from
the sources, a book at a time. Rules place new records and suggest; they never move what is there. The aim, in this order: right, then complete, then many.

## Layers

| Layer | Schemas | Written by | Never |
|---|---|---|---|
| Sources: what others said | `raw.record` | importers, `purok add` | edited |
| Tidied sources | `clean.record`, `clean.patch` | `clean run`, `desk` | a guess |
| Core: our truth | `core` | the actions below, through `desk` | a change without who and why |
| Desk: who changed, who read, what waits | `desk` | the log trigger, readers, rules | |
| Shown: what the app reads | `catalog`, `serving` | worked out from the layers above | written by hand: the next remake undoes it |
| Facts with who says them | `ref` | `ref …` ([reference](reference.md)) | a fact without its source |

Core's tables and their rules: `catalog/sql/core/core.sql` (in its own folder, because `migrate` runs every file in `sql/`).

## Commands

From `catalog/`, `.venv/Scripts/python -m boio_catalog.…` with `PYTHONIOENCODING=utf-8`. Sources and imports: [sources](sources.md).

| Task | Command |
|---|---|
| Correct | `desk apply lines.jsonl --who round-8`, with `--dry-run` first |
| Take in what staff and the live site changed | `desk intake`, after `snapshot pull` and before a round |
| Look at a change, undo it | `desk show 1234`, `desk undo 1234 --why "…"` |
| Open questions | `desk tasks [KIND]`; a line with `"task": N` answers one, `{"action": "no", "task": N}` says no |
| Place new records | `clean run`, then `core_import place --dry-run`, read it, then without |
| Answer a waiting record | `core_import place --answers FILE` |
| Pages that may be one book | `core_import doubles --part 1/4` makes questions |
| Where the catalog stands | `progress` (`priority`, `sources`, `covers`, `all`) |
| End of a session | `bash close_session.sh`: addresses, categories, shown titles, search; only what is out of date. `session status` says what that is |
| Our own books (`ref.book`) up to date | `session books`, before a round of checking or `progress` |
| An empty database | `core init` |
| After pulling code with new files in `sql/core/` | `core migrate` (safe to repeat). Undo and its tests stop until it is done |
| After a change to `002_serving.sql` | `serving rebuild`, then the end of a session |
| Every page again, after a change to a formula | `pages all`; `pages facts` when many books came in |
| Is it sound? | `tests/test_core.py`; on a copy `core_trial`, `core_import trial`, `core_check` |

## Correcting

**Always `desk apply`.** It decides where a correction lands: in core, or as a patch on one source record. Who wrote a book is corrected in
`core.credit` even when the line names a record, so the two cannot disagree. Do not write `clean.patch` for a credit yourself.

One line is one correction, one change set and one undo:

| Action | What for |
|---|---|
| `merge_work`, `merge_edition`, `same_person`, `same_publisher`, `same_series` | join; refused for a pair judged different, or for two Wikidata items |
| `not_same_work`, `not_same_person`, `not_same_publisher` | keep apart. Only on proof that they differ: unproven stays open, or it blocks a later join |
| `split_person`, `split_edition`, `move_record` | part; the record's credits go along. Volumes that share an ISBN: move each record |
| `set`, `unset`, `patch` | one value: title, year, publisher, a field of one record |
| `drop_credit`, `translator_credit`, `not_person` | who made it. `not_person` of a book's only author needs a `label`: [people](people.md) "Corporate authors" |
| `type`, `leave_out`, `sacred`, `not_sacred`, `give_page` | what it is and where it shows ([taking in](taking-in.md), [types](types.md)) |
| `series_new`, `series_add`, `series_drop`, `series_name`, `series_kind`, `holds`, `one_book`, `own_volumes`, `set_out` | [series](series.md) |
| `work_wikidata`, `person_wikidata`, `not_work_wikidata`, `work_relation` | outside items, adaptations |

Fields of each line: the top of `catalog/boio_catalog/curate.py` and `desk.py`. The pages a line touches are remade in the same transaction, and readers' shelves,
reviews, hearts and follows move along; an undo brings them back with what the reader did since. An undo that a later change rests on is refused,
and names that change.

- The same mistake many times: find them all, correct them in one change set, and teach the importer, with a test.
- From Python go through `desk.py`. A write to core outside a change set is refused by the database.

### Decisions

People's decisions always win over rules. Staff answers in the app stand in `catalog.decision` and `catalog.override`, and `desk intake` carries
them into core; `curate apply` takes only answers to queue items and notes. Undo in the panel (or `curate revoke`), then `desk intake`.
A field's allowed values are in `desk.py` (`FIELDS`, `ALLOWED`). An About is `{"text": Bangla, "en": English, "source": …}`.
A cover taken down for its rights holder is decided by people only, never by the curator.

## Who may correct what

| Who | How | Checked |
|---|---|---|
| Readers | "Suggest an edit" on a page | a person decides |
| Authors, publishers | claim their page; then edit safe fields of their own books (subtitle, year, series, description, contents) | shows at once, checked after; never ratings or reviews |
| Librarians, admins | `/staff/review`; role in `identity.user_role`, or `CATALOG_STAFF_USER_IDS` for local work | logged, can be undone |
| AI curator | the `catalog-curation` skill | journal, and staff see every action |
| Readers' agents | files only; one session applies them | two readers, then a sample |

## Source records

`clean.record` is one tidy record per source record: fields parsed, credits fixed, bundles flagged. Nothing is guessed across sources. `clean run`
makes it again when the source or the cleaning code changed. `clean show <source> <id>` shows what a patch will see.

`clean.patch` is one correction to one record: `set` a field, `drop` one value of a list, or `tag` a credit, with reason and tag. It is revoked by
tag, never deleted. It mends the records that exist: a new record with the same error needs its own.

- **Matches to outside authorities** (`clean.author_match`) take their candidates from `clean.record`, not from the catalog: a book that is held
  back must still be found.
- **Title keys** are kept in `clean.text_key` with the version of the function that made them. The table may be emptied at any time.
- Our own lines for missing books are the source `purok` ([taking in](taking-in.md) "purok").

### Two people under one name

A `tag` {name, tag} says this credit is somebody else than the same spelling elsewhere. The printed name stays. A tagged
credit takes no Wikidata item from a spelling match. `split_person` does this; `curate person-groups` gathers the evidence.

Name the books of the **smaller** group, or of whoever the page's Wikidata item is *not*: the page keeps its address, followers, bio and item. If the item belongs to
the group that moves, unset it here and give it to the new page with `person_wikidata`. One label for each real person; one label a book when nobody can name them.

## New records

`core_import` puts a record on a book only when something names it: a shared ISBN or Open Library work that the title or a name agrees with, or the
same title by the same person. Two possible books, or evidence that disagrees, become a question and the record waits. The rest are new books.
A book only one shop knows waits without a page ([taking in](taking-in.md) "Backed"). Check after placing: the preview for "new" writers, then 30 random placements.

## Changing a rule

After a change to a matching, type or visibility rule:

1. Count before and after, on a copy of the database (`core_import trial`, `core_trial`).
2. Read 30 to 40 random new joins. One wrong: tighten the rule and draw again, until none is. For visibility, 30 that became hidden and 30 unlisted.
3. Look at the known cases: পথের পাঁচালী, দ্য আলকেমিস্ট, The Vegetarian, The Old Man and the Sea (Hemingway is no translator), ময়ূরাক্ষী, a ১ম/২য় খণ্ড pair, Microeconomics and Macroeconomics.
4. Pairs people kept apart must still be apart.

## Pages

`pages.remake(works, people, publishers)` works out those pages and every page that shows something of them, and writes only what differs.

- Many small remakes give the same as one full remake; `core_trial` checks it.
- Facts that need the whole catalog (words of real titles, institutions, registrant blocks) stand in `core.fact` and move only with `pages facts`.
- A formula that takes "the most common" value has a fixed order for ties. `tie title`, `first record` and `kept name_bn` in `core.fixed_value` only settle ties.
- Levels (verified, checked, read once) are worked out from `desk.reading`, not stored on values.
- A link never leads to a merged thing; the database checks it at commit.

## Working safely

- Dump the database before a round. One heavy job at a time: memory is tight. One session writes at a time, a second one is refused and told who the first is; the others read and write files of their own.
- Two readers are two only when neither can see the other's answers: separate folders and scratch files.
- Dry run, read it, apply. Every load has a tag, every correction a change set number; write the way back in the journal.
- A random 40 of any load are read by somebody who did not make it. The sample shows title, people, year and publisher, of both sides of a join. Two or more wrong: find the cause, mend the whole file, draw 40 others.
- Say what was not done, what failed and what is unsure. A number in a report was counted.
- `.data/` holds downloads that cannot be fetched again (publisher pages, cover originals, the watermark originals). Never delete a folder there
  unless [covers](covers.md) or [sources](sources.md) says it can be made again. Never commit source data.
