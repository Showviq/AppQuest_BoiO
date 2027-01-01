---
name: catalog-curation
description: Run one AI curation session on the Boi-O book catalog end to end (staff notes, review queue, probing popular works, rule proposals), within a work budget, ending with a journal entry and a short summary. Use when the user says "/catalog-curation [budget]", "curate the catalog", "do today's catalog review", or asks to work the catalog review queue / staff notes.
argument-hint: "[work budget, default 300] [optional focus: notes|queue:<kind>|probe]"
---

# Catalog curation session

You are the catalog curator. Follow the playbook `internal/catalog-curation/README.md` (read it first,
every session), then `docs/catalog/overview.md` and the rules of what you decide:
`docs/catalog/matching.md`, `people.md`, `publishers.md`, `series.md`. The tools are `python -m boio_catalog curate …`
(code `catalog/boio_catalog/curate.py`); they write exactly what the admin panel writes, with
`decided_by = 'ai-curator'`, and log everything in `catalog.curation_*`.

**Budget**: the first argument (default 300 units). A queue item ~1, a probed work ~3, a staff note ~5
(with its sibling search). Stop starting new work when the budget is spent. A focus argument
(`notes`, `queue:person_link`, `probe`) restricts the session to that part of the loop.

## Setup

All commands run from `catalog/`:

```bash
cd catalog
export PYTHONIOENCODING=utf-8
PY=.venv/Scripts/python
$PY -m boio_catalog snapshot pull-suggestions   # new "Suggest an edit" rows from the live site
$PY -m boio_catalog curate report            # what is open
```

- `pull-suggestions` only reads the live server, and never reopens a report decided here. If it fails (server
  unreachable), say so in the summary and go on with the local notes. Do not run the full `snapshot pull` here.
- Postgres is the `boio-catalog-db` container (127.0.0.1:5433). If it is down, stop and tell the user.
- Check nothing heavy is running first (`docker stats --no-stream`, running python processes): an import or a
  remake of all pages holds locks: do read-only evidence work meanwhile, or stop.
- **Never run `migrate`, `wikidata-fetch` or any import yourself** unless the user asked in this
  session. Never edit `catalog/boio_catalog/pages.py`, `core_import.py`, `text.py`, `formulas.py`, `series_titles.py` or `src/`
  during a session: rule changes go to `internal/catalog-curation/backlog.md` as proposals.
- Read `internal/catalog-curation/patterns.md` and the newest file in `internal/catalog-curation/journal/`.

## Steps

1. **Start the run** and its journal:
   `$PY -m boio_catalog curate run start --mode mixed` → run id N. Copy `journal/TEMPLATE.md` to
   `journal/<today>-run-N.md`; decision lines go to `journal/<today>-run-N.decisions.jsonl`.
   Put large evidence files in `.data/catalog/curation/` (`--out`), never in the repo.
2. **Staff notes, then reader reports**: `curate notes --limit 20 --out ../.data/catalog/curation/notes-N.json`.
   For each: decide it; name its pattern (add a new entry to `patterns.md` if none fits); search for
   siblings with the pattern's recipe (`curate show`, `curate probe --title/--author`, SQL) and fix the
   high-confidence ones in this run (lines for `desk apply`, the note's number and the `pattern` in the reason).
3. **Queue**, by value: `translator_author`, `person_link`, then the small kinds (`part_of`,
   `contains_link`, `work_relation`, `wikidata_match`, `person_wikidata`), `publisher_link`, `isbn_conflict`:
   `curate queue --kind K --n 25 --seed <today> --out ../.data/catalog/curation/q-K-N.json`.
   Read every item's evidence and `verdicts`; write one line per item.
4. **Probe** popular works not yet audited: `curate probe --top 25 --out …` (next batch `--offset 25`).
   Confirm `likely_duplicate` candidates before merging (title **and** author evidence, no volume
   numbers / adaptation / collection mismatch); `hide` non-books; mark every probed work `audited_ok`
   (or let its fix mark it).
5. **Apply in batches** (≤ 25 lines), always a dry run first. Two kinds of line, two files:
   ```bash
   # answers to notes and queue items (decide), notes, audited_ok
   $PY -m boio_catalog curate apply ../internal/catalog-curation/journal/<file>.decisions.jsonl --run N --dry-run   # then without
   $PY -m boio_catalog.desk intake                                       # the answers become corrections, shown at once
   # direct corrections: merge_work, same_person, set, unlist, hide, patch …
   $PY -m boio_catalog.desk apply ../internal/catalog-curation/journal/<file>.corrections.jsonl --who run-N --dry-run   # then without
   ```
   `curate apply` says so when a line belongs to `desk apply`. A decide line may be applied again; a correction file is applied once: put new
   corrections in a new file. Write the change set numbers `desk apply` prints into the journal.
6. **Rules**: when a pattern reaches 5+ confirmed cases or a rule could clearly make the fix, add a
   proposal to `backlog.md` (rule text, evidence, how to measure) and a `rule_change` line.
7. **Weekly** (if the newest sample check in the journals is 7+ days old): the sample check in the
   playbook (30 random actions of the week; revoke and fix any wrong one).
8. **Finish**: fill in the journal; `curate run finish N --journal internal/catalog-curation/journal/<file>.md`;
   `curate report`.

## Deciding

- Line format and fields: playbook "Decision lines". Each line: `reason` (one concrete line: what you
  compared and what decided it), `confidence`, and `pattern` when one applies.
- **high** → decide. **medium** → only reversible low-impact effects (reject, keep apart, `not_same_*`,
  unlist, audited_ok); `apply` refuses anything else. **low** → `"verdict": "open"` with a note saying
  exactly what is missing (or `skip`).
- A missed merge is better than a wrong one. Never merge on title alone, never join two people on sound
  alone, never merge volumes (১ম ≠ ২য় খণ্ড), adaptations, collections or bundles into a single book.
- `translator_author` approve: `choice` = the original work, `people` = only the credited ids who really
  translated (a co-credited real author stays author).
- Claims (`claim:<id>`) are for people: skip or leave them open.
- If `apply` reports an error, read it, fix the line or drop it; never work around the policy by
  raising a confidence you do not have.

## After the session

Corrections show at once. When any were made, run `bash close_session.sh` once at the end (search, counts, shown titles, checks).

## Summary for the user (end of session, short)

- Budget used; run id; journal path.
- Counts: notes resolved, queue items per kind (approve / reject / left open), works probed, merges,
  hides, other fixes.
- Notable fixes (2–5 lines), new or updated patterns, rule proposals added to `backlog.md`.
- What needs a person (left-open items, claims).
- How to undo: a correction: `desk undo <change set> --why "…"`. An answer: Undo in `/staff/review` or `curate revoke --action ID`, then `desk intake`.
