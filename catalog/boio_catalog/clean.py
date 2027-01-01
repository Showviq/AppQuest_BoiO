"""Clean sources and patches (docs/catalog/overview.md "Source records", sql/013_clean.sql).

    python -m boio_catalog clean run [nanl rokomari ol] [--force]   raw → clean.record (stale sources), what reads otherwise than before is shown anew
    python -m boio_catalog clean status                per source: records, cleaner, when, stale or not
    python -m boio_catalog clean show ol_edition /books/OL20026896M     the clean record, its patches, the result
    python -m boio_catalog clean patch add --source ol_edition --id /books/OL… --op set --field cover --value null
                                           --reason "…" --tag curation:134 [--by ai-curator]
    python -m boio_catalog clean patch list [--tag T] [--source S]
    python -m boio_catalog clean patch revoke --tag T

The pages (pages.py) read every source from clean.record and apply live patches as they read. A patch corrects one source record: `set` a
field (null clears it), or `drop` one value from a list field (one credit). A patch that no longer
applies (record gone, field not a list, value not there) is counted and skipped, never guessed.
"""
from __future__ import annotations

import argparse
import ast
import dataclasses
import functools
import hashlib
import inspect
import json
import re
import sys
from collections import Counter

from .db import connect, get_state, has_core, set_state, writing

OL = "ol_edition"
# source → the raw sources its cleaner reads (a change to any of them re-cleans it)
SOURCES = {"nanl": ("nanl",), "rokomari": ("rokomari",), OL: ("ol_edition", "ol_work", "ol_author"), "purok": ("purok",)}
ALIASES = {"ol": OL, "openlibrary": OL}


def _cand_fields() -> set[str]:
    from .records import Cand
    return {f.name for f in dataclasses.fields(Cand)}


def says(src: str) -> str:
    """What a piece of code does, without its comments and docstrings: a reworded comment cleans nothing again."""
    tree = ast.parse(src)
    for n in ast.walk(tree):
        body = getattr(n, "body", None)
        if isinstance(n, (ast.Module, ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)) and body and isinstance(body[0], ast.Expr) \
                and isinstance(body[0].value, ast.Constant) and isinstance(body[0].value.value, str):
            n.body = body[1:]
    return ast.dump(tree)


@functools.cache
def cleaner_hash(source: str | None = None) -> str:
    """Hash of the cleaning code: records.py (parsers, credit fixes, volume sets) and the modules it uses.
    A change re-cleans every source at the next `clean run`."""
    from . import alalc, publishers, purok, records, text
    from .sources import rokomari
    h = hashlib.sha1()
    for m in (records, text, publishers, alalc, rokomari, *([purok] if source == "purok" else [])):
        h.update(says(inspect.getsource(m)).encode())
    return h.hexdigest()[:12]


def _raw_state(conn, sources: tuple[str, ...]) -> str:
    rows = conn.execute("""SELECT source, count(*), max(fetched_at)::text FROM raw.record
                           WHERE source = ANY(%s) GROUP BY source ORDER BY source""", (list(sources),)).fetchall()
    return ";".join(f"{s}:{n}:{t}" for s, n, t in rows)


def ol_lookups(conn) -> tuple[dict, dict]:
    """Open Library works and authors as the cleaner reads them (title, subjects, authors, first year, description;
    name, other names, years, Wikidata id)."""
    from .records import _year, ol_description
    from .text import clean as clean_text
    works, authors = {}, {}
    for key, d in conn.execute("SELECT source_id, data FROM raw.record WHERE source = 'ol_work'"):
        works[key] = {
            "title": d.get("title"),
            "subjects": [s for s in d.get("subjects") or [] if isinstance(s, str)],
            "authors": [a["author"]["key"] for a in d.get("authors") or []
                        if isinstance(a, dict) and isinstance(a.get("author"), dict) and a["author"].get("key")],
            "first_year": _year(d.get("first_publish_date")),
            "description": ol_description(d),
        }
    for key, d in conn.execute("SELECT source_id, data FROM raw.record WHERE source = 'ol_author'"):
        authors[key] = {
            "name": clean_text(d.get("name")),
            "alt": [clean_text(x) for x in d.get("alternate_names") or [] if isinstance(x, str)],
            "born": _year(d.get("birth_date")),
            "died": _year(d.get("death_date")),
            "wikidata": (d.get("remote_ids") or {}).get("wikidata"),
        }
    return works, authors


