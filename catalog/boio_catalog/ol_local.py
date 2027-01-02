"""A local index of the Open Library dump (docs/catalog/imports.md): read the big files once, then ask nothing of their servers.

`index DIR` reads the files of one dump (DIR = .data/catalog/openlibrary/dump-DATE) and writes DIR/ol.sqlite: every work with
MIN_READERS or more in the reading log, its editions, its authors, and the redirects of merged works. The dumps are what Open
Library offers for bulk use; its search API and its covers API are not.
"""
from __future__ import annotations

import argparse
import gzip
import json
import re
import sqlite3
import time
from collections import Counter
from multiprocessing import Process
from pathlib import Path

MIN_READERS = 5
_WORK = re.compile(rb'"/works/(OL\d+W)"')

SCHEMA = {
    "work": "ol TEXT PRIMARY KEY, readers INT, rated INT, title TEXT, subtitle TEXT, authors TEXT, subjects TEXT, cover INT, year TEXT",
    "edition": "ol TEXT PRIMARY KEY, work TEXT, title TEXT, subtitle TEXT, langs TEXT, isbn TEXT, publishers TEXT, date TEXT, "
               "library INT, cover INT, translated_from TEXT, by_statement TEXT, series TEXT, format TEXT",
    "author": "ol TEXT PRIMARY KEY, name TEXT, alt TEXT, birth TEXT, death TEXT, wikidata TEXT",
    "redirect": "old TEXT PRIMARY KEY, new TEXT",
}


def _file(d: Path, kind: str) -> Path:
    return next(d.glob(f"ol_dump_{kind}_*.txt.gz"))


def _key(v) -> str | None:
    """'OL1W' of '/works/OL1W', {'key': …} or {'author': {'key': …}}; None of anything else."""
    if isinstance(v, dict):
        v = v.get("key") or v.get("author")
        return _key(v)
    return v.split("/")[-1] if isinstance(v, str) and v else None


def _text(v) -> str | None:
    if isinstance(v, dict):
        v = v.get("value")
    return v.strip() or None if isinstance(v, str) else None


def _cover(d: dict) -> int | None:
    return next((c for c in d.get("covers") or [] if isinstance(c, int) and c > 0), None)


def readers(d: Path) -> dict[str, int]:
    n: Counter = Counter()
    with gzip.open(_file(d, "reading-log"), "rb") as fh:
        for line in fh:
            n[line.split(b"\t", 1)[0].rsplit(b"/", 1)[-1].decode()] += 1
    return n


def work_row(d: dict) -> tuple:
    return (_text(d.get("title")), _text(d.get("subtitle")),
            json.dumps([k for k in map(_key, d.get("authors") or []) if k]),
            json.dumps([s for s in d.get("subjects") or [] if isinstance(s, str)][:40], ensure_ascii=False),
            _cover(d), _text(d.get("first_publish_date")))


def edition_row(d: dict) -> tuple:
    isbn = [re.sub(r"[^0-9Xx]", "", str(i)) for i in (d.get("isbn_13") or []) + (d.get("isbn_10") or [])]
    series = d.get("series") or []
    return (_text(d.get("title")), _text(d.get("subtitle")), json.dumps([k for k in map(_key, d.get("languages") or []) if k]),
            json.dumps([i for i in isbn if len(i) in (10, 13)]),
            json.dumps([p for p in d.get("publishers") or [] if isinstance(p, str)], ensure_ascii=False), _text(d.get("publish_date")),
            int(bool(d.get("lccn") or d.get("oclc_numbers") or any(str(s).startswith("marc:") for s in d.get("source_records") or []))),
            _cover(d), ",".join(k for k in map(_key, d.get("translated_from") or []) if k) or None, _text(d.get("by_statement")),
            json.dumps(series if isinstance(series, list) else [series], ensure_ascii=False), _text(d.get("physical_format")))


def _part(d: Path, kind: str, keep: set[str]) -> None:
    """One dump file into its own small database (they are joined at the end: SQLite takes one writer)."""
    out = d / f"part-{kind}.sqlite"
    out.unlink(missing_ok=True)
    db = sqlite3.connect(out)
    db.execute(f"CREATE TABLE {kind} ({SCHEMA[kind]})")
    marks = ",".join("?" * len(SCHEMA[kind].split(", ")))
    rows, n, bad, t0 = [], 0, 0, time.time()
    wanted = {k.encode() for k in keep}
    with gzip.open(_file(d, {"work": "works", "edition": "editions"}[kind]), "rb") as fh:
        for line in fh:
            n += 1
            head = line.split(b"\t", 4)
            if len(head) < 5:
                bad += 1
                continue
            ol = head[1].rsplit(b"/", 1)[-1]
            if kind == "work":
                if ol not in wanted:
                    continue
                j = json.loads(head[4])
                rows.append((ol.decode(), None, None, *work_row(j)))
            else:
                m = _WORK.search(head[4])
                if not m or m[1] not in wanted:
                    continue
                rows.append((ol.decode(), m[1].decode(), *edition_row(json.loads(head[4]))))
            if len(rows) >= 20000:
                db.executemany(f"INSERT OR REPLACE INTO {kind} VALUES ({marks})", rows)
                rows.clear()
                db.commit()
                print(f"{kind}: {n:,} lines, {time.time() - t0:.0f}s", flush=True)
    db.executemany(f"INSERT OR REPLACE INTO {kind} VALUES ({marks})", rows)
    db.commit()
    print(f"{kind}: {n:,} lines read, {db.execute(f'SELECT count(*) FROM {kind}').fetchone()[0]:,} kept, {bad} unreadable, "
          f"{time.time() - t0:.0f}s", flush=True)
    db.close()


