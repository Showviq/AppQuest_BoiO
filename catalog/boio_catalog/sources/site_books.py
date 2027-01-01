"""Publishers' own shop pages → one book record each: facts and the cover's address (D-077, docs/catalog/editions.md "Publishers' own sites").

    python -m boio_catalog site-books fetch SITE     list pages, then each book page (one reader, 1 request/second or slower; resumable)
    python -m boio_catalog site-books store SITE     the fetched file → raw.record, source 'site_<site>_book'
    python -m boio_catalog site-books plan SITE [--matches CSV] --out FILE    → records for `purok add FILE --tag T`

Facts only: title, people, ISBN, year, pages, language, and where the cover is. Descriptions are not kept: they are
the publisher's text. A site that refuses (403, 429) is left alone: the run stops there.
"""
from __future__ import annotations

import argparse
import csv
import gzip
import hashlib
import html
import io
import json
import os
import re
import time
import unicodedata
import urllib.parse
from collections import Counter, defaultdict
from difflib import SequenceMatcher
from functools import lru_cache
from pathlib import Path

import httpx

from ..db import DATA_DIR, connect, upsert_raw
from ..text import Normalizer, clean, is_bangla, isbn13, same_name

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
    nfc = lambda x: unicodedata.normalize("NFC", x).rstrip(" :ঃ")     # য় is written in two ways
    label, labels = nfc(label), {nfc(x) for x in labels}
    for i in range(start, len(toks) - 1):
        if nfc(toks[i]) == label:
            v = toks[i + 1]
            return None if nfc(v) in labels else v
    return None


def isbn(v: str | None) -> str | None:
    d = re.sub(r"[^0-9Xx]", "", (v or "").translate(_DIGITS)).upper()
    if len(d) == 14 and d.startswith(("978", "979")) and d.endswith("X"):
        d = d[:13]   # "978-984-458-567-6-x"
    return d if len(d) in (10, 13) else None


def year(v: str | None) -> int | None:
    m = re.search(r"(?<!\d)(19[4-9]\d|20[0-3]\d)(?!\d)", (v or "").translate(_DIGITS))
    return int(m.group()) if m else None


def pages(v: str | None) -> int | None:
    m = re.match(r"\s*(\d{1,4})\b", (v or "").translate(_DIGITS))
    return int(m.group(1)) if m and 16 <= int(m.group(1)) <= 5000 else None


def names(v: str | None) -> list[str]:
    return [n for x in re.split(r"\s*(?:,|;|\||/| ও | & | and )\s*", v or "") if (n := clean(x)) and len(n) > 2]


_SAID = re.compile(unicodedata.normalize("NFC", r"[^।|]{0,45}(?:অনুবাদক|অনুবাদ\s*[:ঃ–-]|অনূদিত|ভাষান্তর|রূপান্তর\s*[:ঃ–-]|সম্পাদনা\s*[:ঃ–-]|সম্পাদিত|সম্পাদক|translated by|edited by|translator)[^।|]{0,45}"), re.I)


def said(page: str) -> list[str]:
    """What the page's text says about translator and editor: evidence for a person who settles a credit; not stored."""
    t = " ".join(tokens(page))
    return list(dict.fromkeys(m.group().strip() for m in _SAID.finditer(t)))[:6]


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
    role = lambda r: [clean(t[i - 1]) for i in range(1, len(t) - 1) if t[i] == "(" and t[i + 1].strip() == r]   # "Name ( Editor )"
    ed, tr = role("Editor") or names(g("Editor(s)")), role("Translator") or names(g("Translator(s)"))
    ed, tr = list(dict.fromkeys(ed)), list(dict.fromkeys(tr))
    m = re.search(r"/shop/(97[89]\d{10})-", row["url"])
    return {"authors": [n for n in who if n not in ed and n not in tr], "editors": ed, "translators": tr,
            "publisher": g("Publisher(s)"), "isbn": m.group(1) if m else isbn(g("ISBN")), "year": year(g("First Published")),
            "pages": pages(g("Page Length")), "language": g("Language"), "cover": _og_image(page)}


_OI = {"লেখক", "বিষয়", "বিষয়", "পৃষ্ঠা", "বাঁধাই", "সংস্করণ", "ISBN", "অনুবাদক", "সম্পাদক", "Sold by", "Price"}


def oitijjhya(page: str, row: dict) -> dict:
    t = tokens(page)
    at = next((i for i, x in enumerate(t) if re.match(r"(?:লেখক|অনুবাদক|সম্পাদক)\s*[:ঃ]", x)), len(t))      # the menu has a "লেখক" too
    end = next((i for i in range(at, len(t)) if t[i].startswith(("Sold by", "সংক্ষেপে এই বই"))), len(t))
    num = after(t, "ISBN", _OI, at)
    whole, t = t, t[:end]
    g = lambda k: after(t, k, _OI, at)
    ed, tr = names(g("সম্পাদক")), names(g("অনুবাদক"))
    end = next((i for i, x in enumerate(whole) if x == unicodedata.normalize("NFC", "আলোচনা ও রেটিং")), 0)
    tabs = whole[max(0, end - 3):end]
    if "সম্পাদক" in tabs and "লেখক" not in tabs and not names(g("লেখক")):
        ed = ed or names(row.get("author"))      # the person's tab says editor
    who = names(g("লেখক")) or [n for n in names(row.get("author")) if n not in ed and n not in tr]
    return {"authors": who, "translators": tr, "editors": ed, "translation": "অনুবাদ" in (g("বিষয়") or ""),
            "publisher": "ঐতিহ্য", "isbn": isbn(num), "year": year(g("সংস্করণ")), "pages": pages(g("পৃষ্ঠা")), "cover": _og_image(page)}


_BA = {"প্রকাশক", "ISBN", "১ম প্রকাশ", "পুনর্মুদ্রণ", "প্রচ্ছদশিল্পী", "পৃষ্ঠা সংখ্যা", "আকার", "ভাষা", "সম্পর্কিত বই", "সংস্করণ", "লেখক",
       "সম্পাদক", "অনুবাদক"}


# works no one translates: the shop files their editors under "অনুবাদক"
_EDITED = re.compile(unicodedata.normalize("NFC", r"রচনাবল[িী]|রচনা ?সংগ্রহ|রচনা ?সমগ্র|স্মারক|সংগ্রহমালা|অভিধান|কোষ|সাহিত্যের তালিকা|বাংলা একাডেমি ও "))


# "আহমদ রফিক রচনাবলি (২য় খণ্ড)": the title says whose works they are when the page names only the editor
_WORKS_OF = re.compile(unicodedata.normalize("NFC", r"(.{4,40}?)[\s:-]*(?:রচনাবল[িী]|রচনা ?সংগ্রহ|রচনা ?সমগ্র)"))
_KNOWN_AS = {unicodedata.normalize("NFC", k): v for k, v in {
    "নজরুল": "কাজী নজরুল ইসলাম", "শহীদুল্লাহ": "মুহম্মদ শহীদুল্লাহ", "শহীদুল্লাহ্": "মুহম্মদ শহীদুল্লাহ", "আবু হেনা মোস্তফা": "আবু হেনা মোস্তফা কামাল"}.items()}


def _ba_people(page: str, label: str) -> list[str]:
    """The people in one cell: a comma may stand on a line of its own, and translators are parted only by a wide gap."""
    m = re.search(rf">\s*{label}\s*</th>\s*<td[^>]*>(.*?)</td>", page, re.S)
    v = html.unescape(re.sub(r"<[^>]+>", " ", m.group(1))).strip() if m else ""
    wide = [x for x in re.split(r"\s{2,}", v) if x]
    if "," not in v and len(wide) > 1 and all(len(x.split()) > 1 for x in wide):
        v = ", ".join(wide)
    v = re.sub(r"\b(?:ndc|psc)\b", "", v)   # an officer's letters, cut off by the comma
    v = re.sub(r"^((?:[^\s,]{1,3}\s+){0,2}[^\s,]{1,3})\s*,\s*", r"\1 ", re.sub(r"\s+", " ", v))   # "এস এম , আলী আজম": initials cut from their name
    return names(re.sub(r"^[\s,]+", "", v))