def cleaned(conn, source: str, lookups: tuple[dict, dict] | None = None) -> tuple[list, Counter]:
    """Raw records of one source → cleaned candidates (in memory): the source's parser, for Open Library
    the volume-set step, then records.clean_record (credits, distributor, bundle flag). No title: dropped."""
    from . import purok, records
    stats: Counter = Counter()
    parsed = []
    works, authors = lookups or (ol_lookups(conn) if source == OL else ({}, {}))
    with conn.cursor(name=f"clean_{source}") as cur:
        cur.itersize = 5000
        cur.execute("SELECT source_id, data, fetched_at FROM raw.record WHERE source = %s", (source,))
        for sid, d, fetched in cur:
            if source == OL:
                parsed.append(records._from_ol(sid, d, fetched, works, authors))
            elif source == "rokomari":
                parsed.append(records._from_rokomari(sid, d, fetched))
            elif source == "purok":
                if c := purok.cand(sid, d):
                    parsed.append(c)
            else:
                parsed.append(records._from_nanl(sid, d, fetched))
    if source == OL:
        records._ol_volumes(parsed, stats)
    out = [c for c in parsed if records.clean_record(c, stats)]
    return out, stats


UNSHOWN = "clean: not shown yet"      # raw.crawl_state: records whose books still have to be made again


def clean_source(conn, source: str, verbose: bool = True, lookups: tuple[dict, dict] | None = None) -> dict:
    """clean.record of one source: every raw record is read, only what came out differently is written. Records that were there
    and now read otherwise (the cleaner or the source changed) are counted by field, and named in the mark that `reshow` works off."""
    source = ALIASES.get(source, source)
    cands, stats = cleaned(conn, source, lookups)
    with conn.transaction():
        conn.execute("DROP TABLE IF EXISTS clean_new")
        conn.execute("CREATE TEMP TABLE clean_new (source_id text PRIMARY KEY, data jsonb NOT NULL)")
        with conn.cursor().copy("COPY clean_new FROM STDIN") as cp:
            for c in cands:
                cp.write_row((c.source_id, json.dumps(dataclasses.asdict(c), ensure_ascii=False)))
        conn.execute("ANALYZE clean_new")
        gone = {i for (i,) in conn.execute("DELETE FROM clean.record r WHERE source = %s AND NOT EXISTS (SELECT 1 FROM clean_new n WHERE n.source_id = r.source_id) RETURNING source_id", (source,))}
        fields, other = Counter(), set()
        for i, ks in conn.execute("""SELECT r.source_id, array(SELECT k FROM jsonb_object_keys(r.data || n.data) k WHERE r.data->k IS DISTINCT FROM n.data->k)
                FROM clean.record r JOIN clean_new n USING (source_id) WHERE r.source = %s AND r.data <> n.data""", (source,)):
            other.add(i)
            fields.update(ks)
        conn.execute("UPDATE clean.record r SET data = n.data FROM clean_new n WHERE r.source = %s AND r.source_id = n.source_id AND r.data <> n.data", (source,))
        new = conn.execute("""INSERT INTO clean.record (source, source_id, data) SELECT %s, source_id, data FROM clean_new n
                              WHERE NOT EXISTS (SELECT 1 FROM clean.record r WHERE r.source = %s AND r.source_id = n.source_id)""", (source, source)).rowcount
        conn.execute("DROP TABLE clean_new")
        if other | gone and has_core(conn):
            conn.execute("""INSERT INTO raw.crawl_state AS s (source, state) VALUES (%s, %s) ON CONFLICT (source) DO UPDATE SET updated_at = now(),
                state = jsonb_build_object('records', coalesce(s.state->'records', '[]') || (EXCLUDED.state->'records'))""", (UNSHOWN, json.dumps({"records": [[source, i] for i in sorted(other | gone)]})))
        conn.execute(
            """INSERT INTO clean.source_state (source, cleaner, raw_state, records, stats, cleaned_at)
               VALUES (%s, %s, %s, %s, %s, now())
               ON CONFLICT (source) DO UPDATE SET cleaner = EXCLUDED.cleaner, raw_state = EXCLUDED.raw_state,
                 records = EXCLUDED.records, stats = EXCLUDED.stats, cleaned_at = now()""",
            (source, cleaner_hash(source), _raw_state(conn, SOURCES[source]), len(cands), json.dumps(dict(stats))))
    conn.commit()
    out = {"source": source, "records": len(cands), "new": new, "gone": len(gone), "read otherwise": len(other), "in": dict(fields.most_common()), **dict(stats)}
    if verbose:
        print(json.dumps(out, ensure_ascii=False), flush=True)
    return out


