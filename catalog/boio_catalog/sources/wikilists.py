"""Bangla Wikipedia list pages of the big series (`wiki-lists`): raw source 'wikipedia_list'.

A handful of pages only (PAGES), fetched in one or two MediaWiki API requests (≤ 1 request/second,
User-Agent with WIKIMEDIA_CONTACT, see sources/wikipedia.py). Each page is stored as fetched
(wikitext + revision id), keyed by the page title; series_titles.py reads it into
"volume → contained titles" and "series → ordered titles". Nothing personal is ever sent.
"""
from __future__ import annotations

import datetime as dt

from ..db import upsert_raw
from .wikipedia import Client

SOURCE = "wikipedia_list"
API = "https://bn.wikipedia.org/w/api.php"
# page title → series key (series_titles.WIKI_SERIES). Redirects are followed.
PAGES = {
    "তিন গোয়েন্দা সিরিজের বইয়ের তালিকা": "tin_goyenda",
    "মাসুদ রানা সিরিজ": "masud_rana",
    "ফেলুদা": "feluda",
    "হিমু (চরিত্র)": "himu",
    "মিসির আলি": "misir_ali",
    "ব্যোমকেশ বক্সী": "byomkesh",
    "শার্লক হোমস": "sherlock",
}


def fetch(conn, verbose: bool = True) -> dict:
    """Fetch every page in PAGES (wikitext) and upsert it into raw.record."""
    c = Client()
    today = dt.date.today().isoformat()
    j = c.get(API, {"action": "query", "titles": "|".join(PAGES), "redirects": "1",
                    "prop": "revisions", "rvprop": "content|ids|timestamp", "rvslots": "main"})
    rows = []
    for p in (j.get("query") or {}).get("pages") or []:
        rev = (p.get("revisions") or [{}])[0]
        text = ((rev.get("slots") or {}).get("main") or {}).get("content")
        if not text:
            continue
        rows.append((p["title"], {
            "title": p["title"], "series": PAGES.get(p["title"]),
            "url": "https://bn.wikipedia.org/wiki/" + p["title"].replace(" ", "_"),
            "revid": rev.get("revid"), "timestamp": rev.get("timestamp"),
            "license": "CC BY-SA 4.0", "wikitext": text, "fetched": today,
        }))
    seen, changed = upsert_raw(conn, SOURCE, rows)
    if verbose:
        print(f"wiki-lists: {seen} pages stored ({changed} new or changed), {c.requests} requests")
    return {"pages": seen, "changed": changed, "requests": c.requests}