def banglaacademy(page: str, row: dict) -> dict:
    t = tokens(page)
    at = max((i for i, x in enumerate(t) if x == unicodedata.normalize("NFC", "বইয়ের বিবরণ")), default=0)
    end = next((i for i in range(at, len(t)) if t[i] == "সম্পর্কিত বই"), len(t))
    t = t[at:end]
    g = lambda k: after(t, k, _BA)
    m = re.search(r'https://esales\.banglaacademy\.gov\.bd/images/book/(?!thumb|sample)[^"\s]+', page)
    a, tr, ed = (_ba_people(page, k) for k in ("লেখক", "অনুবাদক", "সম্পাদক"))
    title = unicodedata.normalize("NFC", row.get("title") or "")
    if tr and _EDITED.search(title):
        tr, ed = [], [*ed, *(x for x in tr if x not in ed)]
    a = a or names(row.get("author"))
    if not a and (m2 := _WORKS_OF.match(title)):
        a = [_KNOWN_AS.get(m2.group(1).strip(), m2.group(1).strip())]
    return {"authors": a, "translators": tr, "editors": ed,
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


def _anyaprokash_list(get):
    """The shop's product feed: titles and covers, nobody named (so no book is added from it, only matched)."""
    n = 1
    while ps := json.loads(get(f"https://anyaprokash.com/products.json?limit=250&page={n}") or "{}").get("products"):
        for p in ps:
            yield {"url": "https://anyaprokash.com/products/" + p["handle"], "title": clean(re.sub(r"\s*\([A-Za-z0-9 ,.'’:&-]+\)\s*$", "", p["title"])),
                   "cover": (p.get("images") or [{}])[0].get("src")}
        n += 1


def _kathaprokash_list(get):
    """Fetched already for photos and covers (publisher_sites.py): raw.record."""
    for i, b in connect().execute("SELECT source_id, data FROM raw.record WHERE source = 'site_kathaprokash_book'"):
        yield {"url": f"https://kathaprokash.com/book/{i}", "title": clean(b.get("title")), "authors": names(b.get("author_name")), "cover": b.get("cover")}


def _json_pages(get, url: str, pick=lambda d: d):
    """Every page of a JSON list; url has {n}. An empty, broken or repeated page is the end."""
    n, first = 1, None
    while rows := pick(json.loads(get(url.format(n=n)) or "null") or []):
        if not isinstance(rows, list) or rows[0].get("id") == first:
            return
        first = rows[0].get("id")
        yield from rows
        n += 1


def _title(v: str) -> str | None:
    return clean(" ".join(tokens(v or "")))


def _somoy_list(get):
    """The shop's own feed has every fact (1,000 books a page)."""
    for b in _json_pages(get, "https://admin.somoy.com/api/getAllProduct?page={n}", lambda d: d.get("products") if isinstance(d, dict) else None):
        yield {"url": "https://www.somoy.com/product/" + b["slug"], "title": _title(b.get("name")),
               "authors": [n for w in b.get("writerName") or [] for n in names(re.sub(r"\s*\([A-Za-z .,'’-]+\)?\s*$", "", w))],
               "isbn": isbn(b.get("isbn")), "year": year(b.get("publish_date")), "pages": pages(str(b.get("total_page") or "")),
               "publisher": "সময় প্রকাশন", "cover": "https://admin.somoy.com/" + b["image"].lstrip("/") if b.get("image") else None}


def _anindya_list(get):
    """WooCommerce's public product list; authors are categories under one parent, the ISBN is the stock code."""
    api = "https://anindyaprokash.com/wp-json/wc/store/v1/products"
    people = {c["id"] for c in _json_pages(get, api + "/categories?per_page=100&page={n}") if c.get("parent") == 151}
    for b in _json_pages(get, api + "?per_page=100&page={n}"):
        yield {"url": b["permalink"], "title": _title(b.get("name")), "isbn": isbn(b.get("sku")), "publisher": "অনিন্দ্য প্রকাশ",
               "authors": [n for c in b.get("categories") or [] if c["id"] in people for n in names(html.unescape(c["name"]))],
               "cover": (b.get("images") or [{}])[0].get("src")}


def _mowla_list(get):
    api = "https://mowlabrothers.com/wp-json/wp/v2/"
    writer = {t["id"]: _title(t["name"]) for t in _json_pages(get, api + "writer?per_page=100&_fields=id,name&page={n}")}
    house = {t["id"]: _title(t["name"]) for t in _json_pages(get, api + "publisher?per_page=100&_fields=id,name&page={n}")}
    for b in _json_pages(get, api + "product?per_page=100&_fields=id,link,title,writer,publisher&page={n}"):
        yield {"url": b["link"], "title": _title(b["title"]["rendered"]), "authors": [n for i in b.get("writer") or [] for n in names(writer.get(i))],
               "publisher": next((house[i] for i in b.get("publisher") or [] if i in house), None)}


_MO = {"শিরোনাম", "লেখক", "অনুবাদক", "সম্পাদক", "প্রকাশনী", "ISBN", "পৃষ্ঠা", "সংস্করণ", "দেশ", "ভাষা"}


def mowla(page: str, row: dict) -> dict:
    t = tokens(page)
    at = next((i for i, x in enumerate(t) if x == "শিরোনাম"), None)
    g = (lambda k: after(t, k, _MO, at)) if at is not None else (lambda k: None)
    img = _og_image(page)
    return {"authors": row.get("authors") or names(g("লেখক")), "translators": names(g("অনুবাদক")), "editors": names(g("সম্পাদক")),
            "publisher": row.get("publisher") or g("প্রকাশনী"), "isbn": isbn(g("ISBN")), "year": year(g("সংস্করণ")), "pages": pages(g("পৃষ্ঠা")),
            "translation": "/product-category/onubad/" in page, "language": g("ভাষা"), "cover": img if img and "/uploads/" in img and "logo" not in img.lower() else None}


def _utso_list(get):
    base = "https://www.utsoprokashan.com"
    for b in json.loads(get(base + "/utso-admin/api/products.php") or "[]"):
        yield {"url": f"{base}/book/{b['id']}", "title": _title(b.get("title")), "authors": names((b.get("author") or "").replace("/", ", ")),
               "isbn": isbn(b.get("isbn")), "year": year(str(b.get("year") or "")), "pages": pages(str(b.get("pages") or "")),
               "language": b.get("language"), "publisher": clean(b.get("publisherName")), "cover": base + b["coverImage"] if (b.get("coverImage") or "").startswith("/") else None}   # a full address there is Rokomari's picture


def _woo_list(base: str):
    def lister(get):
        for b in _json_pages(get, base + "/wp-json/wc/store/v1/products?per_page=100&page={n}"):
            y = next((t["name"] for a in b.get("attributes") or [] if a.get("name") == "Published Year" for t in a.get("terms") or []), None)
            yield {"url": b["permalink"], "title": _title(b.get("name")), "year": year(y), "cover": (b.get("images") or [{}])[0].get("src")}
    return lister


_SH = {"Title", "Language", "Number of pages", "Edition", "ISBN", "Country", "Category", "Author", "Publisher"}


def shahitya(page: str, row: dict) -> dict:
    t = tokens(page)
    at = max((i for i, x in enumerate(t) if x == "Book information"), default=0)
    g = lambda k: after(t, k, _SH, at)
    who = re.findall(r'href="[^"]*/authors/[^"/]+/?"[^>]*>(.*?)</a>', page.split("Book information")[0], re.S)
    return {"authors": list(dict.fromkeys(n for w in who for n in names(_title(w)))), "publisher": "সাহিত্য প্রকাশ", "isbn": isbn(g("ISBN")),
            "year": year(g("Edition")), "pages": pages(g("Number of pages")), "language": g("Language")}


def anupranon(page: str, row: dict) -> dict:
    t = tokens(page)
    g = lambda k: next((x[len(k):].strip() or (t[i + 1] if i + 1 < len(t) else None) for i, x in enumerate(t) if x.startswith(k)), None)
    who = names(g("Author:"))
    return {"authors": who, "title": re.sub(r"\s+[–—]\s+[^–—]+$", "", row["title"]) if who else row["title"], "publisher": "অনুপ্রাণন প্রকাশন",
            "isbn": isbn(g("ISBN:")), "year": year(g("Publish Date:")) or row.get("year")}


def _sitemap(url: str, link: str):
    """Book pages from a sitemap: the title comes from the page."""
    def lister(get):
        for u in re.findall(r"<loc>\s*(.*?)\s*</loc>", get(url)):
            if re.match(link, u):
                yield {"url": html.unescape(u), "title": "?"}
    return lister


def adarsha(page: str, row: dict) -> dict:
    for x in re.findall(r'<script[^>]*ld\+json[^>]*>(.*?)</script>', page, re.S):
        try:
            d = json.loads(x)
        except ValueError:
            continue
        for b in d if isinstance(d, list) else d.get("@graph") or [d]:
            kind = b.get("@type") if isinstance(b, dict) else None
            if kind == "Book" or isinstance(kind, list) and "Book" in kind:
                who, img = b.get("author") or [], b.get("image")
                t = tokens(page)
                at = next((i for i, x in enumerate(t) if unicodedata.normalize("NFC", x) == unicodedata.normalize("NFC", "বইয়ের তথ্য")), len(t))
                return {"title": _title(b.get("name")), "authors": [n for a in (who if isinstance(who, list) else [who]) for n in names(a.get("name"))],
                        "translators": names(after(t, "অনুবাদক", {"বিষয়"}, at)), "editors": names(after(t, "সম্পাদক", {"বিষয়"}, at)),
                        "publisher": "আদর্শ", "isbn": isbn(b.get("isbn")), "year": year(str(b.get("datePublished") or "")),
                        "pages": pages(str(b.get("numberOfPages") or "")), "language": b.get("inLanguage"), "cover": img[0] if isinstance(img, list) and img else img}
    return {"title": None}   # not a book's page


def guardian(page: str, row: dict) -> dict:
    m = re.search(r'<script id="ng-state"[^>]*>(.*?)</script>', page, re.S)
    slug = ident_of(row["url"])
    for v in (json.loads(m.group(1)) if m else {}).values():
        b = (v.get("b") or {}).get("data") if isinstance(v, dict) and isinstance(v.get("b"), dict) else None
        if isinstance(b, dict) and b.get("slug") == slug:
            return {"title": _title(b.get("name")), "authors": [n for a in b.get("author") or [] for n in names(a.get("name"))],
                    "translators": [n for a in b.get("translatorName") or [] for n in names(a)], "publisher": clean((b.get("publisher") or {}).get("name")),
                    "isbn": isbn(b.get("isbn")), "year": year(b.get("publishedDate")), "pages": pages(str(b.get("totalPages") or "")),
                    "language": b.get("language"), "cover": (b.get("images") or [None])[0]}
    return {"title": None}


def _adorn_list(get):
    seen, n = set(), 1
    while True:
        new = 0
        for b in get(f"https://adornbooks.com/books/?page={n}").split('class="book-item"')[1:]:
            m = re.search(r'class="title"><a href="(/books/\d+/[^"]*)"[^>]*>(.*?)</a>', b, re.S)
            img = re.search(r'<img\s+src="([^"]+/covers/[^"]+)"', b)
            if m and m.group(1) not in seen:
                seen.add(m.group(1))
                new += 1
                yield {"url": "https://adornbooks.com" + m.group(1), "title": _title(m.group(2)), "cover": img.group(1) if img else None,
                       "authors": [x for w in re.findall(r'class="name">(.*?)</span>', b, re.S) for x in names(_title(w))]}
        if not new:
            return
        n += 1


_AD = {"Format", "Year", "Language", "ISBN", "Edition", "Pages", "Country", "Publisher"}


def adorn(page: str, row: dict) -> dict:
    t = tokens(page)
    at = next((i for i, x in enumerate(t) if x == "Format"), 0)
    g = lambda k: after(t, k, _AD, at)
    # "Ahmad Didat / আহমদ দীদাত": the person's box has the name in Bangla; "(Translator)" stands after the name at the top
    bn = {m.group(1): m.group(2) for x in t if (m := re.match(r"([A-Za-z][^/ঀ-৿]{2,60}?) / ([ঀ-৿][ঀ-৿ .()’'-]{2,60})$", x))}
    role = {t[i - 1]: x for i, x in enumerate(t[:at]) if i and x in ("(Translator)", "(Editor)")}
    who = [n for n in row.get("authors") or []]
    bangla_book = is_bangla(row.get("title"))
    pick = lambda want: [bn.get(n, n) if bangla_book else n for n in who if role.get(n) == want]
    return {"authors": pick(None), "translators": pick("(Translator)"), "editors": pick("(Editor)"),
            "publisher": "অ্যাডর্ন পাবলিকেশন", "isbn": isbn(g("ISBN")), "year": year(g("Year")), "pages": pages(g("Pages")), "language": g("Language")}


def _gyankosh_list(get):
    base = "https://gyankoshprokashoni.com/"
    for c in dict.fromkeys(re.findall(r'href="(?:https://gyankoshprokashoni\.com/)?(category/[^"#?]+)"', get(base + "categories"))):
        for b in get(base + c).split('class="card product-item')[1:]:
            m = re.search(r'href="(?:https://gyankoshprokashoni\.com/)?(book/[^"]+)"[^>]*>\s*([^<]+?)\s*</a>', b)
            img = re.search(r'src="(?:https://gyankoshprokashoni\.com/)?/?([^"]*images/books/[^"]+)"', b)
            if m:
                yield {"url": base + m.group(1), "title": _title(m.group(2)), "cover": base + img.group(1) if img else None,
                       "authors": [x for w in re.findall(r'href="[^"]*writer/[^"]*"[^>]*>(.*?)</a>', b, re.S) for x in names(_title(w))]}


_GY = {"1st Edition", "Page Number", "Langauge", "ISBN", "Specification", "About Author"}


def gyankosh(page: str, row: dict) -> dict:
    t = tokens(page)
    at = next((i for i, x in enumerate(t) if x == "Specification"), 0)
    g = lambda k: after(t, k, _GY, at)
    return {"publisher": "জ্ঞানকোষ প্রকাশনী", "isbn": isbn(g("ISBN")), "year": year(g("1st Edition")), "pages": pages(g("Page Number")), "language": g("Langauge"),
            "translators": names(after(t, "অনুবাদক", {"বিষয়"})), "editors": names(after(t, "সম্পাদক", {"বিষয়"}))}


def _flight(page: str) -> str:
    """The data a Next.js page carries for its own scripts, joined."""
    return "".join(json.loads(f'"{x}"') for x in re.findall(r'self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)', page))


def _ittadi_list(get):
    """One page holds the whole shop: titles, people and covers. ISBN and year are shown only by the site's scripts."""
    data, read = _flight(get("https://www.ittadibooks.com/ittadi-books")), json.JSONDecoder()
    one = re.compile(r"^([^/]*[\u0980-\u09ff][^/]*?)\s*/\s*[A-Za-z][^/]*$")   # "আইয়ুব হোসেন / Ayub Hossain" is one person
    who = lambda ps: [n for p in ps or [] for n in names(one.sub(r"\1", p.get("name") or ""))]
    for m in re.finditer(r'\{"_id":"\w+","bookId"', data):
        b = read.raw_decode(data, m.start())[0]
        t, sub = b["title"], b["title"].get("subtitle") or {}
        title, more = t.get("bn") or t.get("en"), sub.get("bn") or sub.get("en")
        yield {"url": "https://www.ittadibooks.com/bn/book/" + b["_id"], "title": _title(f"{title} : {more}" if title and more else title),
               "authors": who(b.get("authors")), "translators": who(b.get("translators")), "editors": who(b.get("editors")),
               "publisher": clean(b.get("publisher")), "language": "English" if "english" in (b.get("language") or "").lower() else None,
               "cover": (b.get("cover") or {}).get("url")}


def _annesha_list(get):
    seen, n = set(), 1
    while True:
        new = 0
        for b in get(f"https://annesha.com.bd/book-shop?page={n}").split("book-card")[1:]:
            m = re.search(r'href="(https://annesha\.com\.bd/book-details/[^"]+)"', b)
            t, w, h = (re.search(rf'<{tag} class="{c}">(.*?)</{tag}>', b, re.S) for tag, c in (("b", "book_name"), ("span", "text-success"), ("span", "text-secondary")))
            if m and t and m.group(1) not in seen:
                seen.add(m.group(1))
                new += 1
                yield {"url": m.group(1), "title": _title(t.group(1)), "authors": names(_title(w.group(1))) if w else [], "publisher": _title(h.group(1)) if h else None}
        if not new:
            return
        n += 1


def annesha(page: str, row: dict) -> dict:
    t = tokens(page)
    g = lambda k: next((x.partition(":")[2] for x in t if re.match(rf"{k}\s*:", x)), None)
    img = re.search(r'<img src="([^"]+/images/book/[^"]+)"[^>]*book-detail"', page)
    return {"isbn": isbn(g("ISBN")), "year": year(g("Published Year/Edition")), "pages": pages(g("Pages")), "language": g("Language"),
            "cover": img.group(1).strip() if img else None}


def _jhingephul_list(get):
    """Titles only: the shop's pictures are Rokomari's, watermark and all (14 of 15 looked at, 2026-12-23), not the publisher's own."""
    base, seen, n = "https://jhingephul.com", set(), 1
    while True:
        new = 0
        for b in get(f"{base}/books?page={n}").split('data-product-card="true"')[1:]:
            m = re.search(r'href="(/products/[^"]+)"[^>]*>([^<]+)</a>', b)
            if m and m.group(1) not in seen:
                seen.add(m.group(1))
                new += 1
                yield {"url": base + m.group(1), "title": _title(m.group(2))}
        if not new:
            return
        n += 1


_JH = {"লেখক:", "অনুবাদক:", "সম্পাদক:", "বিষয়:", "পৃষ্ঠা", "আইএসবিএন", "ওজন", "প্রকাশকাল", "সংস্করণ", "ভাষা", "প্রকাশক", "বাঁধাই"}


def jhingephul(page: str, row: dict) -> dict:
    t = tokens(page)
    t = t[:next((i for i, x in enumerate(t) if x == unicodedata.normalize("NFC", "বইটি সম্পর্কে")), len(t))]
    at = next((i for i, x in enumerate(t) if x in ("লেখক:", "অনুবাদক:", "সম্পাদক:")), len(t))   # the menu has a "লেখক" too, without the colon
    g = lambda k: after(t, k, _JH, at)
    return {"authors": names(g("লেখক:")), "translators": names(g("অনুবাদক:")), "editors": names(g("সম্পাদক:")), "publisher": "ঝিঙেফুল",
            "isbn": isbn(g("আইএসবিএন")), "year": year(g("প্রকাশকাল") or g("সংস্করণ")), "pages": pages(g("পৃষ্ঠা")), "language": g("ভাষা")}


def _attributes(b: dict) -> dict[str, str]:
    """A WooCommerce book's own fields: name → value."""
    return {html.unescape(a["name"]).strip(): ", ".join(html.unescape(t["name"]) for t in a.get("terms") or []) for a in b.get("attributes") or []}


def _cover(b: dict) -> str | None:
    return next((i["src"] for i in b.get("images") or [] if "placeholder" not in i["src"]), None)


def _afsar_list(get):
    for b in _json_pages(get, "https://afsarbrothers.com/wp-json/wc/store/v1/products?per_page=100&page={n}"):
        a = _attributes(b)
        yield {"url": b["permalink"], "title": _title(b.get("name")), "authors": names(a.get("Author")), "publisher": "আফসার ব্রাদার্স",
               "translators": names(a.get("Translator") or a.get("Translator Name") or a.get("অনুবাদক")), "isbn": isbn(a.get("ISBN")),
               "year": year(a.get("Release Date")), "pages": pages(a.get("Page Number")), "language": a.get("Language"), "cover": _cover(b)}


def _jonaki_list(get):
    for b in _json_pages(get, "https://jonakiprokashoni.com/wp-json/wc/store/v1/products?per_page=100&page={n}"):
        a = _attributes(b)      # "লেখক" holds the translator too: people are only compared, a new book needs a person to settle it
        yield {"url": b["permalink"], "title": _title(b.get("name")), "authors": names(a.get("লেখক")), "pages": pages(a.get("পৃষ্ঠা")),
               "publisher": "জোনাকী প্রকাশনী", "translation": any("অনূদিত" in c["name"] for c in b.get("categories") or []), "cover": _cover(b)}


def studentways(page: str, row: dict) -> dict:
    t = tokens(page)
    labels = [unicodedata.normalize("NFC", k) for k in ("লেখক", "অনুবাদক", "অনুবাদ", "সম্পাদক", "সম্পাদনা", "প্রকাশনী", "প্রকাশক", "ISBN", "আইএসবিএন", "প্রকাশকাল", "সংস্করণ", "পৃষ্ঠা", "বিষয়")]
    told = {}   # "লেখক : ক খান" in one piece, or the name in the next
    for x, then in zip(t, [*t[1:], ""]):
        m = re.match(r"(\S+)\s*[:ঃ]\s*(.*)$", x)
        if m and m.group(1) in labels:
            told.setdefault(m.group(1), m.group(2) or then)
    g = lambda *ks: next((told[k] for k in map(lambda k: unicodedata.normalize("NFC", k), ks) if k in told), None)
    return {"authors": names(g("লেখক")), "translators": names(g("অনুবাদক", "অনুবাদ")), "editors": names(g("সম্পাদক", "সম্পাদনা")),
            "publisher": "স্টুডেন্ট ওয়েজ", "isbn": isbn(g("ISBN", "আইএসবিএন")), "year": year(g("প্রকাশকাল", "সংস্করণ")), "pages": pages(g("পৃষ্ঠা"))}


def _appl_list(get):
    base, seen = "https://applbooks.com/", set()
    for c in dict.fromkeys(re.findall(r"bookcat\.php\?id=\d+", get(base))):
        for b in get(base + c).split('class="shop-box-items')[1:]:
            m = re.search(r'<h3><a href="(book-details\.php\?id=\d+)">(.*?)</a>', b, re.S)
            img, w = re.search(r'<img src="(upload/[^"]+)"', b), re.search(r'price-list">\s*<li>(.*?)</li>', b, re.S)
            if m and m.group(1) not in seen:
                seen.add(m.group(1))
                yield {"url": base + m.group(1), "title": _title(m.group(2)), "authors": names(_title(w.group(1))) if w else [], "cover": base + img.group(1) if img else None}


def appl(page: str, row: dict) -> dict:
    g = lambda k: next((_title(v) for v in re.findall(rf"<span>{k}:</span>(.*?)</li>", page, re.S)), None)
    return {"publisher": "একাডেমিক প্রেস এন্ড পাবলিশার্স লাইব্রেরি (এপিপিএল)", "isbn": isbn(g("ISBN")), "year": year(g("Year of Publication"))}


def _abosar_list(get):
    base, seen = "https://abosar.com/front/", set()
    for c in dict.fromkeys(re.findall(r"/front/((?:childcat|category)details/\d+)", get(base + "sitemap"))):
        for m in re.finditer(r'href="(https://abosar\.com/front/details/\d+)">(.*?)</a>', get(base + c), re.S):
            if m.group(1) not in seen:
                seen.add(m.group(1))
                t = re.search(r'books_headline">(.*?)</div>', m.group(2), re.S)
                yield {"url": m.group(1), "title": _title(t.group(1)) if t else None}


def abosar(page: str, row: dict) -> dict:
    t = tokens(page.split("Book Details")[0])
    g = lambda k: next((x.partition(":")[2] for x in t if re.match(rf"{k}\s*:", x)), None)
    img = re.search(r'src="(https://abosar\.com/uploads/book/[^"]+)"', page)
    return {"authors": names(g("Author Name")), "publisher": "অবসর প্রকাশনা সংস্থা", "isbn": isbn(g("ISBN Code")),
            "cover": urllib.parse.quote(img.group(1), safe=":/%") if img else None}


def _patrabharati_list(get):
    x = get("https://www.patrabharati.com/store-products-sitemap.xml")
    for u in re.findall(r"<loc>\s*([^<]*/product-page/[^<]+?)\s*</loc>", x):
        yield {"url": html.unescape(u), "title": "?"}


def patrabharati(page: str, row: dict) -> dict:
    """The page names nobody in a field of its own and gives titles in English letters: its books are matched by ISBN alone."""
    for x in re.findall(r"<script[^>]*ld\+json[^>]*>(.*?)</script>", page, re.S):
        try:
            d = json.loads(x)
        except ValueError:
            continue
        if isinstance(d, dict) and d.get("@type") == "Product" and isinstance(d.get("image"), str):
            return {"title": _title(d.get("name")), "isbn": isbn(d.get("isbn")), "publisher": "পত্রভারতী", "cover": d["image"]}
    m = re.search(r'"title":"ISBN","description":"((?:[^"\\]|\\.)*)"', page)
    n = re.search(r"97[89][\d -]{10,14}", m.group(1)) if m else None
    t = re.search(r'<meta property="og:title" content="([^"]*)"', page)
    return {"title": _title(t.group(1).split("|")[0]) if t else None, "isbn": isbn(n.group()) if n else None, "publisher": "পত্রভারতী", "cover": _og_image(page)}


# a None reader: the list already has everything
# site → (list, book page reader, the publisher's names in the catalog: the first is written on new books, imprints after it)
SITES = {
    "banglaacademy": (_banglaacademy_list, banglaacademy, ["বাংলা একাডেমি"]),
    "prothoma": (lambda get: _odoo(get, "https://www.prothoma.com", "/shop/category/prothoma-prokashon-124708",
                                   r'itemprop="name" href="(/shop/[^"?]*)[^"]*" content="([^"]*)"'), prothoma, ["প্রথমা প্রকাশন", "প্র প্রকাশন"]),
    "upl": (lambda get: _odoo(get, "https://uplbooks.com", "/shop",
                              r'<a class="tp-link-dark[^>]*?href="(/shop/[^"?]*)[^"]*" content="([^"]*)"'), upl,
            ["দি ইউনিভার্সিটি প্রেস লিমিটেড(ইউ পি এল)", "UPL"]),
    "oitijjhya": (_oitijjhya_list, oitijjhya, ["ঐতিহ্য"]),
    "anyaprokash": (_anyaprokash_list, None, ["অন্যপ্রকাশ"]),
    "somoy": (_somoy_list, None, ["সময় প্রকাশন", "Somoy Prokashon"]),
    "anindya": (_anindya_list, None, ["অনিন্দ্য প্রকাশ", "Anindya Prokash"]),
    "mowla": (_mowla_list, mowla, ["মাওলা ব্রাদার্স", "Maula Brothers"]),
    "utso": (_utso_list, None, ["উৎস প্রকাশন", "Uttso Prokashon"]),
    "shahitya": (_woo_list("https://shahityaprakash.com.bd"), shahitya, ["সাহিত্য প্রকাশ", "Shahitya Prakash"]),
    "anupranon": (_woo_list("https://anupranon.com"), anupranon, ["অনুপ্রাণন প্রকাশন", "Anupranon Prokashon"]),
    "adarsha": (_sitemap("https://adarsha.bd/sitemap.xml", r"https://adarsha\.bd/(?=[a-z]*\d)[0-9a-z]{6}/[^/]+$"), adarsha, ["আদর্শ", "Adorsho"]),
    "adorn": (_adorn_list, adorn, ["অ্যাডর্ন পাবলিকেশন", "Adorn Publication", "Adorn Books For Children (ABC)"]),
    "gyankosh": (_gyankosh_list, gyankosh, ["জ্ঞানকোষ প্রকাশনী", "Gyankosh Prokashony"]),
    "guardian": (_sitemap("https://www.guardianpubs.com/sitemap.xml", r"https://www\.guardianpubs\.com/product-details/"), guardian, ["গার্ডিয়ান পাবলিকেশনস", "Guardian Publications"]),
    "ittadi": (_ittadi_list, None, ["ইত্যাদি গ্রন্থ প্রকাশ", "Ittadi Grantho Prokash"]),
    "annesha": (_annesha_list, annesha, ["অন্বেষা প্রকাশন", "Annesha Prokashon"]),
    "jhingephul": (_jhingephul_list, jhingephul, ["ঝিঙেফুল", "JHINGEPHUL"]),
    "afsar": (_afsar_list, None, ["আফসার ব্রাদার্স", "Afsar Brothers"]),
    "jonaki": (_jonaki_list, None, ["জোনাকী প্রকাশনী", "Jonaki Prokashoni"]),
    "studentways": (_woo_list("https://studentways.com.bd"), studentways, ["স্টুডেন্ট ওয়েজ", "STUDENT WAYS"]),
    "appl": (_appl_list, appl, ["একাডেমিক প্রেস এন্ড পাবলিশার্স লাইব্রেরি (এপিপিএল)"]),
    "abosar": (_abosar_list, abosar, ["অবসর প্রকাশনা সংস্থা", "Abosar Prokashana Sangstha"]),
    "patrabharati": (_patrabharati_list, patrabharati, ["পত্রভারতী", "Patrabharati"]),
    "kathaprokash": (_kathaprokash_list, None, ["কথাপ্রকাশ", "Kathaprokash", "শৈশব প্রকাশ"]),
}


PAUSE = {"prothoma": 5.0, "anyaprokash": 10.0, "afsar": 20.0}   # seconds between requests (else 1): the first two answered 429 to a faster reader, Afsar asks for 20


def _getter(client: httpx.Client, pause: float):
    def get(url: str) -> str:
        for attempt in range(3):
            try:
                r = client.get(url)
            except httpx.HTTPError:
                time.sleep(10 * (attempt + 1))
                continue
            time.sleep(pause)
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


def books(site: str) -> list[dict]:
    """The books read so far, one per page."""
    return list({r["url"]: r for r in _read(OUT / f"{site}.jsonl")}.values())


def fetch(site: str, limit: int | None = None) -> None:
    lister, reader, _ = SITES[site]
    OUT.mkdir(parents=True, exist_ok=True)
    lst, out = OUT / f"{site}.list.jsonl", OUT / f"{site}.jsonl"
    with httpx.Client(headers={"User-Agent": USER_AGENT}, timeout=60, follow_redirects=True) as client:
        get = _getter(client, PAUSE.get(site, 1.0))
        if not lst.exists():
            rows = {r["url"]: r for r in lister(get) if r["title"]}
            lst.write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows.values()), encoding="utf-8")
        if reader is None:
            out.write_text(lst.read_text(encoding="utf-8"), encoding="utf-8")
            print(f"{site}: done, {len(books(site))} books", flush=True)
            return
        done = {r["url"] for r in books(site)}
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
    print(f"{site}: done, {len(books(site))} books", flush=True)