def reshow(conn) -> None:
    """Records placed long ago that read otherwise now: their books are shown anew here, not by chance at some later correction.
    They are named since the moment they were written, so a run that stopped before this leaves them to the next."""
    records = {tuple(r) for r in get_state(conn, UNSHOWN).get("records", ())}
    if not records:
        return
    from .desk import finish
    from .pages import remake
    src, sid = zip(*records)
    works = {w for (w,) in conn.execute("""SELECT DISTINCT e.work_id::text FROM core.record_link l JOIN core.edition e ON e.id = l.edition_id
        WHERE (l.source, l.source_id) IN (SELECT * FROM unnest(%s::text[], %s::text[]))""", (list(src), list(sid)))}
    finish(conn, [])
    print(f"{len(records)} records read otherwise than before, on {len(works)} books; pages:", dict(remake(conn, works)) if works else {})
    set_state(conn, UNSHOWN, {})        # commits


def stale(conn, source: str) -> str | None:
    """Why a source's clean records must be rebuilt (None: up to date)."""
    r = conn.execute("SELECT cleaner, raw_state FROM clean.source_state WHERE source = %s", (source,)).fetchone()
    if not r:
        return "never cleaned"
    if r[0] != cleaner_hash(source):
        return "cleaner code changed"
    if r[1] != _raw_state(conn, SOURCES[source]):
        return "raw records changed"
    return None


# ───────────────────────── patches ─────────────────────────


def live_patches(conn, source: str) -> dict[str, list[tuple]]:
    out: dict[str, list[tuple]] = {}
    for sid, pid, op, field, value in conn.execute(
            """SELECT source_id, id, op, field, value FROM clean.patch
               WHERE source = %s AND revoked_at IS NULL ORDER BY id""", (source,)):
        out.setdefault(sid, []).append((pid, op, field, value))
    return out


TAG_FIELDS = ("authors", "translators", "editors")
LIST_FIELDS = (*TAG_FIELDS, "isbns", "subjects", "aliases", "ol_authors", "claimed_isbns")


def apply_patches(data: dict, patches: list[tuple], stats: Counter, tags: dict | None = None,
                  key: tuple | None = None) -> dict:
    """One clean record's data with its patches applied, in order. A `tag` patch leaves the data as it
    is and records (source, source_id, name) → tag in `tags` when the name is
    still credited in that field."""
    for _pid, op, field, value in patches:
        if field not in data:
            stats["patch skipped: unknown field"] += 1
        elif op == "tag":
            name = (value or {}).get("name")
            if isinstance(data[field], list) and name in data[field]:
                if tags is not None and key is not None:
                    tags[(*key, name)] = value["tag"]
                stats["patch applied: person tag"] += 1
            else:
                stats["patch skipped: value not in field"] += 1
        elif op == "set":
            data[field] = [] if value is None and isinstance(data[field], list) else value   # null = nobody
            stats["patch applied"] += 1
        elif op == "drop":
            cur = data[field]
            if isinstance(cur, list) and value in cur:
                data[field] = [x for x in cur if x != value]
                stats["patch applied"] += 1
            else:
                stats["patch skipped: value not in field"] += 1
    return data


def read(conn, source: str, stats: Counter, tags: dict | None = None) -> list:
    """One source's candidates for build: clean.record with live patches applied (person tags go to
    `tags`, keyed (source, source_id, name))."""
    from .records import Cand
    patches = live_patches(conn, source)
    seen = set()
    out = []
    with conn.cursor(name=f"read_clean_{source}") as cur:
        cur.itersize = 5000
        cur.execute("SELECT source_id, data FROM clean.record WHERE source = %s ORDER BY source_id", (source,))
        for sid, d in cur:
            if sid in patches:
                d = apply_patches(d, patches[sid], stats, tags, (source, sid))
                seen.add(sid)
            out.append(Cand(**d))
    gone = sum(len(v) for k, v in patches.items() if k not in seen)
    if gone:
        stats["patch skipped: record gone"] += gone
    return out


