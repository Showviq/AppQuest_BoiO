"""Publishers' own shop pages → one book record each: facts and the cover's address (D-077, RULES.md "Publishers' own sites").

    python -m boio_catalog site-books fetch SITE     list pages, then each book page (1 request/second; resumable)
    python -m boio_catalog site-books store SITE     the fetched file → raw.record, source 'site_<site>_book'

Facts only: title, people, ISBN, year, pages, language, and where the cover is. Descriptions are not kept: they are
the publisher's text. A site that refuses (403, 429) is left alone: the run stops there.
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import html
import json
import os
import re
import time
import unicodedata
import urllib.parse
from pathlib import Path

import httpx

from ..db import DATA_DIR, connect, upsert_raw
from ..text import clean

USER_AGENT = "Mozilla/5.0 (compatible; book-catalog/1.0)"
OUT = DATA_DIR / "publisher-sites"
PAGES = os.environ.get("SITE_PAGES")   # a temporary folder: a fixed reader can run again without asking the site
_DIGITS = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")


class Refused(Exception):
    pass


def tokens(page: str) -> list[str]:
    """The page's visible texts in order (scripts, styles, comments and icons left out)."""
    page = re.sub(r"<script\b.*?</script>|<style\b.*?</style>|<svg\b.*?</svg>|<!--.*?-->", " ", page, flags=re.S | re.I)
    parts = (re.sub(r"\s+", " ", unicodedata.normalize("NFC", html.unescape(t))).strip(" \u200b\xa0") for t in re.split(r"<[^>]+>", page))
    return [p for p in parts if p and p != "|"]


def after(toks: list[str], label: str, labels: set[str], start: int = 0) -> str | None:
    """The text that follows a label; None when the next text is another label (an empty field)."""
    nfc = lambda x: unicodedata.normalize("NFC", x).rstrip(" :")     # য় is written in two ways
    label, labels = nfc(label), {nfc(x) for x in labels}
    for i in range(start, len(toks) - 1):
        if nfc(toks[i]) == label:
            v = toks[i + 1]
            return None if nfc(v) in labels else v
    return None


def isbn(v: str | None) -> str | None:
    d = re.sub(r"[^0-9Xx]", "", (v or "").translate(_DIGITS)).upper()
    return d if len(d) in (10, 13) else None


def year(v: str | None) -> int | None:
    m = re.search(r"(?<!\d)(19[4-9]\d|20[0-3]\d)(?!\d)", (v or "").translate(_DIGITS))
    return int(m.group()) if m else None


def pages(v: str | None) -> int | None:
    m = re.match(r"\s*(\d{1,4})\b", (v or "").translate(_DIGITS))
    return int(m.group(1)) if m and 4 <= int(m.group(1)) <= 5000 else None


def names(v: str | None) -> list[str]:
    return [n for x in re.split(r"\s*(?:,|;|\||/| ও | & | and )\s*", v or "") if (n := clean(x)) and len(n) > 2]


def _og_image(page: str) -> str | None:
    m = re.search(r'<meta[^>]*property="og:image"[^>]*content="([^"]+)"', page)
    return html.unescape(m.group(1)) if m else None


# ───────────── the sites: book page → record ─────────────

_PR = {"শিরোনাম", "লেখক", "প্রকাশক", "ISBN", "প্রকাশের সাল", "মুদ্রণ", "বাঁধাই", "পৃষ্ঠা সংখ্যা", "দেশ", "ভাষা", "অনুবাদক", "সম্পাদক", "সংস্করণ"}


def prothoma(page: str, row: dict) -> dict:
    t = tokens(page)
    at = max((i for i, x in enumerate(t) if x == "শিরোনাম"), default=None)   # the facts table, after the description
    if at is None:
        return {}
    g = lambda k: after(t, k, _PR, at)
    return {"authors": names(g("লেখক")), "translators": names(g("অনুবাদক")), "editors": names(g("সম্পাদক")),
            "publisher": g("প্রকাশক"), "isbn": isbn(g("ISBN")), "year": year(g("প্রকাশের সাল")), "printing": g("মুদ্রণ"),
            "pages": pages(g("পৃষ্ঠা সংখ্যা")), "language": g("ভাষা"), "cover": _og_image(page)}


_UPL = {"Language", "Publisher(s)", "First Published", "Page Length", "ISBN", "Editor(s)", "Translator(s)", "Edition", "Book Info", "Tags"}


