"""Rokomari book pages: the shop's description, kept as a private source of facts (D-101, docs/catalog/abouts.md "Shop descriptions").

    python -m boio_catalog shop-abouts fetch --limit 1000     (boio_catalog/shop_abouts.py picks the books)

One page every 5 seconds or slower; the first 429 or 403 ends the run, and so do five failures in a row.
Kept in raw.record, source `rokomari_page`, under the shop's own number for the book, so no page is asked for twice:
the description (as text, and as the page had it), and the title, publisher and shelf the page names (to check it is
the same book), and the address of its cover (`covers mirror` fetches the picture and takes the shop's mark off). A page that is gone (404)
is kept as gone. Not kept: readers' reviews, ratings.
The text is never shown and never copied into a summary.
"""
from __future__ import annotations

import html
import json
import re
import time
import unicodedata
from collections.abc import Callable

import httpx

AGENT = "Mozilla/5.0 (compatible; catalog-facts/1.0)"
SOURCE = "rokomari_page"
LEAST_WAIT = 5.0  # seconds between pages: never faster
SAVE_EVERY = 10
_PUSH = re.compile(r'self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)')
_REF = re.compile(r"^\$([0-9a-f]+)$")


class Refused(Exception):
    """The site said slow down (429) or no (403)."""


def stream(page: str) -> str:
    """The page's own data: the strings it hands to its scripts, joined."""
    return "".join(json.loads(m) for m in _PUSH.findall(page))


def _objects(data: str, key: str):
    """Every JSON object that follows `"key":` in the data."""
    dec = json.JSONDecoder()
    for m in re.finditer(rf'"{key}":(?=\{{)', data):
        try:
            yield dec.raw_decode(data, m.end())[0]
        except ValueError:
            continue


def _follow(data: str, v):
    """A long text is stored apart as `<ref>:T<bytes in hex>,<text>` and named "$<ref>"."""
    m = _REF.match(v) if isinstance(v, str) else None
    if not m:
        return v
    r = re.search(rf"(?:^|\n|(?<=\W)){m[1]}:T([0-9a-f]+),", data)
    return data[r.end():].encode("utf-8")[: int(r[1], 16)].decode("utf-8", "ignore") if r else None


def plain(s: str | None) -> str | None:
    s = re.sub(r"(?i)<br\s*/?>|</p>|</div>|</li>", "\n", s or "")
    s = unicodedata.normalize("NFC", html.unescape(re.sub(r"<[^>]+>", " ", s))).replace("\xa0", " ")
    return "\n".join(x for x in (" ".join(line.split()) for line in s.split("\n")) if x) or None


def parse(page: str) -> dict:
    """The description ("" fields are None) and what the page says the book is."""
    data = stream(page)
    summary = next(_objects(data, "productSummery"), {})
    own = {k: _follow(data, v) for k, v in summary.items() if k.startswith("detail") and isinstance(v, str)}
    texts = {k: plain(v) for k, v in own.items()}
    used = "detailBangla" if texts.get("detailBangla") else next((k for k, t in texts.items() if t), None)
    ld = re.search(r'<script type="application/ld\+json"[^>]*>(\{"@context":"https://schema.org/","@type":"Product".*?)</script>', page, re.S)
    try:
        product = json.loads(ld[1]) if ld else {}
    except ValueError:
        product = {}
    return {"name": product.get("name"), "publisher": product.get("brand"), "category": (product.get("category") or "").strip() or None,
            "image": product.get("image") if isinstance(product.get("image"), str) else None,
            "description": texts[used] if used else None, "html": own[used] if used else None}


def number(url: str) -> str | None:
    """The shop's own number for the book in its page's address."""
    m = re.search(r"rokomari\.com/book/(\d+)", url)
    return m[1] if m else None


def fetch(client: httpx.Client, url: str) -> dict:
    r = client.get(url)
    if r.status_code in (403, 429):
        raise Refused(r.status_code)
    if r.status_code in (404, 410):
        return {"gone": r.status_code}
    r.raise_for_status()
    return parse(r.text)


def run(todo: list[dict], save: Callable[[list[tuple[str, dict]]], None], every: float = LEAST_WAIT) -> dict:
    """Fetch each {"id": work id, "url"} and hand (shop number, record) rows to `save`, ten at a time."""
    every = max(every, LEAST_WAIT)
    n = {"asked": len(todo), "fetched": 0, "with a description": 0, "gone": 0, "failed": 0}
    rows: list[tuple[str, dict]] = []
    in_a_row = 0
    try:
        with httpx.Client(headers={"User-Agent": AGENT}, timeout=40, follow_redirects=True) as client:
            for x in todo:
                t0 = time.monotonic()
                try:
                    got = fetch(client, x["url"])
                except Refused as e:
                    n["stopped"] = f"the site answered {e}"
                    break
                except httpx.HTTPError as e:
                    n["failed"] += 1
                    in_a_row += 1
                    print("failed", x["url"], type(e).__name__, flush=True)
                    if in_a_row == 5:
                        n["stopped"] = "five failures in a row"
                        break
                else:
                    in_a_row = 0
                    n["fetched"] += 1
                    n["with a description"] += bool(got.get("description"))
                    n["gone"] += "gone" in got
                    rows.append((number(x["url"]) or x["url"], {"work": x["id"], "url": x["url"], **got}))
                    if len(rows) >= SAVE_EVERY:
                        save(rows)
                        rows = []
                    if n["fetched"] % 50 == 0:
                        print(n, flush=True)
                time.sleep(max(0.0, every - (time.monotonic() - t0)))
    finally:
        if rows:
            save(rows)
    print(n, flush=True)
    return n
