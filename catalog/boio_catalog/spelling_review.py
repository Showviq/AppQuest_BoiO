"""Unsure spellings from the AI passes → `clean.spelling_unsure`, for the review queue (`spelling-review`;
RULES.md "Spellings left for review").

`load` reads one pass's export (people.json / works.json, in popularity order), its verdicts (`--verdicts`, from
`bn-names / en-names / en-titles load --out`) and both readings, and stores each `unsure` entity with its distinct
candidate spellings. Build makes a review item (kind 'spelling') for the most popular ones still missing the field
(REVIEW_CAP per field); the librarian's pick becomes an override.

`third-export` / `third-load`: a third blind reading of the queued ones (the most popular REVIEW_CAP per field). A
spelling is settled when the third reader, not guessing, writes one of the earlier candidates (two of three readings
agree); it goes to the pass's store (clean.person_name_bn / person_name_en / work_title_en) under its own tag, and the
item leaves the queue at the next build. Others stay for the librarian.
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


CONTEXT = {
    "person": """SELECT p.id::text, (SELECT array_agg(t) FROM (SELECT DISTINCT b.title t, b.popularity FROM catalog.contribution c
                    JOIN catalog.edition e ON e.id = c.edition_id JOIN serving.book_search b ON b.work_id = e.work_id
                    WHERE c.person_id = p.id ORDER BY b.popularity DESC NULLS LAST LIMIT 4) x),
                 (SELECT array_agg(DISTINCT a.text) FROM catalog.alias a WHERE a.entity_type = 'person' AND a.entity_id = p.id)
                 FROM catalog.person p WHERE p.id = ANY(%s::uuid[])""",
    "work": """SELECT b.work_id::text, ARRAY[b.authors], ARRAY[b.title, b.orig_title] FROM serving.book_search b
               WHERE b.work_id = ANY(%s::uuid[])""",
}


def _norm(field: str, s: str) -> str:
    import re
    s = s.replace("\u200c", "").replace("\u200d", "").strip()
    return re.sub(r"[^\w]+", "", s.lower()) if field != "name_bn" else re.sub(r"\s+", " ", s)


def cmd_third_export(conn, out: Path, batch: int) -> None:
    rows = []
    for (et, field), items in sorted(load_unsure(conn).items()):
        items = items[:REVIEW_CAP]
        ctx = {i: (a, b) for i, a, b in conn.execute(CONTEXT[et], ([str(x[0]) for x in items],))}
        for eid, label, cands, _ in items:
            a, b = ctx.get(str(eid), (None, None))
            rows.append({"id": f"{field}:{eid}", "field": field, "name": label, "choices": cands,   # choices: not shown
                         ("titles" if et == "person" else "authors"): [x for x in (a or []) if x],
                         ("spellings" if et == "person" else "titles"): [x for x in (b or []) if x and x != label][:6]})
    out.mkdir(parents=True, exist_ok=True)
    # the readers are blind to the earlier readings: those stay in choices.json, outside their folders
    (out / "choices.json").write_text(json.dumps({r["id"]: r.pop("choices") for r in rows}, ensure_ascii=False), encoding="utf-8")
    for n, i in enumerate(range(0, len(rows), batch)):
        d = out / f"agent-{n:02d}"
        d.mkdir(exist_ok=True)
        (d / "input.jsonl").write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows[i:i + batch]),
                                       encoding="utf-8")
    print(json.dumps({"items": len(rows), "batches": (len(rows) + batch - 1) // batch, **Counter(r["field"] for r in rows)}))


def cmd_third_load(conn, out: Path, tag: str, apply: bool) -> None:
    from .bn_names import spelling_key
    stats: Counter = Counter()
    choices = json.loads((out / "choices.json").read_text(encoding="utf-8"))
    for f in sorted(out.glob("agent-*/input.jsonl")):
        inp = [json.loads(x) for x in f.read_text(encoding="utf-8").splitlines() if x.strip()]
        ans = _answers([f.parent / "answers.jsonl"])
        for r in inp:
            field, eid = r["field"], r["id"].split(":", 1)[1]
            a = ans.get(r["id"]) or {}
            v = (a.get("value") or "").strip()
            pick = next((c for c in choices[r["id"]] if v and _norm(field, c) == _norm(field, v)), None)
            if not pick or a.get("conf") == "low":
                stats[f"{field}: left"] += 1
                continue
            stats[f"{field}: settled"] += 1
            if not apply:
                continue
            rule = "third reading agrees"
            if field == "title_rom":
                conn.execute("""INSERT INTO clean.work_title_en (work_id, title_en, rule, tag) VALUES (%s, %s, %s, %s)
                                ON CONFLICT (work_id) DO NOTHING""", (eid, pick, rule, tag))
            elif field == "name_rom":
                conn.execute("""INSERT INTO clean.person_name_en (spelling, name_en, rule, tag) VALUES (%s, %s, %s, %s)
                                ON CONFLICT (spelling) DO NOTHING""", (spelling_key(r["name"]), pick, rule, tag))
            else:
                conn.execute("""INSERT INTO clean.person_name_bn (spelling, name_bn, rule, tag) VALUES (%s, %s, %s, %s)
                                ON CONFLICT (spelling) DO NOTHING""", (spelling_key(r["name"]), pick, rule, tag))
    conn.commit()
    print(json.dumps({"applied": apply, "tag": tag, **dict(sorted(stats.items()))}, ensure_ascii=False))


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
    s = sub.add_parser("third-export", help="the queued unsure spellings → one folder per reader (input.jsonl)")
    s.add_argument("--out", type=Path, required=True)
    s.add_argument("--batch", type=int, default=750)
    s = sub.add_parser("third-load", help="settle those a third blind reading agrees with (--apply stores them)")
    s.add_argument("--out", type=Path, required=True)
    s.add_argument("--tag", required=True)
    s.add_argument("--apply", action="store_true")
    a = ap.parse_args(argv)
    if a.cmd == "load":
        cmd_load(connect(), a.field, a.export, a.verdicts, a.first, a.second, a.tag)
    elif a.cmd == "third-export":
        cmd_third_export(connect(), a.out, a.batch)
    else:
        cmd_third_load(connect(), a.out, a.tag, a.apply)


if __name__ == "__main__":
    main()
