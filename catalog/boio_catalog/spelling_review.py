"""Unsure spellings from the AI passes → `clean.spelling_unsure`, for the review queue (`spelling-review`;
RULES.md "Spellings left for review").

`load` reads one pass's export (people.json / works.json, in popularity order), its verdicts (`--verdicts`, from
`bn-names / en-names / en-titles load --out`) and both readings, and stores each `unsure` entity with its distinct
candidate spellings. Build makes a review item (kind 'spelling') for the most popular ones still missing the field
(REVIEW_CAP per field); the librarian's pick becomes an override.
"""
from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from pathlib import Path

from .db import connect

REVIEW_CAP = 1500   # review items per field per build: the queue stays workable, the most popular first
FIELDS = {"name_bn": ("person", "bn"), "name_rom": ("person", "en"), "title_rom": ("work", "en")}


def load_unsure(conn) -> dict[tuple[str, str], list]:
    """(entity_type, field) → [(entity_id, label, candidates, rank)] by rank, the first REVIEW_CAP."""
    if not conn.execute("SELECT to_regclass('clean.spelling_unsure')").fetchone()[0]:
        return {}
    out: dict = {}
    for et, eid, field, label, cands, rank in conn.execute(
            "SELECT entity_type, entity_id, field, label, candidates, rank FROM clean.spelling_unsure ORDER BY rank"):
        out.setdefault((et, field), []).append((eid, label, cands, rank))
    return out


def _answers(files) -> dict[str, dict]:
    out: dict[str, dict] = {}
    for f in files or []:
        for line in Path(f).read_text(encoding="utf-8").splitlines():
            if line.strip():
                a = json.loads(line)
                out.setdefault(a.get("id"), a)
    return out


def cmd_load(conn, field: str, export: Path, verdicts: Path, first, second, tag: str) -> None:
    et, key = FIELDS[field]
    exp = json.loads(export.read_text(encoding="utf-8"))   # in popularity order (the export's)
    order = {k: i + 1 for i, k in enumerate(exp)}
    a, b = _answers(first), _answers(second)
    stats: Counter = Counter()
    for line in verdicts.read_text(encoding="utf-8").splitlines():
        v = json.loads(line)
        if v["verdict"] != "unsure":
            continue
        e = exp.get(v["id"], {})
        wd = e.get("wd_bn" if key == "bn" else "wd_en")
        cands = list(dict.fromkeys(x.strip() for x in ((a.get(v["id"]) or {}).get(key), (b.get(v["id"]) or {}).get(key), wd)
                                   if x and x.strip()))
        if not cands:
            stats["no candidate"] += 1
            continue
        label = v.get("name") or v.get("t") or ""
        conn.execute("""INSERT INTO clean.spelling_unsure (entity_type, entity_id, field, label, candidates, rank, why, tag)
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                        ON CONFLICT (entity_type, entity_id, field) DO UPDATE SET label = EXCLUDED.label,
                          candidates = EXCLUDED.candidates, rank = EXCLUDED.rank, why = EXCLUDED.why, tag = EXCLUDED.tag""",
                     (et, v["id"], field, label, json.dumps(cands, ensure_ascii=False), order.get(v["id"], 1 << 30),
                      v.get("why"), tag))
        stats["stored"] += 1
        stats[f"{len(cands)} candidates"] += 1
    conn.commit()
    print(json.dumps({"field": field, **dict(sorted(stats.items()))}, ensure_ascii=False))


def main(argv=None) -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(prog="boio_catalog spelling-review")
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("load", help="store one pass's unsure spellings with their candidates")
    s.add_argument("--field", choices=sorted(FIELDS), required=True)
    s.add_argument("--export", type=Path, required=True, help="people.json / works.json of the pass")
    s.add_argument("--verdicts", type=Path, required=True)
    s.add_argument("--first", type=Path, nargs="+", required=True)
    s.add_argument("--second", type=Path, nargs="*")
    s.add_argument("--tag", required=True)
    a = ap.parse_args(argv)
    cmd_load(connect(), a.field, a.export, a.verdicts, a.first, a.second, a.tag)


if __name__ == "__main__":
    main()
