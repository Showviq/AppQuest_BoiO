"""Rokomari scrape on Hugging Face (sayurio/rokomari-bd-product-data).

Reference/enrichment: the dataset card limits it to non-commercial research use. Kept:
factual fields (title, author, publisher, ISBN, edition, pages, language, category, list
price), the product description and the cover image URL (D-061: shown only as a small copy in
Boi-O's own storage, never hotlinked; catalog/boio_catalog/covers.py). Ratings are NOT stored.

Descriptions are kept in catalog.description (source 'rokomari') but not displayed: they are
not cleared for public use (see DISPLAY_DESCRIPTION_SOURCES in formulas.py).
Note: in this dataset nearly all descriptions are store SEO boilerplate, which clean_description()
drops, so very few survive.
The top-level `authors`/`publishers` columns are scraped sidebar text; the real values
are in `specification`.
"""
from __future__ import annotations

import html
import json
import re
import unicodedata

import httpx
import pyarrow.parquet as pq

from ..db import DATA_DIR, get_state, set_state, upsert_raw

DIR = DATA_DIR / "rokomari"
_URL = re.compile(r"rokomari\.com/book/(\d+)/([^/?#]+)")
DATASET_API = "https://huggingface.co/api/datasets/sayurio/rokomari-bd-product-data"
KEEP = ["url", "name", "productType", "specification", "price", "regularPrice", "category", "description", "image"]
# The store's own "no cover" pictures (og images, avatars, static assets) are not covers.
_COVER = re.compile(r"^https://rokbucket\.rokomari\.io/(?!product/ogImage/)[^?#]+\.(?:jpe?g|png|webp|gif)$", re.I)
_TAG = re.compile(r"<[^>]+>")
# Store / SEO boilerplate, not a description of the book.
_BOILERPLATE = re.compile(
    r"রকমারি ডট কম|rokomari|ওয়াফিলাইফ|wafilife|অরিজিনাল বইটি|original book|widely available|"
    r"cash on delivery|ক্যাশ অন ডেলিভারি|free shipping|ফ্রি শিপিং|shop now|order (?:now|online)|"
    # product blurbs that quote a price (stationery, food, gadgets listed under /book/)
    r"৳|\bTK\.|\bprice\b|\bin BD\b|টাকায়|কিনুন|^(?:buy|grab|get|enjoy|ensure)\b", re.I)
MIN_DESCRIPTION = 80  # characters; shorter texts are blurbs, not descriptions


def clean_description(s: str | None) -> str | None:
    """HTML → plain text; None if empty, too short or store boilerplate."""
    if not s:
        return None
    s = _TAG.sub(" ", re.sub(r"(?i)<br\s*/?>|</p>", "\n", s))
    s = unicodedata.normalize("NFC", html.unescape(s)).replace("\xa0", " ")
    s = "\n".join(" ".join(line.split()) for line in s.splitlines())
    s = re.sub(r"\n{3,}", "\n\n", s).strip()
    if len(s) < MIN_DESCRIPTION or _BOILERPLATE.search(s):
        return None
    return s


def cover_url(s: str | None) -> str | None:
    """The product image URL when it is a real cover in Rokomari's image bucket, else None."""
    s = (s or "").strip()
    return s if _COVER.match(s) and "book_av" not in s else None


def _rows():
    for path in sorted(DIR.glob("*.parquet")):
        f = pq.ParquetFile(path)
        for batch in f.iter_batches(batch_size=5000, columns=KEEP):
            for r in batch.to_pylist():
                m = _URL.search(r.get("url") or "")
                if not m or (r.get("productType") or "book") != "book":
                    continue
                spec = r.get("specification")
                if isinstance(spec, str):
                    try:
                        spec = json.loads(spec)
                    except ValueError:
                        spec = None
                if not isinstance(spec, dict) or not spec.get("Title"):
                    continue
                yield m.group(1), {
                    "id": m.group(1),
                    "slug": m.group(2),
                    "name": r.get("name"),
                    "spec": spec,
                    "price": r.get("price"),
                    "regular_price": r.get("regularPrice"),
                    "category": r.get("category"),
                    "description": clean_description(r.get("description")),
                    "image": cover_url(r.get("image")),
                }
        print(f"  read {path.name}")


def fetch_meta(conn) -> str | None:
    """Store the dataset's lastModified in raw.crawl_state['rokomari'].

    That date (not our load date) is when the prices were observed, so offers use it as
    seen_at. On failure the stored value is kept (or stays absent → seen_at NULL)."""
    state = get_state(conn, "rokomari")
    try:
        r = httpx.get(DATASET_API, headers={"User-Agent": "BoiO-catalog/0.1"}, timeout=30, follow_redirects=True)
        r.raise_for_status()
        state["dataset_last_modified"] = r.json().get("lastModified")
        set_state(conn, "rokomari", state)
    except (httpx.HTTPError, ValueError) as e:
        print(f"  ! could not read dataset metadata ({e!r}); keeping {state.get('dataset_last_modified')}")
    print(f"rokomari dataset lastModified: {state.get('dataset_last_modified')}")
    return state.get("dataset_last_modified")


def load(conn) -> None:
    seen, changed = upsert_raw(conn, "rokomari", _rows())
    print(f"rokomari: {seen} book records, {changed} new/changed")
    fetch_meta(conn)
