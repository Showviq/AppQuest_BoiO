"""Clean sources and patches (docs/12-clean-sources.md, sql/013_clean.sql, README "Clean sources").

    python -m boio_catalog clean ol                    raw Open Library editions → clean.record (always full; ~1 min)
    python -m boio_catalog clean status                per source: records, cleaner, when, stale or not
    python -m boio_catalog clean show ol_edition /books/OL20026896M     the clean record, its patches, the result
    python -m boio_catalog clean patch add --source ol_edition --id /books/OL… --op set --field cover --value null
                                           --reason "…" --tag curation:134 [--by ai-curator]
    python -m boio_catalog clean patch list [--tag T] [--source S]
    python -m boio_catalog clean patch revoke --tag T

`build` reads Open Library from clean.record (re-cleaning first when the cleaner code or the raw
records changed) and applies live patches as it reads. A patch corrects one source record: `set` a
field (null clears it), or `drop` one value from a list field (one credit). A patch that no longer
applies (record gone, field not a list, value not there) is counted and skipped, never guessed.
"""
from __future__ import annotations

import argparse
import dataclasses
import hashlib
import inspect
import json
import sys
from collections import Counter

from .db import connect

OL = "ol_edition"


def _cand_fields() -> set[str]:
    from .build import Cand
    return {f.name for f in dataclasses.fields(Cand)}


def _cleaner_hash(*fns) -> str:
    """Hash of the cleaning code: a change to it re-cleans the source at the next build."""
    return hashlib.sha1("".join(inspect.getsource(f) for f in fns).encode()).hexdigest()[:12]


def _ol_cleaner() -> str:
    from . import build
    return _cleaner_hash(build.Cand, build._from_ol, build._ol_vol, build._ol_volumes, build.ol_description)


def _raw_state(conn, sources: tuple[str, ...]) -> str:
    rows = conn.execute("""SELECT source, count(*), max(fetched_at)::text FROM raw.record
                           WHERE source = ANY(%s) GROUP BY source ORDER BY source""", (list(sources),)).fetchall()
    return ";".join(f"{s}:{n}:{t}" for s, n, t in rows)


OL_RAW = ("ol_edition", "ol_work", "ol_author")


# ───────────────────────── Open Library ─────────────────────────


def ol_lookups(conn) -> tuple[dict, dict]:
    """Open Library works and authors as build reads them (title, subjects, authors, first year, description;
    name, other names, years, Wikidata id)."""
    from .build import _year, clean as clean_text, ol_description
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


def ol_cands(conn, works: dict, authors: dict) -> tuple[list, Counter]:
    """Raw Open Library editions → cleaned candidates: per record (`_from_ol`), then the set-level
    step (`_ol_volumes`: a numbered set filed as one work becomes its volumes)."""
    from .build import _from_ol, _ol_volumes
    out, stats = [], Counter()
    with conn.cursor(name="clean_ol") as cur:
        cur.itersize = 5000
        cur.execute("SELECT source_id, data, fetched_at FROM raw.record WHERE source = 'ol_edition'")
        for sid, d, fetched in cur:
            out.append(_from_ol(sid, d, fetched, works, authors))
    _ol_volumes(out, stats)
    return out, stats


def clean_ol(conn, verbose: bool = True, lookups: tuple[dict, dict] | None = None) -> dict:
    """Rebuild clean.record for Open Library (full: works and authors feed every edition)."""
    works, authors = lookups or ol_lookups(conn)
    cands, stats = ol_cands(conn, works, authors)
    with conn.transaction():
        conn.execute("DELETE FROM clean.record WHERE source = %s", (OL,))
        with conn.cursor().copy("COPY clean.record (source, source_id, data) FROM STDIN") as cp:
            for c in cands:
                cp.write_row((OL, c.source_id, json.dumps(dataclasses.asdict(c), ensure_ascii=False)))
        conn.execute(
            """INSERT INTO clean.source_state (source, cleaner, raw_state, records, stats, cleaned_at)
               VALUES (%s, %s, %s, %s, %s, now())
               ON CONFLICT (source) DO UPDATE SET cleaner = EXCLUDED.cleaner, raw_state = EXCLUDED.raw_state,
                 records = EXCLUDED.records, stats = EXCLUDED.stats, cleaned_at = now()""",
            (OL, _ol_cleaner(), _raw_state(conn, OL_RAW), len(cands), json.dumps(dict(stats))))
    conn.commit()
    out = {"source": OL, "records": len(cands), **dict(stats)}
    if verbose:
        print(out, flush=True)
    return out


