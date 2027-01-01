"""External links: re-test what readers reported, sample everything weekly (docs/catalog/pieces.md "External links", docs/catalog/pieces.md
"External links").

    python -m boio_catalog links check                 re-test reported links (and confirmed ones not tested for a day)
    python -m boio_catalog links sweep --sample 300    test a random sample of every stored outside URL
    python -m boio_catalog links report                counts by status and kind, the newest confirmed

A link is `confirmed` broken after two failed tests (HTTP 4xx/5xx or no answer) at least a minute
apart; one good answer sets it `ok`. Requests: HEAD, then GET when a host refuses HEAD; at most one
request per second per host; Wikimedia hosts get the project User-Agent (WIKIMEDIA_CONTACT).
Writes only catalog.link_issue (sql/012_link_issue.sql).
"""
from __future__ import annotations

import argparse
import os
import random
import sys
import time
from urllib.parse import urlsplit

import httpx

from .db import connect

STORED = """
SELECT cover_url, 'cover', 'work', work_id FROM serving.book_search WHERE cover_url LIKE 'https://%%' AND visibility = 'listed'
UNION ALL SELECT profile -> 'photo' ->> 'url', 'photo', 'person', id FROM catalog.person WHERE profile -> 'photo' ->> 'url' LIKE 'https://%%'
UNION ALL SELECT url, 'audio', 'piece', piece_id FROM catalog.piece_audio WHERE revoked_at IS NULL
UNION ALL SELECT wikisource_url, 'text', 'piece', id FROM catalog.piece_live WHERE wikisource_url IS NOT NULL
"""


class Tester:
    def __init__(self):
        contact = os.environ.get("WIKIMEDIA_CONTACT", "https://github.com/Showviq/AppQuest_BoiO")
        self.client = httpx.Client(timeout=20, follow_redirects=True,
                                   headers={"User-Agent": f"BoiO-linkcheck/0.1 ({contact})"})
        self.last: dict[str, float] = {}

    def test(self, url: str) -> int:
        """HTTP status (0 = no answer)."""
        host = urlsplit(url).hostname or ""
        wait = 1.05 - (time.monotonic() - self.last.get(host, 0))
        if wait > 0:
            time.sleep(wait)
        self.last[host] = time.monotonic()
        try:
            r = self.client.head(url)
            if r.status_code in (403, 405, 501):        # hosts that refuse HEAD
                with self.client.stream("GET", url) as g:
                    return g.status_code
            return r.status_code
        except httpx.HTTPError:
            return 0


def _record(conn, url: str, status: int, kind: str | None = None, etype=None, eid=None, source: str = "checker") -> str:
    bad = status == 0 or status >= 400
    row = conn.execute("SELECT status, fails, checked_at FROM catalog.link_issue WHERE url = %s", (url,)).fetchone()
    if not row:
        if not bad:
            return "ok"
        conn.execute("""INSERT INTO catalog.link_issue (url, kind, entity_type, entity_id, status, reports, fails, checked_at,
                                                        http_status, source)
                        VALUES (%s, %s, %s, %s, 'reported', 0, 1, now(), %s, %s)""", (url, kind, etype, eid, status, source))
        return "failed once"
    if not bad:
        conn.execute("UPDATE catalog.link_issue SET status = 'ok', fails = 0, checked_at = now(), http_status = %s WHERE url = %s",
                     (status, url))
        return "ok"
    fails = row[1] + 1
    new = "confirmed" if fails >= 2 else row[0]
    conn.execute("UPDATE catalog.link_issue SET status = %s, fails = %s, checked_at = now(), http_status = %s WHERE url = %s",
                 (new, fails, status, url))
    return new if new == "confirmed" else "failed once"


def check(conn, verbose: bool = True) -> dict:
    """Re-test reported links, and confirmed ones not tested for a day (a fix elsewhere may have healed them)."""
    rows = conn.execute("""SELECT url FROM catalog.link_issue
                           WHERE status = 'reported' AND (checked_at IS NULL OR checked_at < now() - interval '1 minute')
                              OR status = 'confirmed' AND checked_at < now() - interval '1 day'
                           ORDER BY last_seen DESC LIMIT 2000""").fetchall()
    conn.commit()
    t, n = Tester(), {}
    for (url,) in rows:
        r = _record(conn, url, t.test(url))
        conn.commit()
        n[r] = n.get(r, 0) + 1
    if verbose:
        print(f"check: {len(rows)} links {n}")
    return n


def sweep(conn, sample: int = 300, verbose: bool = True) -> dict:
    """Test a random sample of every outside URL the catalog stores (weekly)."""
    rows = conn.execute(STORED).fetchall()
    conn.commit()
    pick = random.Random().sample(rows, min(sample, len(rows)))
    t, n = Tester(), {}
    for url, kind, etype, eid in pick:
        r = _record(conn, url, t.test(url), kind, etype, eid, source="sweep")
        conn.commit()
        n[r] = n.get(r, 0) + 1
    if verbose:
        print(f"sweep: {len(pick)} of {len(rows)} stored links {n}")
    return n


def report(conn) -> None:
    for st, kind, c in conn.execute("SELECT status, kind, count(*) FROM catalog.link_issue GROUP BY 1, 2 ORDER BY 1, 2"):
        print(f"{st:10} {kind:6} {c}")
    for url, kind, rep, code in conn.execute("""SELECT url, kind, reports, http_status FROM catalog.link_issue
                                               WHERE status = 'confirmed' ORDER BY last_seen DESC LIMIT 20"""):
        print(f"  {kind:6} {code} x{rep} {url}")


def main(argv=None) -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(prog="boio_catalog links")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("check")
    s = sub.add_parser("sweep")
    s.add_argument("--sample", type=int, default=300)
    sub.add_parser("report")
    a = ap.parse_args(argv)
    conn = connect()
    {"check": lambda: check(conn), "sweep": lambda: sweep(conn, a.sample), "report": lambda: report(conn)}[a.cmd]()
