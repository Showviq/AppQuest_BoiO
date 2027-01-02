"""RokomariBG, a research data set of Rokomari's book pages (docs/catalog/sources.md): texts to write Abouts from, and which page has a cover we lack.

    python -m boio_catalog rokomari-bg texts DIR                 its descriptions of listed books without an About → raw.record (private), for `shop-abouts deal`
    python -m boio_catalog rokomari-bg pages DIR --limit 500     the shop's pages of listed books without a cover: Bangla first, the most read first, 5 s a page, never one twice
    python -m boio_catalog rokomari-bg covers                    the covers those pages name → clean.publisher_media, site `rokomari`
    then: covers apply, covers mirror (takes the shop's mark off), covers apply, close_session.sh

DIR holds book.json.gz, author.json.gz, category.json.gz of the set. It has no pictures, and it is no source of records: nothing here adds a book.
A page is ours by the shop's own number, or by an ISBN when the title agrees too: Bangladeshi numbers are used again for other books.
"""
from __future__ import annotations

import argparse
import difflib
import gzip
import json
import re
from collections import Counter
from pathlib import Path
from typing import NamedTuple

from ..db import connect, upsert_raw
from ..text import is_bangla, isbn13
from . import rokomari_page
from .rokomari import clean_description, cover_url

SOURCE = "rokomari_bg"
SITE = "rokomari"        # in clean.publisher_media: pages.py and covers.py give these Rokomari's source and rights, so the mark always comes off
LIKE = 0.8
_TAIL = re.compile(r"\s*Show More\s*$")
_BN = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")
_VOLUME = {"প্রথম": "1", "১ম": "1", "দ্বিতীয়": "2", "২য়": "2", "তৃতীয়": "3", "৩য়": "3", "চতুর্থ": "4", "৪র্থ": "4", "পঞ্চম": "5", "৫ম": "5"}
_NOISE = re.compile(r"\((?:হার্ডকভার|পেপারব্যাক|hardcover|paperback)\)", re.I)


class Ours(NamedTuple):
    work: str
    edition: str
    title: str
    popularity: float
    about: bool
    cover: bool


def _words(title: str | None) -> list[str]:
    import unicodedata
    t = unicodedata.normalize("NFC", _NOISE.sub(" ", title or "")).lower()
    return [_VOLUME.get(w, w).translate(_BN) for w in re.findall(r"[a-z0-9\u0980-\u09ff]+", t)]


def same_title(a: str | None, b: str | None) -> bool:
    """One title, give or take its subtitle and spelling. Two that name different numbers are two volumes."""
    x, y = _words(a), _words(b)
    if not x or not y:
        return False
    nx, ny = ({n for w in t for n in re.findall(r"\d+", w)} for t in (x, y))
    if nx != ny:
        return False
    short, long = sorted((x, y), key=len)
    if long[:len(short)] == short and sum(map(len, short)) >= 5:
        return True
    if len(short) == 1:
        return x == y          # অপরাজিত and অপরাজিতা are two books
    return difflib.SequenceMatcher(None, " ".join(x), " ".join(y)).ratio() >= LIKE


def _read(d: Path, name: str) -> list[dict]:
    with gzip.open(d / f"{name}.json.gz", "rt", encoding="utf-8") as fh:
        return json.load(fh)


def books(conn, d: Path, count: Counter | None = None):
    """(the set's row, our book) for every listed book of ours that it has."""
    n = Counter() if count is None else count
    q = lambda s: conn.execute(s).fetchall()
    have = {e: Ours(w, e, t, float(p or 0), a, c) for e, w, t, p, a, c in q("""SELECT e.id::text, b.work_id::text, e.title, b.popularity, w.description IS NOT NULL, b.cover_url IS NOT NULL
        FROM serving.book_search b JOIN catalog.work w ON w.id = b.work_id JOIN catalog.edition e ON e.work_id = w.id WHERE b.visibility = 'listed'""")}
    number = dict(q("SELECT source_id, edition_id::text FROM core.record_link WHERE source = 'rokomari' AND edition_id IS NOT NULL"))
    isbn = dict(q("SELECT isbn13, id::text FROM catalog.edition WHERE isbn13 IS NOT NULL"))
    for x in _read(d, "book"):
        if x["book_id"] in number:
            if o := have.get(number[x["book_id"]]):
                n["by number"] += 1
                yield x, o
        elif o := have.get(isbn.get(isbn13(x["isbn"]) or "")):
            ok = same_title(x["book_title"], o.title)
            n["by ISBN" if ok else "ISBN, another title: left"] += 1
            if ok:
                yield x, o


def text_of(x: dict) -> str | None:
    return clean_description(_TAIL.sub("", x.get("book_summary") or ""))


