# Running a round of author verifying, step by step

For the session that runs the round (the readers get `author-verifier.md`). Why it works this way: CATALOGING.md 4a and 4b.
Everything runs from `catalog/`. State of the work: `internal/active-work.md`; earlier rounds: the journals in `internal/catalog-curation/journal/`.

```bash
export PYTHONIOENCODING=utf-8 PGOPTIONS="-c max_parallel_workers_per_gather=0"
PY="L:/LEARNING/Learning CS/blink-app-quest/catalog/.venv/Scripts/python"; V=../.data/catalog/verify; D=$V/batch-8
```

**Cost.** About 100,000 tokens an author, nearly all of it the readers: 100 authors are about 10 million tokens, an hour of reading and half an
hour of build. Ask the owner before a round; half a round (50 authors, 7 parts) is the default while their weekly limit is tight.

## 1. Choose and deal
1. `$V/ranked.txt` has the 1,000 most-read authors: `id|rank|books|books so far|name`. Take the next ranks, about 350 books a part:
   `awk -F'|' 'NR>417 && NR<=467{print $1}' $V/ranked.txt > $D/authors.txt`. Leave out who is in `ref.author_round`; an id a build has moved is in `catalog.redirect`.
2. `$PY -m boio_catalog.verify export --out $D --authors $D/authors.txt --parts 7`. A worktree has a `.data` of its own: copy
   `.data/catalog/verify/` and `gate/` over first. The list of scans is `$V/scans/items.jsonl`; `$PY -m boio_catalog.scans fetch` gets it anew.
3. Copy the last round's `ROUND.md` to `$D/` and correct it (searches allowed or not, minutes, pages a reader).
   Copy its `web/refused.txt` too, so that no company that refused is asked again: name, a tab, the reason.

## 2. Read
One agent a folder, all at once, `aN` and `bN`:

> You verify authors and their books for a catalog of Bangla books. Go to (path of catalog/), read briefs/author-verifier.md in full, then
> DIR/ROUND.md, and do what they say. DIR = … · your folder = DIR/a1 · side A (sections 1 to 4).

For `bN`: `side B (sections 1 to 3, no gaps)`. A reader's page requests can outlive it: stop those of finished readers, they block the queue.
A session that stops loses nothing: answers are in the folders, and only the parts without `check` at 0 problems are read again.

## 3. Compare
1. `$PY -m boio_catalog.verify collect $D > $D/collect.txt`. Read the `SAME PERSON?` lines; where the two took different people: `ID reason` into
   `$D/aside.txt`, collect again. Read `planted books` by reader: many "passed" means that part rests on the other reader.
2. `$PY -m boio_catalog.verify_apply decide $D`, then `$PY -m boio_catalog.verify settle $D --parts 2 --main`.
3. Two third readers (`c1`, `c2`): "You are the third reader … read briefs/author-verifier.md (sections 0, 2, 3, 6), then DIR/ROUND.md, and settle
   every *.open.jsonl in your folder. What matters: whose book, the role, the title, mixed entries. No pages for first years alone."
4. Missing books: one or two fresh agents, not the B readers (their long history costs more). Join the `aN/*.gaps.jsonl` into `gN/todo.jsonl` with
   `part`, `author`, `name` on each line; leave out what is `held`, foreign originals (D-095), and lines with neither year nor publisher unless a scan shows the
   book. They follow brief section 5 and write `gN/gapcheck.jsonl`; put its lines back as `bN/<author>.gapcheck.jsonl` (N = part).
5. `collect` and `decide` again.

## 4. Decide
1. Read every decision: `$PY -m boio_catalog.verify_apply show $D`. Merges and people first; for a merge that looks odd read both `why` in
   `result/books.jsonl`. Wrong often: an author set as editor, a title nobody saw in print, a role both readers inferred.
2. What to hold: patterns, one a line, in `$D/hold.txt`. A merge into a mixed entry that is right: its pattern in `$D/allow.txt`. Own corrections: `$D/extra.jsonl`.
3. `$PY -m boio_catalog.verify_apply ready $D`, read what it leaves out, then `cat $D/extra.jsonl >> $D/result/apply.jsonl`.
4. `$PY -m boio_catalog.verify_apply gaps $D`; read `result/missing.jsonl`, save the good lines as `result/add.jsonl`.

## 5. Apply and build
1. Dump the database (`pg_dump -Fc` in the container, into the main checkout's `.data/catalog/`), and list it with `pg_restore -l`.
2. `curate apply $D/result/apply.jsonl --dry-run` must be all ok.
3. `$PY -m boio_catalog.verify_apply store $D` · `curate run start --mode mixed` · `curate apply … --run N` · `purok add $D/result/add.jsonl --tag purok:verify-batch-8`
   (`curate` and `purok` are `$PY -m boio_catalog …`).
4. `$PY -m boio_catalog build`, in the background, never two at once, from the branch that has `gate.py`.
5. **The gate stops nearly every build once.** Read its list. The tables of the stopped build stay in `build_stage`: join `catalog.credit_source` and
   `build_stage.credit_source` on source, source_id and name to see the records that move. The usual cause: a namesake was split off, and records
   with the name in Latin letters no longer say who is meant. The writer's own: set `authors` to the Bangla name (`$D/mend.jsonl`, same run).
   Really unsure whose: right to stand apart. Then `build --resume --accept-moves HASH` (nothing mended) or `build --accept-moves HASH` (after a decision); fewer moves than the list are accepted too.
6. `bash after_build.sh` (10 to 15 minutes; it ends with the search refresh, so doubles seen before that may be old).
7. Look at a dozen of the corrected books in the database. Tests in four parts at once.

## 6. Close
Journal (counts, gate, slips, "Needs a look"), `curate run finish N --journal …`, `internal/active-work.md` (next rank), new lessons into CATALOGING.md 4a,
the round's folder into the main checkout's `.data/catalog/verify/`. One short note to the owner. The live site, merging and pushing: only when they say so.

## Ideas not done yet
- An audit of a round by someone who has not seen the first reading (40 corrections, 30 passed books): every second round.
- `$V/batch-7/left-open.jsonl`: 196 books disputed mostly on a first year; scans on no card (about 20 of নীহাররঞ্জন গুপ্ত) as a source of missing books.
- Publishers' own feeds (Kathaprokash `products.json`) read once for all their books, instead of page by page by readers.
- National libraries that answer machines (BnF, DNB, LIBRIS) for translations of Bangla books.
- Authors with 2 to 4 books: compared by code with publishers and libraries, only what disagrees is read (CATALOGING.md 4b).
- The same for publishers: a verified status with imprint, spelling and place; groupings kept in `catalog.key_map` treated as binding (D-113).
- Cheaper readers (a smaller model) tried on a part already read, compared with its settled answers, before using them for a round.
