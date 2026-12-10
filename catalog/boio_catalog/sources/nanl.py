"""Bangladesh National Library ISBN agency (isbn.nanl.gov.bd). HTML only, crawled politely.

Two record kinds in raw.record:
  nanl_stub : (isbn, Bangla title) from list pages   → cheap discovery, ~1.4k requests
  nanl      : full detail page fields                → one request per ISBN

Both steps are resumable: list progress lives in raw.crawl_state, and details are only
fetched for stubs that have no 'nanl' record yet.
"""
from __future__ import annotations

import html
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor

import httpx

from ..db import get_state, set_state, upsert_raw

BASE = "https://isbn.nanl.gov.bd"
UA = "BoiO-catalog/0.1 (Bangla book catalog; polite crawler)"
DEFAULT_RATE = 3.0   # requests/second ceiling; slows down automatically when the site struggles
SLOW = 2.5           # seconds: responses slower than this mean the server is busy → back off

_CARD = re.compile(
    r'href="https://isbn\.nanl\.gov\.bd/book/(\d+)".*?<h6 class="book-title">(.*?)</h6>', re.S
)
_FIELD = re.compile(r"<p>\s*<b>([^<:]+):</b>(.*?)</p>", re.S)
_LAST = re.compile(r"Page\s+\d+\s+of\s+(\d+)")


def _text(s: str) -> str | None:
    s = html.unescape(re.sub(r"<[^>]+>", " ", s))
    s = re.sub(r"\s+", " ", s).strip()
    return s or None


class Fetcher:
    """Thread-safe, adaptive rate limiter. Never exceeds `rate` req/s; halves the rate on errors
    or slow responses and creeps back up while the site is healthy."""

    def __init__(self, rate: float = DEFAULT_RATE):
        self.client = httpx.Client(headers={"User-Agent": UA}, timeout=30, follow_redirects=True)
        self.max_rate = rate
        self.rate = rate
        self.next_at = 0.0
        self.lock = threading.Lock()

    def _slot(self) -> None:
        with self.lock:
            now = time.monotonic()
            at = max(now, self.next_at)
            self.next_at = at + 1.0 / self.rate
        if at > now:
            time.sleep(at - now)

    def _healthy(self, secs: float) -> None:
        with self.lock:
            if secs > SLOW:
                self._slow_down(f"slow response {secs:.1f}s")
            else:
                self.rate = min(self.max_rate, self.rate + 0.02)

    def _slow_down(self, why: str) -> None:  # caller holds lock
        new = max(0.5, self.rate / 2)
        if new < self.rate:
            print(f"  ~ {why}: rate {self.rate:.1f} → {new:.1f} req/s", flush=True)
        self.rate = new

    def get(self, path: str) -> str | None:
        for attempt in range(6):
            self._slot()
            t0 = time.monotonic()
            try:
                r = self.client.get(BASE + path)
                if r.status_code == 404:
                    return None
                if r.status_code in (429, 500, 502, 503, 504):
                    raise httpx.HTTPStatusError(f"HTTP {r.status_code}", request=r.request, response=r)
                r.raise_for_status()
                self._healthy(time.monotonic() - t0)
                return r.text
            except (httpx.TransportError, httpx.HTTPStatusError) as e:
                with self.lock:
                    if isinstance(e, httpx.HTTPStatusError) and e.response.status_code == 429:
                        # The site's own limit: never climb back above 80% of the rate that hit it,
                        # otherwise the limiter oscillates into the limit again and again.
                        cap = max(0.5, round(self.rate * 0.8, 2))
                        if cap < self.max_rate:
                            print(f"  ~ HTTP 429: ceiling {self.max_rate:.1f} → {cap:.1f} req/s", flush=True)
                            self.max_rate = cap
                    self._slow_down(repr(e))
                backoff = min(300, 10 * 2**attempt)
                print(f"  ! {path}: {e!r}; retry in {backoff}s", flush=True)
                time.sleep(backoff)
        raise RuntimeError(f"giving up on {path}")


def parse_list(page_html: str) -> tuple[list[tuple[str, str]], int | None]:
    items = [(isbn, _text(t) or "") for isbn, t in _CARD.findall(page_html)]
    m = _LAST.search(page_html)
    return items, int(m.group(1)) if m else None


def parse_detail(page_html: str) -> dict | None:
    i = page_html.find("ISBN Info")
    if i < 0:
        return None
    block = page_html[i : i + 6000]
    out = {}
    for label, value in _FIELD.findall(block):
        out[label.strip()] = _text(value)
    if "ISBN" in out and out["ISBN"]:
        out["ISBN"] = out["ISBN"].split()[0]
    return out or None


def crawl_list(conn, max_pages: int | None = None, restart: bool = False, rate: float = DEFAULT_RATE) -> None:
    f = Fetcher(rate)
    state = {} if restart else get_state(conn, "nanl_list")
    page = state.get("next_page", 1)
    last = state.get("last_page")
    done = 0
    while (last is None or page <= last) and (max_pages is None or done < max_pages):
        body = f.get(f"/books?page={page}")
        if body is None:
            break
        items, last_seen = parse_list(body)
        last = last_seen or last
        upsert_raw(conn, "nanl_stub", ((isbn, {"isbn": isbn, "title_bn": t, "page": page}) for isbn, t in items))
        page += 1
        done += 1
        set_state(conn, "nanl_list", {"next_page": page, "last_page": last})
        if done % 25 == 0 or not items:
            print(f"  list page {page - 1}/{last}: {len(items)} items")
        if not items:
            break
    if last is not None and page > last:
        # Full pass complete: next run starts over to pick up new ISBNs.
        set_state(conn, "nanl_list", {"next_page": 1, "last_page": last, "last_full_pass": time.strftime("%Y-%m-%d")})
    print(f"list: {done} pages fetched")


def crawl_details(conn, limit: int | None = None, rate: float = DEFAULT_RATE) -> None:
    f = Fetcher(rate)
    sql = """SELECT s.source_id FROM raw.record s
             WHERE s.source = 'nanl_stub'
               AND NOT EXISTS (SELECT 1 FROM raw.record d WHERE d.source IN ('nanl', 'nanl_missing') AND d.source_id = s.source_id)
             ORDER BY (s.data->>'page')::int, s.source_id"""
    if limit:
        sql += f" LIMIT {int(limit)}"
    todo = [r[0] for r in conn.execute(sql).fetchall()]
    print(f"details: {len(todo)} to fetch (~{len(todo) / rate / 3600:.1f} h at {rate:g} req/s)", flush=True)

    def one(isbn: str):
        body = f.get(f"/book/{isbn}")
        return isbn, (parse_detail(body) if body else None)

    workers = max(1, int(rate * 2))  # enough in flight to hide latency; the limiter sets the pace
    t0 = time.monotonic()
    with ThreadPoolExecutor(workers) as pool:
        for start in range(0, len(todo), 100):
            chunk = todo[start : start + 100]
            found, missing = [], []
            for isbn, rec in pool.map(one, chunk):
                (found if rec else missing).append((isbn, rec or {"isbn": isbn}))
            if found:
                upsert_raw(conn, "nanl", found)
            if missing:
                upsert_raw(conn, "nanl_missing", missing)
            done = start + len(chunk)
            eta = (len(todo) - done) / max(0.01, done / (time.monotonic() - t0)) / 3600
            print(f"  details {done}/{len(todo)}  rate {f.rate:.1f} req/s  ETA {eta:.1f} h", flush=True)