def ident_of(url: str) -> str:
    """A page's own name on its site: the last part of its address, with the book's number where the site puts that before
    a name several books share (adarsha.bd/16csf4/boi, adornbooks.com/books/722/None/). A script that shows every book
    (applbooks.com/book-details.php?id=12) is told apart by its query."""
    u = urllib.parse.urlsplit(url)
    parts = urllib.parse.unquote(u.path).strip("/").split("/")
    if parts[-1].endswith(".php") and u.query:
        return "-".join([parts[-1].removesuffix(".php"), *(v for _, v in urllib.parse.parse_qsl(u.query))])
    return "-".join(parts[-2:]) if u.netloc in ("adarsha.bd", "adornbooks.com") else parts[-1]


def store(conn, site: str) -> tuple[int, int]:
    rows = {}
    for r in books(site):
        rows[ident_of(r["url"])] = {k: v for k, v in r.items() if v not in (None, [], "")}
    res = upsert_raw(conn, f"site_{site}_book", list(rows.items()))
    conn.commit()
    return res


# ───────────── plan: site books → purok records ─────────────

SCHEME = {"nanl": "nanl", "rokomari_id": "rokomari", "ol_edition": "ol_edition"}   # catalog.identifier → raw source
# shops that sell other houses' books too: how the page names its own
MIXED = {"upl": r"the university press", "mowla": "মাওলা", "utso": "উৎস", "guardian": unicodedata.normalize("NFC", "গার্ডিয়ান"),
         "ittadi": unicodedata.normalize("NFC", "ইত্যাদি"), "annesha": unicodedata.normalize("NFC", "অন্বেষা")}
