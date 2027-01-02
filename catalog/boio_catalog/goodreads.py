"""How many readers a foreign book has at Goodreads, for the choice of what to import (docs/catalog/imports.md "Which").

    python -m boio_catalog.goodreads DUMP GOODREADS_DIR OUT.json     {Open Library work: ratings}, for `ol_import select --goodreads OUT.json`

GOODREADS_DIR holds goodreads_books.json, goodreads_book_works.json and goodreads_book_authors.json (the UCSD Book Graph, gathered in 2017, for
non-commercial research). Here only the count of ratings is used: it says whether to look at a book, never what the book is. Titles, writers, years and
covers come from Open Library. A book belongs to an Open Library work when title and writer agree and no other work of that title and writer has more readers.
Newer books are not in it, and its texts in other scripts are spoilt.
"""
from __future__ import annotations

import json
import re
import sqlite3
import sys
from concurrent.futures import FIRST_COMPLETED, ProcessPoolExecutor, wait
from pathlib import Path

from .ol_import import key, letters

ANYBODY, OURS, HISTORY = 10_000, 2_000, 500      # ratings: a book by any writer; by a writer we hold; a history book
BLOCK = 24 << 20
_SERIES = re.compile(r"\s*\([^()]*\)\s*$")


def writer(name: str | None) -> tuple[str, str] | None:
    """(surname, first letter): J.R.R. Tolkien and John Ronald Reuel Tolkien are one."""
    w = [x for p in re.split(r"[\s.,]+", name or "") if (x := letters(p)) and x not in ("jr", "sr", "dr", "sir")]
    return (w[-1], w[0][0]) if w else None


def _block(job: tuple[bytes, dict]) -> list[tuple[str, str, str]]:
    """(Goodreads work, title, first author's number) of the best edition of each wanted work in these lines."""
    data, best = job
    out = []
    for line in data.split(b"\n"):
        if line.strip():
            d = json.loads(line)
            if best.get(d["work_id"]) == d["book_id"] and d["authors"]:
                out.append((d["work_id"], d["title"], d["authors"][0]["author_id"]))
    return out


def _lines(path: Path):
    with open(path, encoding="utf-8") as fh:
        for line in fh:
            yield json.loads(line)


def ratings(d: Path, workers: int = 4) -> list[tuple[int, str, str]]:
    """(ratings, title, writer) of every book with HISTORY or more."""
    count, best = {}, {}
    for w in _lines(d / "goodreads_book_works.json"):
        if int(w["ratings_count"] or 0) >= HISTORY:
            count[w["work_id"]], best[w["work_id"]] = int(w["ratings_count"]), w["best_book_id"]
    names = {a["author_id"]: a["name"] for a in _lines(d / "goodreads_book_authors.json")}
    found, jobs, rest = [], set(), b""
    with open(d / "goodreads_books.json", "rb", buffering=0) as fh, ProcessPoolExecutor(workers) as ex:
        while block := fh.read(BLOCK):
            cut = block.rfind(b"\n")
            jobs.add(ex.submit(_block, (rest + block[:cut], best)))
            rest = block[cut + 1:]
            if len(jobs) > 2 * workers:          # never the whole file in memory
                done, jobs = wait(jobs, return_when=FIRST_COMPLETED)
                found += [x for j in done for x in j.result()]
        jobs.add(ex.submit(_block, (rest, best)))
        found += [x for j in jobs for x in j.result()]
    return [(count[w], t, names.get(a, "")) for w, t, a in found]


def match(books: list[tuple[int, str, str]], works: list[tuple[str, int, str, str]]) -> dict[str, int]:
    """{Open Library work: ratings}; works: (number, readers, title, first writer)."""
    at: dict[tuple, tuple[int, str]] = {}
    for ol, rd, title, name in works:
        if (who := writer(name)) and (k := key(title)):
            at[(k, who)] = max(at.get((k, who), (-1, "")), (rd, ol))
    out: dict[str, int] = {}
    for n, title, name in books:
        if hit := at.get((key(_SERIES.sub("", title)), writer(name))):
            out[hit[1]] = max(out.get(hit[1], 0), n)
    return out


def main() -> None:
    dump, src, out = map(Path, sys.argv[1:4])
    db = sqlite3.connect(f"file:{(dump / 'ol.sqlite').as_posix()}?mode=ro", uri=True)
    names = dict(db.execute("SELECT ol, name FROM author"))
    works = [(o, r, t or "", names.get((json.loads(a or "[]") or [None])[0]) or "") for o, r, t, a in db.execute("SELECT ol, readers, title, authors FROM work")]
    books = ratings(src)
    got = match(books, works)
    out.write_text(json.dumps(got), encoding="utf-8")
    print(f"Goodreads books with {HISTORY:,}+ ratings: {len(books):,}; found at Open Library: {len(got):,}, {sum(n >= ANYBODY for n in got.values()):,} of them with {ANYBODY:,}+")


if __name__ == "__main__":
    main()