def add_patch(conn, source: str, source_id: str, op: str, field: str, value, reason: str, tag: str,
              by: str = "librarian", commit: bool = True) -> int:
    if op not in ("set", "drop", "tag"):
        raise ValueError("op is set, drop or tag")
    if field not in _cand_fields():
        raise ValueError(f"unknown field {field!r}")
    if op == "tag" and (field not in TAG_FIELDS or not isinstance(value, dict) or not value.get("name")
                        or not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,23}", str(value.get("tag") or ""))):
        raise ValueError("a tag patch is on authors / translators / editors, value {name, tag}, tag a short "
                         "lowercase label (a-z, 0-9, -)")
    if op == "set" and field in LIST_FIELDS:
        value = [] if value is None else value
        if not isinstance(value, list) or not all(isinstance(x, str) and x.strip() for x in value):
            raise ValueError(f"{field} is a list of texts")
    if not conn.execute("SELECT 1 FROM clean.record WHERE source = %s AND source_id = %s", (source, source_id)).fetchone():
        raise ValueError(f"no clean record {source} {source_id} (run `clean` first)")
    if not reason.strip():
        raise ValueError("a patch needs a reason")
    pid = conn.execute(
        """INSERT INTO clean.patch (source, source_id, op, field, value, reason, tag, decided_by)
           VALUES (%s, %s, %s, %s, %s, %s, %s, %s) RETURNING id""",
        (source, source_id, op, field, json.dumps(value, ensure_ascii=False), reason, tag, by)).fetchone()[0]
    if commit:
        conn.commit()
    return pid


def revoke_patches(conn, tag: str, by: str = "librarian", commit: bool = True) -> int:
    n = conn.execute("UPDATE clean.patch SET revoked_at = now(), revoked_by = %s WHERE tag = %s AND revoked_at IS NULL",
                     (by, tag)).rowcount
    if commit:
        conn.commit()
    return n


# ───────────────────────── fixes on a work → patches on its records ─────────────────────────
# The admin panel (src/server/catalog/review.ts) runs the same two queries: keep them in step.

CREDIT_FIELD = {"author": "authors", "translator": "translators", "editor": "editors"}


def credit_targets(conn, work_id: str, person_id: str, role: str) -> list[tuple]:
    """(source, source_id, name) of every record of the work's editions that credits the person in
    this role, as the last build saw them (catalog.credit_source)."""
    return conn.execute(
        """SELECT DISTINCT cs.source, cs.source_id, cs.name FROM catalog.credit_source cs
           JOIN catalog.edition e ON e.id = cs.edition_id
           JOIN clean.record r ON r.source = cs.source AND r.source_id = cs.source_id
           WHERE e.work_id = %s AND cs.person_id = %s AND cs.role = %s ORDER BY 1, 2, 3""",
        (work_id, person_id, role)).fetchall()


def cover_targets(conn, work_id: str, url: str) -> list[tuple]:
    """(source, source_id) of every record of the work's editions whose cover is this URL."""
    return conn.execute(
        """SELECT DISTINCT r.source, r.source_id FROM catalog.edition e
           JOIN catalog.identifier i ON i.entity_type = 'edition' AND i.entity_id = e.id
                AND i.scheme IN ('nanl', 'rokomari_id', 'ol_edition')
           JOIN clean.record r ON r.source = CASE i.scheme WHEN 'rokomari_id' THEN 'rokomari' ELSE i.scheme END
                AND r.source_id = i.value
           WHERE e.work_id = %s AND r.data->>'cover' = %s ORDER BY 1, 2""", (work_id, url)).fetchall()


def _live(conn, source, source_id, op, field, value) -> bool:
    return bool(conn.execute(
        """SELECT 1 FROM clean.patch WHERE source = %s AND source_id = %s AND op = %s AND field = %s
           AND value = %s::jsonb AND revoked_at IS NULL""",
        (source, source_id, op, field, json.dumps(value, ensure_ascii=False))).fetchone())


def patch_credit(conn, work_id: str, person_id: str, role: str, reason: str, tag: str, by: str) -> tuple[list[int], int]:
    """A wrong credit on a work → one `drop` patch per record naming that person (no commit).
    Returns (new patch ids, records found); none found → the caller falls back to a drop_credit
    decision. A patch already live is not written twice."""
    field = CREDIT_FIELD.get(role)
    targets = credit_targets(conn, work_id, person_id, role) if field else []
    return [add_patch(conn, src, sid, "drop", field, name, reason, tag, by, commit=False)
            for src, sid, name in targets if not _live(conn, src, sid, "drop", field, name)], len(targets)