SMALL = {"abosar", "appl"}   # pictures under 180 px wide, smaller than the copy we show: only for an edition without a cover
PACKAGE = re.compile(r"(?:সিরিজ|খণ্ড|পর্ব)?\s*[(-]?\s*[০-৯\d]{1,2}\s*(?:-|–|থেকে)\s*[০-৯\d]{1,2}\s*(?:খণ্ড|সিরিজ|একত্রে)|(?:সিরিজ|খণ্ড)\s*[০-৯\d]{1,2}\s*[-–]\s*[০-৯\d]{1,2}\)?$|(?:বর্ষ|মাসিক|ত্রৈমাসিক).*সংখ্যা|box ?set|প্যাকেজ|প্যাক\b|কম্বো|combo|package|গিফট|gift|সেট\)?$|নোটবুক|ক্যালেন্ডার", re.I)
SURE = re.compile(r"isbn|title\+author")   # how a match list says it matched; the rest needs the author to agree


ORDINAL = {w: n for n, ws in enumerate(("প্রথম first", "দ্বিতীয় second", "তৃতীয় third", "চতুর্থ fourth", "পঞ্চম fifth", "ষষ্ঠ sixth", "সপ্তম seventh",
                                        "অষ্টম eighth", "নবম ninth", "দশম tenth"), 1) for w in unicodedata.normalize("NFC", ws).split()}


