"""The Digital Library of India's scans, as the Internet Archive lists them (title, writer, year, publisher typed from the title page):
one more independent source for the verifying (docs/catalog/authors.md). Facts only: no scan is copied.

    python -m boio_catalog.scans fetch       the list of Bangla texts → ../.data/catalog/verify/scans/items.jsonl (six requests)
    python -m boio_catalog.scans title DIR/a3 ID [ID …]     the first pages of a scanned book on one picture, to be read

The list's own years are not used: it gives 1929 for a writer born in 1930. Only the libraries' scans count: on other uploads the date is the day of the upload and the names are anybody's.
"""
from __future__ import annotations

import json
import re
import sys
import time
from collections import defaultdict
from functools import lru_cache
from pathlib import Path

FILE = Path("../.data/catalog/verify/scans/items.jsonl")
_EDITION = re.compile(r"[-,]?\s*\b(ed\.?\s*\d+\w*|\d+\w*\s*ed\b\.?)|[-–]?\s*[০-৯]+\S*\s*সং\S*", re.I)      # "Kolahal Ed. 2nd"
LIBRARY = ("in.ernet.dli.", "dli.bengal.", "dli.ministry.", "dli.csl.", "dli.scoerat.", "dli.language.", "dli.ernet.")


def names(creator) -> list[str]:
    return [creator] if isinstance(creator, str) else list(creator or ())


@lru_cache(maxsize=None)
def tokens(name: str) -> tuple:
    from .verify import skeleton
    return tuple(dict.fromkeys(t for t in skeleton(name.replace(".", " ")).split() if len(t) > 1))


def same_name(a: str, b: str) -> bool:
    """Every sounding part of the shorter name stands in the longer, two at least: "Garai, Nabakumar" = নবকুমার গড়াই.
    A given name written as one word or two (Nripendra Krishna) is the same."""
    x, y = sorted((tokens(a), tokens(b)), key=len)
    if len(x) < 2:
        return False
    rest = ["".join(t for t in p if t not in q) for p, q in ((x, y), (y, x))]
    return not rest[0] or (rest[0] == rest[1] and set(x) & set(y) != set())


class Scans:
    def __init__(self, path: Path = FILE):
        self.by = defaultdict(list)
        for line in path.open(encoding="utf-8") if path.exists() else ():
            x = json.loads(line)
            if x["identifier"].startswith(LIBRARY) and x.get("creator") and x.get("title"):
                for t in {t for n in names(x["creator"]) for t in tokens(n)}:
                    self.by[t].append(x)

    def of(self, spellings) -> list[dict]:
        """The scans whose writer, editor or translator carries one of these names."""
        out = {}
        for s in set(spellings):
            t = min(tokens(s), key=lambda t: len(self.by.get(t, ())), default=None)
            for x in self.by.get(t, ()):
                if any(same_name(s, n) for n in names(x["creator"])):
                    out[x["identifier"]] = x
        return list(out.values())


def titles(t) -> list[str]:
    """"Desh - Year 12 দেশ - বর্ষ ১২": the title stands in both scripts, or in one."""
    from .verify import fold, skeleton
    t = _EDITION.sub(" ", " ".join(names(t)))
    bn = "".join(c if "\u0980" <= c <= "\u09ff" or c == " " else " " for c in t)
    la = "".join(" " if "\u0980" <= c <= "\u09ff" else c for c in t)
    return [k for k in {skeleton(bn), skeleton(la), skeleton(t)} if len(k.replace(" ", "")) >= 3] + ["=" + k for k in {fold(bn), fold(la)} if len(k) >= 3]


def short(x: dict) -> str:
    p = x.get("publisher")
    return " | ".join(str(v) for v in (x["identifier"], " ".join(names(x["title"]))[:120], "; ".join(names(x["creator"]))[:80], " ".join(names(p))[:60] if p else "") if v)


def attach(books: list[dict], scans: list[dict]) -> list[str]:
    """Puts on every card the scans with its title, and returns the author's scans that fit no card. books: the cards."""
    by, left = defaultdict(list), []
    for b in books:
        for t in {b.get("title"), b.get("title_en"), b.get("orig_title"), *(r.get(k) for r in b.get("sources", ()) for k in ("title", "title_rom"))} - {None}:
            for k in titles(t):
                by[k].append(b)
    for x in sorted(scans, key=lambda x: x["identifier"]):
        hit = {id(b): b for k in titles(x["title"]) for b in by.get(k, ())}
        for b in hit.values():
            b.setdefault("scans", []).append(short(x))
        if not hit:
            left.append(short(x))
    return left


def fetch() -> None:
    import httpx
    FILE.parent.mkdir(parents=True, exist_ok=True)
    got, cur = [], None
    while True:
        p = {"q": "language:(Bengali OR ben OR Bangla) AND mediatype:texts", "count": 10000,
             "fields": "identifier,title,creator,date,year,publisher,language,imagecount,collection"} | ({"cursor": cur} if cur else {})
        r = httpx.get("https://archive.org/services/search/v1/scrape", params=p, timeout=180, headers={"User-Agent": "Mozilla/5.0 (compatible; book-catalog-check/1.0)"})
        r.raise_for_status()
        got += r.json()["items"]
        if not (cur := r.json().get("cursor")):
            break
        time.sleep(3)
    FILE.write_text("".join(json.dumps(x, ensure_ascii=False) + "\n" for x in got), encoding="utf-8")
    print(len(got), "scans listed")


def title(folder: Path, idents: list[str]) -> None:
    import io

    from PIL import Image

    from .verify_get import _httpx, get
    for i in idents:
        pages = []
        for n in range(9):          # a third of the scans open with empty leaves: they are passed over
            if len(pages) == 3:
                break
            what, page = get(folder, f"https://archive.org/download/{i}/page/n{n}_w500.jpg", _httpx)
            if page is None:
                print(f"{i} page {n}: {what}")
                break
            try:
                p = Image.open(io.BytesIO(page.read_bytes())).convert("L")
                if sum(p.histogram()[:128]) > 0.002 * p.width * p.height:
                    pages.append(p)
            except OSError:
                print(f"{i} page {n}: not a picture")
        if not pages:
            print(f"{i}: nothing printed on its first leaves")
        else:
            h = min(1000, max(p.height for p in pages))
            pages = [p.resize((max(1, p.width * h // p.height), h)) for p in pages]
            sheet, x = Image.new("L", (sum(p.width for p in pages), h), 255), 0
            for p in pages:
                sheet.paste(p, (x, 0))
                x += p.width
            to = folder / f"{re.sub(r'[^A-Za-z0-9.-]', '_', i)}.png"
            sheet.save(to)
            print(f"{i}: open {to.resolve()} with the Read tool")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    if sys.argv[1:] == ["fetch"]:
        fetch()
    elif len(sys.argv) > 3 and sys.argv[1] == "title":
        if not Path(sys.argv[2]).is_dir():
            sys.exit(f"no folder {sys.argv[2]}: put the path in quotes")
        title(Path(sys.argv[2]), sys.argv[3:])
    else:
        print(__doc__)
