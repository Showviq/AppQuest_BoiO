"""Covers for our own lines of foreign books that have none (docs/catalog/work-plan.md, covers 2), from the local Open Library index.

    python -m boio_catalog.ol_cover_match DUMP OUT.jsonl [--tag purok:intl-1]     lines with `cover_ol` added, for `purok add … --tag TAG`

Matched on the writer's Wikidata number (never on a name) and the same title. The cover comes from an English print edition
with that title; two works of one writer under one title are left out.
"""
from __future__ import annotations

import argparse
import json
import sqlite3
from collections import Counter, defaultdict
from pathlib import Path

from .ol_formats import fmt
from .ol_import import key


def pick(title: str, eds: list[dict], chosen: int | None = None) -> int | None:
    """A cover of an English paper edition of that title: the one the work's page shows, else the first with an ISBN. Not the newest
    upload: those brought "Coming soon" pictures, title pages and photographs of a book on a table (5 of 40)."""
    good = [e for e in eds if e["cover"] and e["cover"] > 0 and key(e["title"]) == key(title) and not fmt(e["format"])
            and (not e["langs"] or "eng" in e["langs"])]
    if any(e["cover"] == chosen for e in good):
        return chosen
    return max(good, key=lambda e: ("eng" in e["langs"], bool(e["isbn"]), -e["cover"]))["cover"] if good else None


def main() -> None:
    from .db import connect
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("dump", type=Path)
    ap.add_argument("out", type=Path)
    ap.add_argument("--tag", default="purok:intl-1")
    a = ap.parse_args()
    conn, n = connect(), Counter()
    want = [(i, d) for i, d in conn.execute("""SELECT r.source_id, r.data FROM raw.record r
        JOIN catalog.identifier x ON x.scheme = 'purok' AND x.value = r.source_id JOIN catalog.edition e ON e.id = x.entity_id
        WHERE r.source = 'purok' AND r.data->>'tag' = %s AND NOT r.data ? 'retired' AND NOT r.data ? 'cover_ol' AND r.data ? 'author_qids'
          AND NOT EXISTS (SELECT 1 FROM catalog.cover c JOIN catalog.edition f ON f.id = c.edition_id WHERE f.work_id = e.work_id)""", (a.tag,))]
    qids = {q for _, d in want for q in d["author_qids"]}
    found: dict[str, list[tuple]] = defaultdict(list)
    for name in ("ol.sqlite", "ol-authors.sqlite"):
        db = sqlite3.connect(f"file:{(a.dump / name).as_posix()}?mode=ro", uri=True)
        who = {ol: q for ol, q in db.execute("SELECT ol, wikidata FROM author WHERE wikidata IS NOT NULL") if q in qids}
        by, shown = defaultdict(set), {}
        for ol, title, authors, cover in db.execute("SELECT ol, title, authors, cover FROM work"):
            for x in json.loads(authors or "[]"):
                if x in who:
                    by[(who[x], key(title))].add(ol)
                    shown[ol] = cover
        for i, d in want:
            works = {w for q in d["author_qids"] for t in {d["title_en"] or d["title"], d["title"]} for w in by.get((q, key(t)), ())}
            for w in works:
                eds = [{"title": t, "langs": json.loads(l or "[]"), "isbn": json.loads(s or "[]"), "cover": c, "format": f}
                       for t, l, s, c, f in db.execute("SELECT title, langs, isbn, cover, format FROM edition WHERE work = ?", (w,))]
                found[i].append((w, len(eds), pick(d["title_en"] or d["title"], eds, shown[w])))
    lines = []
    for i, d in want:
        got = {w: (k, c) for w, k, c in found[i]}
        covers = sorted((k, c) for k, c in got.values() if c)
        if not got:
            n["no such work"] += 1
        elif not covers:
            n["no cover of an English edition"] += 1
        elif len(covers) > 1 and covers[-1][0] < 3 * covers[-2][0]:
            n["two works of that title"] += 1
        else:
            n["matched"] += 1
            lines.append({**{k: v for k, v in d.items() if k != "tag"}, "id": i, "cover_ol": covers[-1][1]})
    a.out.write_text("".join(json.dumps(x, ensure_ascii=False) + "\n" for x in lines), encoding="utf-8", newline="\n")
    print(f"{len(want):,} lines without a cover: {dict(n)}")


if __name__ == "__main__":
    main()