def volumes(title: str) -> list[int]:
    """The volume or part numbers in a title, in figures or words; years are not among them."""
    t = unicodedata.normalize("NFC", title).translate(_DIGITS).lower()
    return sorted([int(x) for x in re.findall(r"\d+", t) if len(x) < 4] + [n for w, n in ORDINAL.items() if w in t.split() or f"({w}" in t])


_VOLUME = re.compile(unicodedata.normalize("NFC", r"\b(\d{1,3})(?:য়|ম|র্থ|ষ্ঠ|শ|st|nd|rd|th)?(?:\s+(?:খণ্ড|খন্ড|ভাগ|পর্ব|part|volume|vol))?(?!\S)"))


def _flat(t: str) -> str:
    t = unicodedata.normalize("NFC", t).translate(_DIGITS).lower()
    t = " ".join(str(ORDINAL.get(w, w)) for w in re.split(r"[\s()\[\],-]+", t))   # "দ্বিতীয় খণ্ড", "২য় খণ্ড" and "-২" are one thing
    t = re.sub(_VOLUME, r"\1", t)
    return re.sub(r"[^\w\u0980-\u09ff]", "", t)


def _year_at_end(title: str) -> str | None:
    """An annual's year ("একুশের প্রবন্ধ ২০২২"): the last word, no range."""
    m = re.search(r"(?<![\d–-])(1[4-9]\d\d|20\d\d)\W*$", unicodedata.normalize("NFC", title).translate(_DIGITS))
    return m.group(1) if m else None


