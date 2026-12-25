"""Rokomari book pages: the shop's description, kept as a private source of facts (D-101, RULES.md "Shop descriptions").

    python -m boio_catalog.sources.rokomari_page LIST.json OUT.jsonl [--every 5] [--limit N]

LIST: JSON list of {"id": work id, "url": the book's page}. One page every 5 seconds or slower; the first 429 or 403
ends the run, and so do five failures in a row. A run picks up where the last one ended.
Kept: the description, and the title, authors and publisher the page names (to check it is the same book).
Not kept: readers' reviews, ratings, pictures. The text is never shown and never copied into a summary.
"""
from __future__ import annotations

import argparse
import html
import json
import re
import time
import unicodedata
from pathlib import Path

import httpx

AGENT = "Mozilla/5.0 (compatible; catalog-facts/1.0)"
SLOWEST_ALLOWED = 5.0  # seconds between pages: never faster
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
    texts = {k: plain(_follow(data, v)) for k, v in summary.items() if k.startswith("detail") and isinstance(v, str)}
    ld = re.search(r'<script type="application/ld\+json"[^>]*>(\{"@context":"https://schema.org/","@type":"Product".*?)</script>', page, re.S)
    try:
        product = json.loads(ld[1]) if ld else {}
    except ValueError:
        product = {}
    return {"name": product.get("name"), "publisher": product.get("brand"), "category": (product.get("category") or "").strip() or None,
            "description": texts.get("detailBangla") or next((t for t in texts.values() if t), None)}


def fetch(client: httpx.Client, url: str) -> dict:
    r = client.get(url)
    if r.status_code in (403, 429):
        raise Refused(r.status_code)
    r.raise_for_status()
    return parse(r.text)


def run(todo: list[dict], out: Path, every: float = SLOWEST_ALLOWED, limit: int | None = None) -> dict:
    every = max(every, SLOWEST_ALLOWED)
    done = {json.loads(line)["id"] for line in out.read_text("utf-8").splitlines()} if out.exists() else set()
    todo = [x for x in todo if x["id"] not in done][:limit]
    n = {"already": len(done), "fetched": 0, "with a description": 0, "failed": 0}
    in_a_row = 0
    with httpx.Client(headers={"User-Agent": AGENT}, timeout=40, follow_redirects=True) as client, out.open("a", encoding="utf-8", newline="\n") as f:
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
                n["with a description"] += bool(got["description"])
                f.write(json.dumps({"id": x["id"], "url": x["url"], **got}, ensure_ascii=False) + "\n")
                f.flush()
                if n["fetched"] % 50 == 0:
                    print(n, flush=True)
            time.sleep(max(0.0, every - (time.monotonic() - t0)))
    print(n, flush=True)
    return n


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("list")
    p.add_argument("out")
    p.add_argument("--every", type=float, default=SLOWEST_ALLOWED)
    p.add_argument("--limit", type=int)
    a = p.parse_args()
    run(json.loads(Path(a.list).read_text("utf-8")), Path(a.out), a.every, a.limit)