def stale(conn, source: str = OL) -> str | None:
    """Why a source's clean records must be rebuilt (None: up to date)."""
    r = conn.execute("SELECT cleaner, raw_state FROM clean.source_state WHERE source = %s", (source,)).fetchone()
    if not r:
        return "never cleaned"
    if r[0] != _ol_cleaner():
        return "cleaner code changed"
    if r[1] != _raw_state(conn, OL_RAW):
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


def apply_patches(data: dict, patches: list[tuple], stats: Counter) -> dict:
    """One clean record's data with its patches applied, in order."""
    for _pid, op, field, value in patches:
        if field not in data:
            stats["patch skipped: unknown field"] += 1
        elif op == "set":
            data[field] = value
            stats["patch applied"] += 1
        elif op == "drop":
            cur = data[field]
            if isinstance(cur, list) and value in cur:
                data[field] = [x for x in cur if x != value]
                stats["patch applied"] += 1
            else:
                stats["patch skipped: value not in field"] += 1
    return data


def read_ol(conn, stats: Counter) -> list:
    """Open Library candidates for build: clean.record with live patches applied."""
    from .build import Cand
    patches = live_patches(conn, OL)
    seen = set()
    out = []
    with conn.cursor(name="read_clean_ol") as cur:
        cur.itersize = 5000
        cur.execute("SELECT source_id, data FROM clean.record WHERE source = %s ORDER BY source_id", (OL,))
        for sid, d in cur:
            if sid in patches:
                d = apply_patches(d, patches[sid], stats)
                seen.add(sid)
            out.append(Cand(**d))
    stats["patch skipped: record gone"] += sum(len(v) for k, v in patches.items() if k not in seen)
    if not stats["patch skipped: record gone"]:
        del stats["patch skipped: record gone"]
    return out


def add_patch(conn, source: str, source_id: str, op: str, field: str, value, reason: str, tag: str,
              by: str = "librarian") -> int:
    if op not in ("set", "drop"):
        raise ValueError("op is set or drop")
    if field not in _cand_fields():
        raise ValueError(f"unknown field {field!r}")
    if not conn.execute("SELECT 1 FROM clean.record WHERE source = %s AND source_id = %s", (source, source_id)).fetchone():
        raise ValueError(f"no clean record {source} {source_id} (run `clean` first)")
    if not reason.strip():
        raise ValueError("a patch needs a reason")
    pid = conn.execute(
        """INSERT INTO clean.patch (source, source_id, op, field, value, reason, tag, decided_by)
           VALUES (%s, %s, %s, %s, %s, %s, %s, %s) RETURNING id""",
        (source, source_id, op, field, json.dumps(value, ensure_ascii=False), reason, tag, by)).fetchone()[0]
    conn.commit()
    return pid


def revoke_patches(conn, tag: str, by: str = "librarian") -> int:
    n = conn.execute("UPDATE clean.patch SET revoked_at = now(), revoked_by = %s WHERE tag = %s AND revoked_at IS NULL",
                     (by, tag)).rowcount
    conn.commit()
    return n


# ───────────────────────── CLI ─────────────────────────


def main(argv=None) -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(prog="boio_catalog clean")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("ol")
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
    if a.cmd == "ol":
        clean_ol(conn)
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
        print({"revoked": revoke_patches(conn, a.tag, a.by)})