@lru_cache(maxsize=100_000)
def _forms(title: str) -> tuple:
    """(volume numbers, compared form, that form without its subtitle, main part, subtitle, a set?)"""
    x = re.sub(r"\((?![^)]*(?:খণ্ড|খন্ড|ভাগ|পর্ব))(?!\s*[০-৯\d]+\s*\))[^)]*\)?", " ", title)   # a series note in brackets
    main, colon, sub = x.partition(":")
    return volumes(x), _flat(x), _flat(re.sub(r"\s*[:;].*$", "", x)), _flat(main), _flat(sub) if colon else None, bool(re.search(r"একত্রে|সেট", title))


def near(a: str, b: str) -> float:
    """How surely two titles by one author are one book: 1 the same but for a subtitle, a series note in brackets or
    spelling; between 0.85 and 0.9 a person should look; 0 other volumes or other books."""
    ya, yb = _year_at_end(a), _year_at_end(b)
    if ya and yb and ya != yb:
        return 0
    va, fx, cx, ma, sa, seta = _forms(a)
    vb, fy, cy, mb, sb, setb = _forms(b)
    if va != vb or seta or setb or min(len(fx), len(fy)) < 4:
        return 0
    if sa is not None and sb is not None and ma == mb and SequenceMatcher(None, sa, sb).ratio() < 0.8:
        return 0   # two parts of one line of books
    if fx == fy or (cx == fy or fx == cy) and min(len(fx), len(fy)) >= 6:
        return 1
    if 2 * min(len(fx), len(fy)) < 0.85 * (len(fx) + len(fy)):
        return 0
    m = SequenceMatcher(None, fx, fy)
    q = m.ratio() if m.quick_ratio() >= 0.85 else 0
    return 1 if q >= 0.9 and min(len(fx), len(fy)) >= 8 else q if q >= 0.85 else 0


FIXABLE = ("title", "authors", "translators", "editors", "publisher", "cover")


def bangla(v: str) -> bool:
    return bool(re.search(r"[\u0980-\u09ff]", v or ""))


def similar(k: str, others: set[str]) -> bool:
    """One title within the other, or nearly the same letters."""
    return any(k in o or o in k or SequenceMatcher(None, k, o).ratio() >= 0.6 for o in others if o)


GENERIC = re.compile(r"^(?:(?:শ্রেষ্ঠ|নির্বাচিত|সেরা|প্রিয়|প্রিয়|কিশোর|শিশু|প্রেমের|ছোট|গল্প|গল্পসমগ্র|ছোটগল্প|উপন্যাস|উপন্যাসসমগ্র|কবিতা|কবিতাসমগ্র|প্রবন্ধ|নাটক|"
                     r"রচনা|রচনাবলি|রচনাবলী|সমগ্র|সংগ্রহ|সংকলন|কাব্য|কাব্যসমগ্র|আত্মজীবনী|[০-৯0-9]+|selected|collected|poems|stories|works)\s*)+$", re.I)