def upl(page: str, row: dict) -> dict:
    main = page.split("More from the Author")[0]
    t = tokens(main)
    g = lambda k: after(t, k, _UPL)
    who = list(dict.fromkeys(n for x in re.findall(r'href="/author/new/\d+"[^>]*title="([^"]*)"', main) if (n := clean(html.unescape(x)))))
    ed, tr = names(g("Editor(s)")), names(g("Translator(s)"))
    m = re.search(r"/shop/(97[89]\d{10})-", row["url"])
    return {"authors": [n for n in who if n not in ed and n not in tr], "editors": ed, "translators": tr,
            "publisher": g("Publisher(s)"), "isbn": m.group(1) if m else isbn(g("ISBN")), "year": year(g("First Published")),
            "pages": pages(g("Page Length")), "language": g("Language"), "cover": _og_image(page)}


_OI = {"লেখক", "বিষয়", "বিষয়", "পৃষ্ঠা", "বাঁধাই", "সংস্করণ", "ISBN", "অনুবাদক", "সম্পাদক", "Sold by", "Price"}


def oitijjhya(page: str, row: dict) -> dict:
    t = tokens(page)
    at = next((i for i, x in enumerate(t) if re.match(r"লেখক\s*:", x)), 0)      # the menu has a "লেখক" too
    g = lambda k: after(t, k, _OI, at)
    return {"authors": names(g("লেখক")) or names(row.get("author")), "translators": names(g("অনুবাদক")), "editors": names(g("সম্পাদক")),
            "publisher": "ঐতিহ্য", "isbn": isbn(g("ISBN")), "year": year(g("সংস্করণ")), "pages": pages(g("পৃষ্ঠা")), "cover": _og_image(page)}


_BA = {"প্রকাশক", "ISBN", "১ম প্রকাশ", "পুনর্মুদ্রণ", "প্রচ্ছদশিল্পী", "পৃষ্ঠা সংখ্যা", "আকার", "ভাষা", "সম্পর্কিত বই", "সংস্করণ", "লেখক",
       "সম্পাদক", "অনুবাদক"}


def banglaacademy(page: str, row: dict) -> dict:
    t = tokens(page)
    at = max((i for i, x in enumerate(t) if x == unicodedata.normalize("NFC", "বইয়ের বিবরণ")), default=0)
    end = next((i for i in range(at, len(t)) if t[i] == "সম্পর্কিত বই"), len(t))
    t = t[at:end]
    g = lambda k: after(t, k, _BA)
    m = re.search(r'https://esales\.banglaacademy\.gov\.bd/images/book/(?!thumb|sample)[^"\s]+', page)
    return {"authors": names(row.get("author")) or names(g("লেখক")), "translators": names(g("অনুবাদক")), "editors": names(g("সম্পাদক")),
            "publisher": "বাংলা একাডেমি", "isbn": isbn(g("ISBN")), "year": year(g("১ম প্রকাশ")), "printing": g("পুনর্মুদ্রণ"),
            "pages": pages(g("পৃষ্ঠা সংখ্যা")), "language": g("ভাষা"), "cover": m.group() if m else None}


# ───────────── the sites: list pages → [{"url", "title", …}] ─────────────

def _odoo(get, base: str, first: str, link: str):
    n = 1
    while True:
        h = get(base + first + (f"/page/{n}" if n > 1 else ""))
        rows = [{"url": base + html.unescape(m.group(1)), "title": clean(html.unescape(m.group(2)))} for m in re.finditer(link, h)]
        yield from rows
        if not rows or f"/page/{n + 1}" not in h:
            return
        n += 1


def _oitijjhya_list(get):
    n = last = 1
    while n <= last:
        h = get(f"https://oitijjhya.com/search?page={n}")
        last = max([last, *(int(x) for x in re.findall(r"[?&;]page=(\d+)", h))])
        for b in h.split("aiz-card-box")[1:]:
            m = re.search(r'href="(https://oitijjhya\.com/book/[^"]*)" class="d-block text-reset[^>]*>(.*?)</a>', b, re.S)
            w = re.search(r'writter__name__course">(.*?)</span>', b, re.S)
            if m:
                yield {"url": m.group(1), "title": clean(" ".join(tokens(m.group(2)))), "author": " ".join(tokens(w.group(1))) if w else None}
        n += 1