def patch_cover(conn, work_id: str, url: str, reason: str, tag: str, by: str) -> tuple[list[int], int]:
    """A wrong cover on a work → `set cover = null` on each record carrying that URL (no commit).
    Returns (new patch ids, records found); none found → the caller falls back to a cover_block decision."""
    targets = cover_targets(conn, work_id, url)
    return [add_patch(conn, src, sid, "set", "cover", None, reason, tag, by, commit=False)
            for src, sid in targets if not _live(conn, src, sid, "set", "cover", None)], len(targets)


# ───────────────────────── CLI ─────────────────────────


def main(argv=None) -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(prog="boio_catalog clean")
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("run", help="re-clean sources (default: the stale ones)")
    s.add_argument("sources", nargs="*", help="nanl, rokomari, ol (default: all stale)")
    s.add_argument("--force", action="store_true")
    sub.add_parser("status")
    s = sub.add_parser("show")
    s.add_argument("source")
    s.add_argument("source_id")
    p = sub.add_parser("patch")
    ps = p.add_subparsers(dest="pcmd", required=True)
    s = ps.add_parser("add")
    for k in ("source", "id", "field", "reason", "tag"):
        s.add_argument(f"--{k}", required=True)
    s.add_argument("--op", choices=("set", "drop"), default="set")
    s.add_argument("--value", required=True, help="JSON (a string needs quotes: '\"x\"'; null clears)")
    s.add_argument("--by", default="librarian")
    s = ps.add_parser("list")
    s.add_argument("--tag")
    s.add_argument("--source")
    s = ps.add_parser("revoke")
    s.add_argument("--tag", required=True)
    s.add_argument("--by", default="librarian")
    a = ap.parse_args(argv)
    conn = connect()
    if a.cmd == "run":
        writing(conn, "clean run")
        lookups = None
        for src in [ALIASES.get(x, x) for x in a.sources] or list(SOURCES):
            if src not in SOURCES:
                raise SystemExit(f"unknown source {src}")
            if a.force or a.sources or stale(conn, src):
                if src == OL and lookups is None:
                    lookups = ol_lookups(conn)
                clean_source(conn, src, lookups=lookups)
        if has_core(conn):
            reshow(conn)
    elif a.cmd == "status":
        for src, cleaner, recs, at, st in conn.execute(
                "SELECT source, cleaner, records, cleaned_at::text, stats FROM clean.source_state ORDER BY source"):
            print(json.dumps({"source": src, "records": recs, "cleaner": cleaner, "cleaned_at": at,
                              "stale": stale(conn, src), "stats": st}, ensure_ascii=False))
        print(json.dumps({"live_patches": dict(conn.execute(
            "SELECT source, count(*) FROM clean.patch WHERE revoked_at IS NULL GROUP BY 1").fetchall())}))
    elif a.cmd == "show":
        r = conn.execute("SELECT data FROM clean.record WHERE source = %s AND source_id = %s", (a.source, a.source_id)).fetchone()
        ps_ = live_patches(conn, a.source).get(a.source_id, [])
        st = Counter()
        print(json.dumps({"clean": r and r[0], "patches": [list(x) for x in ps_],
                          "result": r and apply_patches(dict(r[0]), ps_, st), "stats": dict(st)}, ensure_ascii=False, indent=1))
    elif a.cmd == "patch" and a.pcmd == "add":
        writing(conn, "clean patch")
        print({"patch": add_patch(conn, a.source, a.id, a.op, a.field, json.loads(a.value), a.reason, a.tag, a.by)})
    elif a.cmd == "patch" and a.pcmd == "list":
        q = "SELECT id, source, source_id, op, field, value, reason, tag, decided_by, created_at::date::text FROM clean.patch WHERE revoked_at IS NULL"
        args = []
        if a.tag:
            q += " AND tag = %s"
            args.append(a.tag)
        if a.source:
            q += " AND source = %s"
            args.append(a.source)
        for row in conn.execute(q + " ORDER BY id", args):
            print(json.dumps(list(row), ensure_ascii=False))
    elif a.cmd == "patch" and a.pcmd == "revoke":
        writing(conn, "clean patch")
        print({"revoked": revoke_patches(conn, a.tag, a.by)})