def plan(conn, site: str, matches: dict[str, dict], fixes: dict[str, dict] | None = None) -> tuple[list[dict], Counter, list[tuple], list[dict]]:
    """One purok record per book of the site: joined to the edition we hold (it fills blanks and brings the cover),
    or a book of its own. matches: page url → {"status", "work_id", "type", "match_method"} from a comparison.
    fixes: page url → what a person settled: right names or title, "work" (the work it is), "new": true, "skip": why, or "hold": why it waits for review.
    Returns (records, counts, pairs to look at, books nobody settled yet: they wait for review and are not listed)."""
    fixes = fixes or {}
    norm, tkey = Normalizer(conn), Normalizer(conn, "catalog.title_key")
    pubs = [i for (i,) in conn.execute("SELECT id FROM catalog.publisher WHERE name_bn = ANY(%s) OR name_en = ANY(%s)", (SITES[site][2],) * 2)]
    rows = [{**tidy(b), **{k: v for k, v in fixes.get(b["url"], {}).items() if k in FIXABLE}} for b in books(site) if b.get("title")]
    tkey.prime([b["title"] for b in rows])
    norm.prime([n for b in rows for f in ("authors", "translators", "editors") for n in b.get(f) or []])
    latin = {n for b in rows if bangla(b["title"]) for f in FIXABLE[1:4] for n in b.get(f) or [] if not bangla(n)}
    if latin:
        known = defaultdict(set)
        keys = {norm(n) for n in latin}
        for bn, rom in conn.execute("""SELECT p.name_bn, p.name_rom FROM catalog.person p WHERE p.name_bn IS NOT NULL
                AND catalog.norm(p.name_rom) = ANY(%s) AND EXISTS (SELECT 1 FROM catalog.contribution c WHERE c.person_id = p.id)""", (list(keys),)):
            known[norm(rom)].add(bn)
        for b in rows:
            if bangla(b["title"]):
                for f in FIXABLE[1:4]:
                    b[f] = [next(iter(known[norm(n)])) if n in latin and len(known[norm(n)]) == 1 else n for n in b.get(f) or []]
    eds, who, idents = defaultdict(list), defaultdict(set), defaultdict(list)
    for w, e, i, y, t, own in conn.execute("""SELECT e.work_id::text, e.id::text, e.isbn13, e.pub_year, e.title, e.publisher_id = ANY(%s)
            FROM catalog.edition e WHERE e.publisher_id = ANY(%s) OR e.isbn13 = ANY(%s) OR e.work_id = ANY(%s::uuid[])""",
            (pubs, pubs, [x for b in rows if (x := isbn13(b.get("isbn")))], [m["work_id"] for m in matches.values() if m.get("work_id")] + [f["work"] for f in fixes.values() if f.get("work")])):
        eds[w].append((e, i, int(y) if y else None, t, own))
    roles = defaultdict(lambda: {"authors": [], "translators": [], "editors": []})
    for w, bn, rom, role in conn.execute("""SELECT DISTINCT e.work_id::text, p.name_bn, p.name_rom, c.role FROM catalog.edition e
            JOIN catalog.contribution c ON c.edition_id = e.id JOIN catalog.person p ON p.id = c.person_id WHERE e.work_id = ANY(%s::uuid[])""", (list(eds),)):
        who[w] |= {n for n in (bn, rom) if n}
        if role + "s" in roles[w]:
            roles[w][role + "s"].append(bn or rom)
    for e, sch, v in conn.execute("""SELECT entity_id::text, scheme, value FROM catalog.identifier WHERE entity_type = 'edition'
            AND scheme = ANY(%s) AND entity_id = ANY(%s::uuid[])""", (list(SCHEME), [x[0] for v in eds.values() for x in v])):
        idents[e].append(f"{SCHEME[sch]}:{v}")
    covered = {e for (e,) in conn.execute("SELECT DISTINCT edition_id::text FROM catalog.cover WHERE source <> 'publisher' AND edition_id = ANY(%s::uuid[])",
                                          ([x[0] for v in eds.values() for x in v],))} if site in SMALL else set()
    norm.prime([n for v in who.values() for n in v])
    tkey.prime([x[3] for v in eds.values() for x in v])
    by_isbn = {x[1]: w for w, v in eds.items() for x in v if x[1]}
    by_title = defaultdict(set)
    for w, v in eds.items():
        for x in v:
            if x[4]:
                by_title[tkey(x[3])].add(w)
    own = list(dict.fromkeys((x[3], w) for w, v in eds.items() for x in v if x[4] and x[3]))
    out, st, look, seen, wait = [], Counter(), [], set(), []

    def review(b, why, w=None):
        st["review: " + why] += 1
        wait.append({"site": site, "url": b["url"], "why": why, **{f: b[f] for f in (*FIXABLE[:-1], "isbn", "year") if b.get(f)},
                     "ours": [{"work": x, "title": eds[x][0][3], "who": sorted(who[x])[:4], "year": eds[x][0][2], "isbn": eds[x][0][1]} for x in ([w] if w else [])]})
    used = Counter(x for b in rows if (x := isbn13(b.get("isbn"))))
    pictures = Counter(b["cover"] for b in rows if b.get("cover"))   # one picture on two books: "no cover", or another book's
    blocks = defaultdict(Counter)   # ISBN block → whose books carry it
    if site in MIXED:
        for i, mine in conn.execute("SELECT isbn13, coalesce(publisher_id = ANY(%s), false) FROM catalog.edition WHERE isbn13 LIKE '978984%%'", (pubs,)):
            for n in (9, 10, 11):
                blocks[i[:n]][mine] += 1

    def block_owner(i: str) -> bool:
        """The number is from a block that only this publisher uses."""
        return any(blocks[i[:n]][True] >= 3 and blocks[i[:n]][True] >= 9 * blocks[i[:n]][False] for n in (9, 10, 11))
    for b in rows:
        m, fix = matches.get(b["url"]) or {}, fixes.get(b["url"]) or {}
        if fix.get("skip"):
            st["skipped: " + fix["skip"]] += 1
            continue
        names_here = [n for f in ("authors", "translators", "editors") for n in b.get(f) or [] if n not in ("অন্যান্য", "others")]
        people = {norm(n) for n in names_here} - {""}
        if m.get("type", "book") != "book" or PACKAGE.search(b["title"]):
            st["skipped: package, periodical or not a book"] += 1
            continue
        if fix.get("hold"):
            review(b, fix["hold"])
            continue
        house = b.get("publisher")
        if site in MIXED and house and not re.match(MIXED[site], unicodedata.normalize("NFC", house), re.I):
            st["skipped: another publisher's book in the shop"] += 1
            continue
        k, num = tkey(b["title"]), isbn13(b.get("isbn"))

        def agree(w: str) -> bool:
            return bool(people & {norm(n) for n in who[w]}) or any(same_name(a, b) for a in names_here for b in who[w])
        if re.search(r"সেট|একত্রে", m.get("our_title") or "") and m.get("status", "").startswith("excluded"):
            st["skipped: a whole set, left out on purpose"] += 1
            continue
        if num and used[num] > 1:
            st["(isbn left out: the site has it on two books)"] += 1
            num = None
        if num and num in by_isbn and not (similar(k, {tkey(x[3]) for x in eds[by_isbn[num]]}) or by_isbn[num] == m.get("work_id")
                                           or agree(by_isbn[num]) and all(bangla(b["title"]) != bangla(x[3]) for x in eds[by_isbn[num]])):
            st["(isbn left out: we have it on another title)"] += 1
            look.append(("isbn", b["title"], num, eds[by_isbn[num]][0][3], b["url"]))
            num = None
        if fix.get("new") and num in by_isbn:   # settled as another book: the build would join them by the number
            num = None
        w = fix.get("work") or (by_isbn.get(num) if num and not fix.get("new") else None)
        if not w and not fix.get("new"):
            same = [x for x in by_title.get(k, ()) if agree(x)]
            w = same[0] if len(same) == 1 else None
            here = by_title.get(k, ())
            if not w and len(here) == 1 and not GENERIC.match(b["title"]) and (len(k.split()) >= 3 or len(k) >= 14):
                w = next(iter(here))   # a title of its own at one publisher is one book; one side names the translator, say
        if not w and not fix.get("new") and m.get("work_id") in eds:
            old = m["work_id"]
            if agree(old) or (not who[old] and k in {tkey(x[3]) for x in eds[old]}):
                w = old
            elif SURE.search(m.get("match_method") or "") or not people:
                review(b, "matched, but the names differ", old)
                continue
        if not w and people and not fix.get("new"):
            q, x = max(((near(b["title"], t), v) for t, v in own if len(t) < 3 * len(b["title"]) + 40), default=(0, None), key=lambda z: (z[0] and agree(z[1]), z[0]))
            if q and agree(x):
                if q < 1:
                    review(b, "nearly a title we hold by the same person", x)
                    continue
                w = x
        joins = None
        if w and num and all(x[1] != num for x in eds[w]) and any(
                x[1] and any(i.startswith("nanl:") for i in idents[x[0]]) and (not b.get("year") or not x[2] or abs(x[2] - b["year"]) <= 1) for x in eds[w]):
            st["(isbn left out: the registry has another for this printing)"] += 1
            num = None
        if w and site in MIXED and not house and all(x[4] is False for x in eds[w]):
            st["skipped: another publisher's book in the shop, held already"] += 1
            continue
        if w:
            # ours without a publisher may be any house's printing: the number or the year has to say it is this one
            fit = [x for x in eds[w] if (x[4] or num and x[1] == num or x[4] is None and x[2] and b.get("year") and abs(x[2] - b["year"]) <= 1) and idents[x[0]] and (not num or x[1] in (None, num))]
            fit.sort(key=lambda x: (x[1] != num, abs((x[2] or 0) - (b.get("year") or 0))))
            joins = min(idents[fit[0][0]]) if fit else None
            if joins and fit[0][0] in covered:
                st["(cover left out: small, and we have one)"] += 1
                b = {**b, "cover": None}
            if not joins and not (k in {tkey(x[3]) for x in eds[w]} and agree(w)):
                # another printing: named as we name the book, so that the build puts both under one work
                t = next((x[3] for x in eds[w] if bangla(x[3]) == bangla(b["title"])), None)
                if not fix.get("work") and (not t or not agree(w)):
                    review(b, "a printing of a book we hold, under another name", w)
                    continue
                b = {**b, "title": t or b["title"]}
                if not agree(w):   # settled by a person: its people are the ones we credit
                    b |= roles[w]
                if not t:
                    look.append(("merge", w, f"site:{site}:{ident_of(b['url'])}", b["title"]))
        elif fix.get("new"):
            pass
        elif site in MIXED and not house and num and not block_owner(num):
            st["skipped: another publisher's book in the shop"] += 1
            continue
        elif site in MIXED and not house and not num:
            review(b, "the shop does not say whose book it is")
            continue
        elif not people:
            review(b, "nobody named")
            continue
        elif by_title.get(k) and not GENERIC.match(b["title"]):
            review(b, "same title here, other names", next(iter(by_title[k])))
            continue
        elif b.get("translation") and not b.get("translators") and not any(fix.get(f) for f in FIXABLE[1:4]):
            review(b, "a translation without its translator")
            continue
        elif by_title.get(k):
            look.append(("same title", b["title"], sorted(people), "", sorted(n for x in by_title[k] for n in who[x])[:3]))
        if not w and (k, frozenset(people)) in seen:
            st["skipped: twice on the site"] += 1
            continue
        seen.add((k, frozenset(people)))
        st["joins an edition we hold" if joins else "another edition of a book we hold" if w else "new book"] += 1
        if pictures[b.get("cover")] > 1:
            st["(cover left out: the site has it on two books)"] += 1
            b = {**b, "cover": None}
        eng = re.match(r"english", b.get("language") or "", re.I)
        rec = {"id": f"site:{site}:{ident_of(b['url'])}", "kind": "work", "basis": "source", "title": b["title"],
               **{f: b.get(f) for f in ("authors", "translators", "editors", "year", "pages", "cover")}, "isbn": num,
               "publisher": SITES[site][2][0], "lang": "en" if eng else None, "url": b["url"], "joins": joins,
               "credits": "publisher" if fix.get("credits") else None}
        out.append({a: v for a, v in rec.items() if v not in (None, [], "")})
    # one edition of ours, two pages: the page named most like it keeps it; the same book again is left out, another book stands alone
    twice, title = defaultdict(list), {i: x[3] for v in eds.values() for x in v for i in idents[x[0]]}
    for rec in out:
        if rec.get("joins"):
            twice[rec["joins"]].append(rec)
    for j, recs in twice.items():
        recs.sort(key=lambda x: -SequenceMatcher(None, _flat(x["title"]), _flat(title.get(j) or "")).ratio())
        for x in recs[1:]:
            if tkey(x["title"]) == tkey(recs[0]["title"]) or near(x["title"], recs[0]["title"]) >= 0.93:
                out.remove(x)
                st["skipped: twice on the site"] += 1
            else:
                del x["joins"]
                st["(another book than the edition it was matched with)"] += 1
    return out, st, look, wait


