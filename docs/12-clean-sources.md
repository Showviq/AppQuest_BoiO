# Clean sources and patches

Status: steps 1–2 (all three sources) built 2026-12-12; steps 3–4 planned.

## Why

Today `build` reads raw source records (`raw.record`) and does everything in one pass: it reads
each source's fields, fixes them, matches records into editions, works and people, and writes the
catalog. Every fix becomes either a rule inside `build.py` or a decision keyed to catalog ids.

Many fixes are really corrections to **one source record**:
- a wrong credit on one Rokomari record (জিলানী on ইহলোক … ১ম খন্ড);
- a bad cover on one Open Library record (Swarabitan Vol.29);
- a volume number hidden in one Open Library field (`by_statement` "Vol.29").

As build rules they are hard to read, hard to test alone, and every one of them runs inside the
1.7 GB build. As decisions keyed to catalog ids they depend on how the build grouped things.

## Design

Three layers, each a plain table you can query:

```
raw.record          what the source said, untouched (fetch / import)
   │  clean <source>      small per-source scripts: parse, normalise, set-level fixes
   ▼
clean.record        one tidy record per source record (title, volume, people with roles,
   │                publisher, cover …): the fields `build` needs, nothing guessed across sources
   │  + clean.patch       one row per correction to one source record: field, new value,
   ▼                      reason, run tag (curator, scripts, admin panel)
build               only matching and merging across sources, then writing the catalog
```

- **clean.record** (`source`, `source_id`, `data`; `clean.source_state` keeps the cleaner's code hash
  and the raw state): the output of the source's cleaner. Rebuilt from raw whenever raw or the
  cleaning code changes (`clean run`); `build` refreshes a stale source itself. Never edited by hand.
- **clean.patch**: `set` a field to a value, or `drop` a value from a list field (one credit),
  for one source record, with `reason`, `tag`, `decided_by`. Applied when `build` reads the clean
  record. Revoked by tag (`clean patch revoke --tag …`), never deleted. A patch whose record no
  longer exists, or whose field no longer holds the dropped value, is counted and skipped.
- **Decisions stay for what is across sources**: same person, merge works, not the same work.
  A fix to one record moves to a patch.

What each kind of fix becomes:

| Fix | Today | With clean sources |
|---|---|---|
| A wrong credit on one record | `drop_credit` decision on the work | `drop` patch on that record's `authors` |
| A wrong cover | `cover_block` decision on the URL | `set cover = null` patch on that record |
| A volume number in another field | build rule `_ol_volumes` | Open Library cleaner (set-level step) |
| A placeholder title ("প্রযোজ্য নয়") | override on the work + build rule proposal | NANL cleaner rule, or a patch |
| Same person spelt two ways | `same_person` decision | unchanged (across sources) |

**Matches to outside authorities** live here too (D-046): `clean.author_match` holds author spelling ↔
Wikidata person with its evidence. Lookups pick candidates from `clean.record`, never from the published
catalog, which is filtered (D-045).

**Stored keys** (2026-12-22): `clean.text_key` keeps the result of `catalog.title_key()` for every title a build has seen
(sql/021, `text.Normalizer`). The function is pure and slow, so a build only computes the titles that are new: 155 s
became 3 s. Each row names the version of the functions that made it, so a changed rule is never read back; the table
can be emptied at any time.

## Our own raw source: purok

`raw.record` source `purok` holds records we add ourselves for entries no other source has, cleaned and built like the rest at the lowest priority (`catalog/RULES.md`, "purok"). It is a stand-in: once publishers' data and covers fill one raw database of our own, its records move there or retire.

## Steps

1. **Open Library** (done 2026-12-12): `clean ol` turns `ol_edition` (with `ol_work` and
   `ol_author`) into `clean.record`, including the volume-set rule; `build` reads Open Library
   from there with patches applied. Checked: the candidates `build` gets are identical to before (every field of all
   319,454 candidates, all sources; excluded, bundle and fix counts equal). Only their order differs
   (Open Library last, by id), as before it was whatever order Postgres returned.
2. **Rokomari** and **NANL** (done 2026-12-12): the same for `_from_rokomari` / `_from_nanl`, and
   the per-record cleaning moved into the cleaner for all three sources (`build.clean_record`: credit
   fixes, a distributor in the publisher field, the bundle flag). `build` now only drops bundles and
   non-books, then matches. Checked again identical (319,454 candidates, bundles, fix counts).
   Extract reads 35 s instead of 93 s; `clean.record` is 375 MB. A patch applies to the cleaned
   record (after the credit fixes): `clean show` shows what a patch will see.
3. **Panel and curator write patches** (done 2026-12-12): approving "wrong author" or "wrong
   cover" (panel or curate), and curate `drop_credit` / `cover_block` lines, write patches: a `drop`
   of that name on every record of the work that credits the person, or `set cover = null` on every
   record carrying the URL. The records come from `catalog.credit_source` (written by `build`: each
   record's spelling of each credited person, so the panel needs no Python name keys) and
   `catalog.identifier`. Only when no record is found is the old decision written. Patches are
   tagged with the item's ref (`suggestion:<id>`, `curation:<action id>`), so Undo and
   `curate revoke` revoke them. Curate also takes `patch` lines (one correction to one record).
   Series author inference skips people dropped by a patch, as it does for `drop_credit`.
   A patch fixes the records that exist: a new record repeating the error needs its own fix, where a
   decision covered it; that is the price of fixes that show in `clean show`.
   **Two people under one name** (2026-12-15, D-056): patch op `tag` (value `{name, tag}`) marks
   one record's credit of a name as a different person from that spelling elsewhere. The data stays as it
   is; `build.pkey` keys the credit `n:<name>#<tag>` and forbids a link to the untagged node (and to other
   tags of it), and a tagged credit never takes a Wikidata item from a spelling match. Written by curate
   `split_person` on every record of the chosen works crediting the person; evidence from
   `curate person-groups`.
4. **Move existing per-record decisions** (`drop_credit`, `cover_block`) to patches where the
   record is known, and retire build rules that became cleaner rules.

Each step leaves `build` working; nothing changes for readers.
