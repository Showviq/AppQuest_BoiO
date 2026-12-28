"""Ebooks and audiobooks of the books we took from Open Library, as editions of the same book (D-115).

    python -m boio_catalog.ol_formats scan DUMP OUT       who reads each recording (contributors of the editions dump) → narrators.jsonl
    python -m boio_catalog.ol_formats assemble DUMP OUT   → formats.jsonl for `purok add`, formats-left.json (why others stay out)

Taken: an English edition with an ISBN of its own, a publisher, the book's title and a stated format. One ebook and one
audiobook per publisher: the CD, the MP3 disc and the library box of one recording are one audiobook to a reader.
A narrator only where the record names one as such; never guessed from the list of authors.
"""
from __future__ import annotations

import argparse
import gzip
import json
import re
import sqlite3
import time
from collections import Counter, defaultdict
from pathlib import Path

from .ol_import import first_year, key, letters
from .ol_local import _file
from .text import isbn13

AUDIO = re.compile(r"audio|cassette|\bcds?\b|mp3|sound recording|playaway|compact disc", re.I)
EBOOK = re.compile(r"\be-?books?\b|electronic|kindle|\bepub\b|^digital$", re.I)
NO_BOOK = re.compile(r"cd-?rom|\+|with (audio )?cd|and (audio )?cd|book (&|and)|abridged|dramati[sz]|video|dvd", re.I)
CUT = re.compile(r"(?<!un)abridged|dramati[sz]|radio (play|drama)|selections", re.I)
ROLE = re.compile(r"\b(narrat\w+|reader|read by|performer)\b", re.I)
SAID = re.compile(r"\b(?:narrated|read|performed)(?:,? \w+ and \w+)? by:? ([^;/\[\]()]+)", re.I)
NOT_NAME = re.compile(r"\d|\b(the|author|authors|full|cast|various|others|et al|readers?|narrators?|books?|audio|unabridged|digest|company|theatre|group|inc|with|introduction)\b", re.I)

SCHOOL = re.compile(r"longman|pearson|macmillan education|cengage|heinemann (elt|english|educ)|penguin readers|\belt\b|bookworms|graded|black cat", re.I)
MILL = re.compile(r"ebookslib|nuvision|1st world|kessinger|bibliobazaar|general books|createspace|lulu|project gutenberg|digireads|start publishing", re.I)


def fmt(physical: str | None) -> str | None:
    """'ebook', 'audiobook' or None (print, unknown, or a book with a disc)."""
    f = physical or ""
    if re.search(r"(?<!un)abridged", f, re.I) or NO_BOOK.search(re.sub("unabridged", "", f, flags=re.I)):
        return None
    return "audiobook" if AUDIO.search(f) else "ebook" if EBOOK.search(f) else None


def person(s: str) -> str | None:
    """A narrator's name as written, or None when it is no person's full name."""
    s = re.sub(r"\s+", " ", re.sub(r"\(.*?\)|\[.*?\]|,? \d{4}-?(\d{4})?", "", s)).strip(" .,:;-")
    if m := re.fullmatch(r"([^,]+), ([^,]+)", s):
        s = f"{m[2]} {m[1]}"
    s = re.sub(r"\b([A-Z]) (?=[A-Z])", r"\1. ", s)            # the strip above took the dot of "Ochlan, P. J."
    s = re.sub(r"\bMc([a-z])", lambda m: "Mc" + m[1].upper(), s)
    ok = 2 <= len(s.split()) <= 4 and not NOT_NAME.search(s) and all(w[0].isupper() or w in ("de", "van", "von", "la", "le", "da", "del", "bin", "al") for w in s.split())
    return s if ok else None


def narrators(d: dict) -> list[str]:
    """Who the record itself says reads it."""
    raw = [c.get("name") or "" for c in d.get("contributors") or [] if isinstance(c, dict) and ROLE.search(c.get("role") or "")]
    raw += [re.sub(r"\(.*", "", c) for c in d.get("contributions") or [] if isinstance(c, str) and re.search(r"\((narrat|reader)", c, re.I)]
    for m in SAID.findall(d.get("by_statement") or ""):
        raw += re.split(r",? and |,? & |, (?=[A-Z]\w+ [A-Z])", m)
    out = {}
    for x in raw:
        if n := person(x):
            out.setdefault(letters(n), n)
    return list(out.values())


def scan(dump: Path, out: Path) -> None:
    hint, t0, n = (b"arrator", b"arrated", b"eader", b"ead by", b"erformer", b"erformed by"), time.time(), 0
    with gzip.open(_file(dump, "editions"), "rb") as fh, (out / "narrators.jsonl").open("w", encoding="utf-8") as o:
        for line in fh:
            if any(h in line for h in hint):
                d = json.loads(line.split(b"\t", 4)[4])
                if fmt(d.get("physical_format")) != "ebook" and (who := narrators(d)):
                    n += 1
                    o.write(json.dumps({"ol": d["key"].rsplit("/", 1)[-1], "narrators": who}, ensure_ascii=False) + "\n")
    print(f"{n:,} editions name a narrator, {time.time() - t0:.0f}s")