_NFC = lambda p: re.compile(unicodedata.normalize("NFC", p), re.I)
_ROLE_BEFORE = _NFC(r"(?:(অনুবাদক?|ভাবানুবাদক?|অনু|ভাষান্তর|রূপান্তর|translator)|(সম্পাদনায়?|সম্পাদক|সংকলন|সংকলক)|(মূল|মুল))\s*[:ঃ]\s*(.{3,})$")
_ROLE_AFTER = _NFC(r"(.{3,}?)\s+(?:(অনূদিত|অনুদিত)|(সম্পাদিত|সংকলিত))$")
_NOBODY = _NFC(r"(?:undefined|null|ভূমিকা|পরিশিষ্ট|গ্রন্থপঞ্জি|সংকলন(?: ও)?)(?:\s*[:ঃ].*)?$")   # the site's empty field, who wrote the foreword


def roles_in_names(b: dict) -> dict:
    """The shops type what a person did into the name: "ক খান সম্পাদিত", "অনু:ক খান", "(ক খান অনূদিত)"."""
    b = {**b, **{f: list(b.get(f) or []) for f in ("authors", "translators", "editors")}}
    for f in ("authors", "translators", "editors"):
        for n in b[f][:]:
            v = re.sub(r"^\((.*)\)$", r"\1", unicodedata.normalize("NFC", n)).strip()
            to = name = None
            if m := _ROLE_BEFORE.match(v):
                to, name = "translators" if m.group(1) else "editors" if m.group(2) else "authors", m.group(4)
            elif m := _ROLE_AFTER.match(v):
                to, name = "translators" if m.group(2) else "editors", m.group(1)
            if to or _NOBODY.match(v):
                b[f].remove(n)
                if to and name not in b[to]:
                    b[to].append(name)
    return b


def tidy(b: dict) -> dict:
    """What every site does now and then: the translator or editor given as the author too, the author after the title."""
    b = {**b, "title": re.sub(r"^([ঀ-৿].*?)\s*/\s*[A-Za-z][^ঀ-৿]*$", r"\1", b["title"])}   # "স্বপ্নের রং / Swapner Rong"
    b = roles_in_names(b)
    b["title"] = re.sub(r"\s*\((?:রঙিন|colou?r)\)$", "", b["title"], flags=re.I)   # printed in colour: not in the name
    for f in ("authors", "translators", "editors"):
        b[f] = [n for n in b.get(f) or [] if not re.fullmatch(r"(?:পিএইচ\.?\s*ডি|এমবিবিএস|এফসিএ|ph\.?\s*d|mbbs|fca|অন্যান্য|others)\.?", n, re.I)]   # a degree after a comma
    for n in b["authors"][:]:   # "অনুবাদ শিশির কুমার দাশ", "মূল লরেন বিনিয়ান" typed into the author field
        m = re.match(r"(অনুবাদক?|ভাষান্তর|রূপান্তর|সম্পাদনা|সম্পাদক|সম্পাদিত|মূল)\s*[:ঃ-]?\s+(.{3,})$|(.{3,}?)\s*\((অনুবাদক?|সম্পাদক|সম্পাদিত|মূল)\)$", n)
        if m:
            role, name = m.group(1) or m.group(4), (m.group(2) or m.group(3)).strip()
            b["authors"].remove(n)
            b["authors" if role == "মূল" else "editors" if role.startswith("সম্পাদ") else "translators"].append(name)
    b["year"] = year(b.get("printing")) or b.get("year")   # the number is the current printing's, so the year must be too
    if re.match(r"97[89]", b.get("isbn") or "") and (b["year"] or 9999) < 2005:
        b["year"] = None       # 13-digit numbers began in 2007: this is the first edition's year
    others = {*(b.get("translators") or []), *(b.get("editors") or [])}
    b["authors"] = [n for n in b.get("authors") or [] if n not in others]
    m = re.match(r"(.{2,}?)\s*[-–—]\s+(.+)$", b["title"])
    if m and any(same_name(m.group(2), n) for n in (*b["authors"], *others)):
        b["title"] = m.group(1)
    return b


def reread(site: str) -> int:
    """The kept pages through the reader again (SITE_PAGES), after a fix to it."""
    if SITES[site][1] is None:
        return len(books(site))
    rows = {r["url"]: r for r in _read(OUT / f"{site}.list.jsonl")}
    out = []
    for b in books(site):
        p = Path(PAGES) / site / (hashlib.sha1(b["url"].encode()).hexdigest() + ".gz")
        row = rows.get(b["url"], b)
        out.append({**row, **SITES[site][1](gzip.decompress(p.read_bytes()).decode("utf-8"), row)} if p.exists() else b)
    (OUT / f"{site}.jsonl").write_text("".join(json.dumps(b, ensure_ascii=False) + "\n" for b in out), encoding="utf-8")
    return len(out)


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(prog="boio_catalog site-books", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=["fetch", "reread", "store", "plan"])
    ap.add_argument("site", choices=list(SITES))
    ap.add_argument("--limit", type=int)
    ap.add_argument("--matches", help="plan: a comparison's CSV (url, status, work_id, type, match_method)")
    ap.add_argument("--fixes", help="plan: JSON lines, what a person settled (url and the right names, title, work, new or skip)")
    ap.add_argument("--out", help="plan: purok records, for `purok add`")
    a = ap.parse_args(argv)
    if a.cmd == "store":
        print(a.site, "records seen, added or changed:", store(connect(), a.site))
        return
    if a.cmd == "reread":
        print(a.site, "books read again:", reread(a.site))
        return
    if a.cmd == "plan":
        with open(a.matches, encoding="utf-8-sig") if a.matches else io.StringIO("") as f:
            m = {r["url"]: r for r in csv.DictReader(f)}
        recs, st, look, wait = plan(connect(), a.site, m, {r["url"]: r for r in _read(Path(a.fixes))} if a.fixes else {})
        for k, n in st.most_common():
            print(f"{n:6}  {k}")
        if a.out:
            Path(a.out).write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in recs), encoding="utf-8")
            for x in wait:
                p = Path(PAGES) / a.site / (hashlib.sha1(x["url"].encode()).hexdigest() + ".gz") if PAGES else None
                x["page_says"] = said(gzip.decompress(p.read_bytes()).decode("utf-8")) if p and p.exists() else []
            Path(a.out).with_suffix(".review.jsonl").write_text("".join(json.dumps(x, ensure_ascii=False) + "\n" for x in wait), encoding="utf-8")
            Path(a.out).with_suffix(".look.txt").write_text("\n".join(" | ".join(map(str, x)) for x in look), encoding="utf-8")
        return
    try:
        fetch(a.site, a.limit)
    except Refused as e:
        raise SystemExit(f"{a.site}: the site refused, stopped: {e}")


if __name__ == "__main__":
    main()