def _banglaacademy_list(get):
    for r in re.split(r"<tr\b", get("https://esales.banglaacademy.gov.bd/books/all"))[1:]:
        m = re.search(r'href="([^"]*/book/[^"]*)"[^>]*>(.*?)</a>', r, re.S)
        if m:
            td = [" ".join(tokens(x)) for x in re.findall(r"<td[^>]*>(.*?)</td>", r, re.S)]
            yield {"url": html.unescape(m.group(1)), "title": clean(" ".join(tokens(m.group(2)))), "author": td[1] if len(td) > 1 else None}


# site → (list, book page reader, the publisher's names in the catalog)
SITES = {
    "banglaacademy": (_banglaacademy_list, banglaacademy, ["বাংলা একাডেমি"]),
    "prothoma": (lambda get: _odoo(get, "https://www.prothoma.com", "/shop/category/prothoma-prokashon-124708",
                                   r'itemprop="name" href="(/shop/[^"?]*)[^"]*" content="([^"]*)"'), prothoma, ["প্রথমা প্রকাশন"]),
    "upl": (lambda get: _odoo(get, "https://uplbooks.com", "/shop",
                              r'<a class="tp-link-dark[^>]*?href="(/shop/[^"?]*)[^"]*" content="([^"]*)"'), upl,
            ["দি ইউনিভার্সিটি প্রেস লিমিটেড(ইউ পি এল)", "UPL"]),
    "oitijjhya": (_oitijjhya_list, oitijjhya, ["ঐতিহ্য"]),
}


def _getter(client: httpx.Client):
    def get(url: str) -> str:
        for attempt in range(3):
            try:
                r = client.get(url)
            except httpx.HTTPError:
                time.sleep(10 * (attempt + 1))
                continue
            time.sleep(1.0)
            if r.status_code in (403, 429):
                raise Refused(f"{r.status_code} {url}")
            if r.status_code == 200:
                return r.text
            if r.status_code < 500:
                return ""
            time.sleep(5 * (attempt + 1))
        return ""
    return get


def _read(p: Path) -> list[dict]:
    return [json.loads(x) for x in p.read_text(encoding="utf-8").splitlines() if x] if p.exists() else []


def fetch(site: str, limit: int | None = None) -> None:
    lister, reader, _ = SITES[site]
    OUT.mkdir(parents=True, exist_ok=True)
    lst, out = OUT / f"{site}.list.jsonl", OUT / f"{site}.jsonl"
    with httpx.Client(headers={"User-Agent": USER_AGENT}, timeout=60, follow_redirects=True) as client:
        get = _getter(client)
        if not lst.exists():
            rows = {r["url"]: r for r in lister(get) if r["title"]}
            lst.write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows.values()), encoding="utf-8")
        done = {r["url"] for r in _read(out)}
        todo = [r for r in _read(lst) if r["url"] not in done][:limit]
        print(f"{site}: {len(done)} read, {len(todo)} to read", flush=True)
        with out.open("a", encoding="utf-8", newline="\n") as f:
            for n, row in enumerate(todo, 1):
                keep = Path(PAGES) / site / (hashlib.sha1(row["url"].encode()).hexdigest() + ".gz") if PAGES else None
                page = get(row["url"])
                if page and keep:
                    keep.parent.mkdir(parents=True, exist_ok=True)
                    keep.write_bytes(gzip.compress(page.encode("utf-8")))
                if page:
                    f.write(json.dumps({**row, **reader(page, row)}, ensure_ascii=False) + "\n")
                    f.flush()
                if n % 200 == 0:
                    print(f"{site}: {n}/{len(todo)}", flush=True)
    print(f"{site}: done, {len(_read(out))} books", flush=True)


def store(conn, site: str) -> tuple[int, int]:
    rows = {}
    for r in _read(OUT / f"{site}.jsonl"):
        ident = urllib.parse.unquote(urllib.parse.urlsplit(r["url"]).path).rstrip("/").rsplit("/", 1)[-1]
        rows[ident] = {k: v for k, v in r.items() if v not in (None, [], "")}
    res = upsert_raw(conn, f"site_{site}_book", list(rows.items()))
    conn.commit()
    return res


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(prog="boio_catalog site-books", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=["fetch", "store"])
    ap.add_argument("site", choices=list(SITES))
    ap.add_argument("--limit", type=int)
    a = ap.parse_args(argv)
    if a.cmd == "store":
        print(a.site, "records seen, added or changed:", store(connect(), a.site))
        return
    try:
        fetch(a.site, a.limit)
    except Refused as e:
        raise SystemExit(f"{a.site}: the site refused, stopped: {e}")


if __name__ == "__main__":
    main()