def choose(line: dict, eds: list[dict], read_by: dict[str, list[str]], held: set[str], left: Counter) -> list[dict]:
    """The ebook and audiobook editions of one book to take. line: ours, with its source id; eds: every edition of the work."""
    printed = {x for e in eds if not fmt(e["format"]) and e["ol"] not in read_by for x in e["isbn"]}
    best: dict[tuple, tuple] = {}
    for e in eds:
        f = fmt(e["format"]) or ("audiobook" if e["ol"] in read_by and not e["format"] else None)
        if not f:
            continue
        isbn = next((x for x in e["isbn"] if x not in printed), None)
        why = ("another language" if e["langs"] and "eng" not in e["langs"] else
               "abridged or dramatised" if CUT.search(f"{e['title']} {e['subtitle'] or ''} {e['by_statement'] or ''}") else
               "another title" if key(e["title"]) != key(line["title"]) else
               "no ISBN of its own" if not isbn else
               "no publisher" if not e["publishers"] or re.search(r"unknown|not (stated|identified)|^[\d\W]+$", e["publishers"][0], re.I) else
               "simplified for learners" if isbn.startswith("9780194") or SCHOOL.search(e["publishers"][0]) else
               "made-up ISBN" if isbn.startswith("9785555") else
               "free text repackaged" if MILL.search(e["publishers"][0]) else
               "ISBN already in the catalog" if isbn in held else None)
        if why:
            left[f"{f}: {why}"] += 1
            continue
        who = read_by.get(e["ol"], []) if f == "audiobook" else []
        authors = {letters(a): a for a in line["authors"]}
        d = {"id": f"ol:{e['ol']}", "kind": "edition", "basis": "source", "url": f"https://openlibrary.org/books/{e['ol']}",
             "title": line["title"], "publisher": e["publishers"][0], "format": f, "edition_of": line["id"], "isbn": isbn, "lang": "en",
             **({"year": y} if (y := first_year([e])[0]) else {}), **({"cover_ol": e["cover"]} if e["cover"] else {}),
             **({"narrators": [authors.get(letters(n), n) for n in who]} if who else {})}
        k = (f, letters(d["publisher"])[:8])
        rank = (not who, not e["cover"], -(d.get("year") or 0), e["ol"])
        if k in best:
            left[f"{f}: same publisher's again"] += 1
        if k not in best or rank < best[k][0]:
            best[k] = (rank, d)
    return [d for _r, d in best.values()]


def assemble(dump: Path, out: Path) -> None:
    from .db import connect
    conn, t0 = connect(), time.time()
    lines = {i[3:]: {"id": i, "title": t, "authors": a or [], "isbn": n} for i, t, a, n in conn.execute(
        """SELECT source_id, data->>'title', data->'authors', data->>'isbn' FROM raw.record
           WHERE source = 'purok' AND source_id ~ '^ol:OL[0-9]+W$' AND NOT data ? 'retired'
             AND source_id NOT IN (SELECT data->>'edition_of' FROM raw.record WHERE source = 'purok' AND data ? 'edition_of')""")}
    # A book whose editions were loaded is done: with those held, a second recording of the same publisher would look like a new one.
    held = {x for (x,) in conn.execute("SELECT isbn13 FROM catalog.edition WHERE isbn13 IS NOT NULL UNION SELECT value FROM catalog.identifier WHERE scheme = 'isbn13_alt'")}
    conn.close()
    read_by = {r["ol"]: r["narrators"] for r in map(json.loads, (out / "narrators.jsonl").open(encoding="utf-8"))}
    db = sqlite3.connect(f"file:{(dump / 'ol.sqlite').as_posix()}?mode=ro", uri=True)
    cols = ("ol", "work", "title", "subtitle", "langs", "isbn", "publishers", "date", "cover", "by_statement", "format")
    eds = defaultdict(list)
    for r in db.execute(f"SELECT {', '.join(cols)} FROM edition NOT INDEXED"):
        if r[1] in lines:
            e = dict(zip(cols, r))
            for c in ("langs", "isbn", "publishers"):
                e[c] = json.loads(e[c] or "[]")
            e["isbn"] = list(dict.fromkeys(x for i in e["isbn"] if (x := isbn13(i))))
            eds[r[1]].append(e)
    left, rows, own = Counter(), [], []
    for w, line in lines.items():
        rows += choose(line, eds[w], read_by, held, left)
        if line["isbn"] and (f := next((fmt(e["format"]) for e in eds[w] if line["isbn"] in e["isbn"]), None)):
            own.append((line["id"], f))
    seen: set[str] = set()
    rows = [d for d in rows if not (d["isbn"] in seen or seen.add(d["isbn"]))]
    with (out / "formats.jsonl").open("w", encoding="utf-8") as o:
        o.writelines(json.dumps(d, ensure_ascii=False) + "\n" for d in rows)
    n = Counter(d["format"] for d in rows)
    (out / "formats-left.json").write_text(json.dumps({"left": left, "our own edition is one": own}, indent=1), encoding="utf-8")
    print(f"{len(lines):,} books: {dict(n)}, {sum('narrators' in d for d in rows):,} with a narrator, of {len({d['edition_of'] for d in rows}):,} books, "
          f"{time.time() - t0:.0f}s\nleft out: {dict(left.most_common())}\nour line's own edition is an ebook or recording: {dict(Counter(f for _, f in own))}")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=("scan", "assemble"))
    ap.add_argument("dump", type=Path)
    ap.add_argument("out", type=Path)
    a = ap.parse_args()
    a.out.mkdir(parents=True, exist_ok=True)
    (scan if a.cmd == "scan" else assemble)(a.dump, a.out)


if __name__ == "__main__":
    main()