def texts(conn, d: Path) -> Counter:
    shelf = {x["category_id"]: x["category_name"] for x in _read(d, "category")}
    writer = {x["author_id"]: x["author"] for x in _read(d, "author")}
    n, best = Counter(), {}
    for x, o in books(conn, d, n):
        t = None if o.about else text_of(x)
        if t and len(t) > len(best.get(o.work, ("", {}))[1].get("description", "")):
            best[o.work] = (x["book_id"], {"work": o.work, "url": x["book_url"], "category": shelf.get(x["category_id"]), "description": t,
                                           "name": ": ".join(filter(None, (x["book_title"], writer.get(x["author_id"]))))})
    n["texts"], n["new or changed"] = upsert_raw(conn, SOURCE, best.values())
    n["no longer matched: dropped"] = conn.execute("DELETE FROM raw.record WHERE source = %s AND source_id <> ALL(%s)", (SOURCE, [i for i, _ in best.values()])).rowcount
    conn.commit()
    print("rokomari-bg texts:", dict(n))
    return n


def wanted(conn, d: Path, n: Counter | None = None, first: frozenset | set = frozenset()) -> list[dict]:
    """Pages of listed books that show no cover, one a book: Bangla titles first, then the most read; not those we have asked for a cover already."""
    asked = {i for i, in conn.execute("SELECT source_id FROM raw.record WHERE source = %s AND (data ? 'image' OR data ? 'gone')", (rokomari_page.SOURCE,))}
    best: dict[str, tuple] = {}
    for x, o in books(conn, d, n):
        if not o.cover and x["book_id"] not in asked:
            best.setdefault(o.work, (o.work not in first, not is_bangla(o.title), -o.popularity, o.work, x["book_url"]))
    return [{"id": w, "url": u} for *_, w, u in sorted(best.values())]


def pages(conn, d: Path, limit: int, first: set[str]) -> dict:
    n = Counter()
    todo = wanted(conn, d, n, first)
    conn.close()           # none is held open through hours of waiting
    print(f"rokomari-bg pages: {len(todo):,} to ask for, now {min(limit, len(todo)):,}", dict(n), flush=True)

    def save(rows: list) -> None:
        with connect() as c:
            upsert_raw(c, rokomari_page.SOURCE, rows)
    return rokomari_page.run(todo[:limit], save)


def covers(conn) -> Counter:
    """A page's picture goes to the edition the page is of, when its book still shows none."""
    n: Counter = Counter()
    number = dict(conn.execute("SELECT source_id, edition_id::text FROM core.record_link WHERE source = 'rokomari' AND edition_id IS NOT NULL").fetchall())
    rows = []
    for i, url, image, name, w in conn.execute("""SELECT r.source_id, r.data->>'url', r.data->>'image', r.data->>'name', coalesce(d.new_id::text, r.data->>'work')
            FROM raw.record r LEFT JOIN catalog.redirect d ON d.old_id::text = r.data->>'work' WHERE r.source = %s AND r.data ? 'image' ORDER BY 1""", (rokomari_page.SOURCE,)).fetchall():
        if not cover_url(image):
            n["no picture on the page"] += 1
            continue
        eds = conn.execute("SELECT id::text, title FROM catalog.edition WHERE work_id::text = %s ORDER BY id", (w,)).fetchall()
        mine = [e for e, _ in eds if e == number.get(i)] or [e for e, t in eds if same_title((name or "").split(":")[0], t)]
        if not mine:
            n["the page is of another title"] += 1
            continue
        rows.append((SITE, "cover", i, "edition", mine[0], image, url, "the shop's number" if number.get(i) == mine[0] else "ISBN + title"))
    with conn.transaction():
        conn.execute("DELETE FROM clean.publisher_media WHERE site = %s AND kind = 'cover'", (SITE,))
        with conn.cursor() as cur:
            cur.executemany("INSERT INTO clean.publisher_media (site, kind, source_id, entity_type, entity_id, url, page, note) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)", rows)
    conn.commit()
    n["covers named"] = len(rows)
    print("rokomari-bg covers:", dict(n))
    return n


def main(argv: list[str]) -> None:
    p = argparse.ArgumentParser(prog="boio_catalog rokomari-bg", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    s = p.add_subparsers(dest="cmd", required=True)
    s.add_parser("texts").add_argument("dir", type=Path)
    x = s.add_parser("pages")
    x.add_argument("dir", type=Path)
    x.add_argument("--limit", type=int, required=True)
    x.add_argument("--first", type=Path, help="a JSON list of work ids that go before the others")
    s.add_parser("covers")
    a = p.parse_args(argv)
    conn = connect()
    if a.cmd == "texts":
        texts(conn, a.dir)
    elif a.cmd == "pages":
        pages(conn, a.dir, a.limit, set(json.loads(a.first.read_text())) if a.first else set())
    else:
        covers(conn)