def by_authors(d: Path, scored: Path, name: str = "ol-authors.sqlite") -> None:
    """Every work of the popular and known writers (author_score.py), or of the writers somebody asked for, however few readers it has."""
    extra = {r["ol"].encode() for r in json.loads(scored.read_text(encoding="utf-8")) if r["tier"] != "other"}
    out, t0 = d / "part-ids.txt", time.time()
    find = re.compile(rb'"/authors/(OL\d+A)"')
    with gzip.open(_file(d, "works"), "rb") as fh, out.open("wb") as o:
        for line in fh:
            if any(a in extra for a in find.findall(line)):
                o.write(line.split(b"\t", 2)[1].rsplit(b"/", 1)[-1] + b"\n")
    ids = set(out.read_text().split())
    print(f"{len(extra):,} writers, {len(ids):,} works, {time.time() - t0:.0f}s", flush=True)
    out.unlink()
    index(d, ids, name)


def index(d: Path, only: set[str] | None = None, name: str = "ol.sqlite") -> None:
    red = {}
    with gzip.open(_file(d, "redirects"), "rb") as fh:
        for line in fh:
            p = line.split(b"\t", 4)
            if p[1].startswith(b"/works/") and (to := _key(json.loads(p[4]).get("location"))):
                red[p[1].decode().rsplit("/", 1)[-1]] = to
    n = Counter()
    for k, v in readers(d).items():      # readers of a merged work are the readers of the one it became
        for _ in range(5):
            if k not in red:
                break
            k = red[k]
        n[k] += v
    n = {k: v for k, v in n.items() if v >= MIN_READERS} if only is None else {k: n.get(k, 0) for k in only}
    print(f"works: {len(n):,}; redirects {len(red):,}", flush=True)
    keep = set(n) | {o for o, w in red.items() if w in n}
    jobs = [Process(target=_part, args=(d, k, keep)) for k in ("work", "edition")]
    [j.start() for j in jobs]
    [j.join() for j in jobs]
    if any(j.exitcode for j in jobs):
        raise SystemExit("a part failed")
    tmp = d / f"{name}.tmp"
    tmp.unlink(missing_ok=True)
    db = sqlite3.connect(tmp)
    for k, cols in SCHEMA.items():
        db.execute(f"CREATE TABLE {k} ({cols})")
    db.executemany("INSERT INTO redirect VALUES (?,?)", [(o, w) for o, w in red.items() if w in n])
    for k in ("work", "edition"):
        db.execute("ATTACH ? AS p", (str(d / f"part-{k}.sqlite"),))
        db.execute(f"INSERT INTO {k} SELECT * FROM p.{k}")
        db.commit()
        db.execute("DETACH p")
    db.execute("DELETE FROM work WHERE ol IN (SELECT old FROM redirect)")
    db.execute("UPDATE edition SET work = (SELECT new FROM redirect WHERE old = work) WHERE work IN (SELECT old FROM redirect)")
    db.executemany("UPDATE work SET readers = ? WHERE ol = ?", [(v, k) for k, v in n.items()])
    want = {a for (s,) in db.execute("SELECT authors FROM work") for a in json.loads(s)}
    rows = []
    with gzip.open(_file(d, "authors"), "rb") as fh:
        for line in fh:
            p = line.split(b"\t", 4)
            ol = p[1].rsplit(b"/", 1)[-1].decode()
            if ol in want:
                j = json.loads(p[4])
                rows.append((ol, _text(j.get("name")), json.dumps(j.get("alternate_names") or [], ensure_ascii=False),
                             _text(j.get("birth_date")), _text(j.get("death_date")), (j.get("remote_ids") or {}).get("wikidata")))
    db.executemany("INSERT OR REPLACE INTO author VALUES (?,?,?,?,?,?)", rows)
    db.execute("CREATE INDEX edition_work ON edition (work)")
    db.commit()
    for k in SCHEMA:
        print(k, f"{db.execute(f'SELECT count(*) FROM {k}').fetchone()[0]:,}")
    db.close()
    tmp.replace(d / name)
    for k in ("work", "edition"):
        (d / f"part-{k}.sqlite").unlink()


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    sp = ap.add_subparsers(dest="cmd", required=True)
    sp.add_parser("index").add_argument("dir", type=Path)
    s = sp.add_parser("authors")
    s.add_argument("dir", type=Path)
    s.add_argument("scored", type=Path)
    s.add_argument("--name", default="ol-authors.sqlite", help="another file, so the big one stays")
    a = ap.parse_args()
    index(a.dir) if a.cmd == "index" else by_authors(a.dir, a.scored, a.name)


if __name__ == "__main__":
    main()
