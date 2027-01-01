"""Opens web pages for the readers of a verification round (docs/catalog/authors.md), and keeps the promises to the sites.

    python -m boio_catalog.verify_get DIR/a3 URL [URL …] [--find "words"] [--chars 3000]

A brief could not do it: in three rounds readers asked a company again after it had refused. Here a 403, 406 or 429 closes the
company for every reader of the round, under all its addresses. A page is fetched once a round and shared (DIR/web).
"""
from __future__ import annotations

import argparse
import hashlib
import html
import os
import re
import sys
import time
from pathlib import Path
from urllib.parse import quote, urlsplit, urlunsplit

REFUSED = {403, 406, 429}
GAP = {"wikimedia": 2, "rokomari": 5}       # seconds between two pages of one company; others 1
MOST = {"rokomari": 12, "archive": 24}   # pages a reader: 28 readers share one queue of 5 seconds a page, and 30 each took over an hour
ONE = {**dict.fromkeys(("wikipedia", "wikidata", "wikisource", "wikibooks", "wikiquote"), "wikimedia"),
       **dict.fromkeys(("googleapis", "googleusercontent", "gstatic", "youtube"), "google")}
AGENT = "Mozilla/5.0 (compatible; page reader)"
WIKIMEDIA = "BoiO-catalog/1.0 (https://github.com/Showviq/AppQuest_BoiO)"      # the owner's decision, D-069


def company(url: str) -> str:
    """The name before the ending: en.wikipedia.org → wikimedia, books.google.com.bd → google, annesha.com = annesha.com.bd."""
    parts = (urlsplit(url).hostname or "").lower().split(".")
    while len(parts) > 1 and (len(parts[-1]) <= 3 or parts[-1] in ("info", "shop", "store", "online", "site")):
        if len(parts) == 2 or len(parts[-2]) > 3 or parts[-2] not in ("com", "org", "net", "edu", "gov", "co", "ac"):
            parts.pop()
            break
        parts.pop()
    return ONE.get(parts[-1], parts[-1])


def plain(page: str) -> str:
    page = re.sub(r"(?is)<(script|style|noscript)\b.*?</\1>", " ", page)
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", page))).strip()


def refusals(web: Path) -> dict[str, str]:
    f = web / "refused.txt"
    return dict(x.split("\t", 1) for x in f.read_text(encoding="utf-8").splitlines() if "\t" in x) if f.exists() else {}


class Turn:
    """One request at a time to a company, over all readers."""
    def __init__(self, web: Path, who: str):
        self.lock, self.last, self.gap = web / f"{who}.lock", web / f"{who}.last", GAP.get(who, 1)

    def __enter__(self):
        while True:
            try:
                os.close(os.open(self.lock, os.O_CREAT | os.O_EXCL))
                break
            except (FileExistsError, PermissionError):
                try:
                    if time.time() - self.lock.stat().st_mtime > 90:     # its reader was stopped
                        self.lock.unlink(missing_ok=True)
                except OSError:
                    pass
                time.sleep(0.2)
        if self.last.exists():
            time.sleep(max(0.0, min(self.gap, self.gap - (time.time() - self.last.stat().st_mtime))))

    def __exit__(self, *_):
        self.last.touch()
        self.lock.unlink(missing_ok=True)


def get(folder: Path, url: str, fetch) -> tuple[str, Path | None]:
    """(what happened, the saved page). fetch(url, agent) → (status, final address, text, or bytes for a picture or a PDF)."""
    web = folder.parent / "web"
    web.mkdir(parents=True, exist_ok=True)
    s = urlsplit(url)
    url = urlunsplit((s.scheme, s.netloc, quote(s.path, safe="/%:@,()'!*;=+$&~"), quote(s.query, safe="/%:@,()'!*;=+$&~?"), ""))
    who, key = company(url), hashlib.sha1(url.encode()).hexdigest()[:16]
    if saved := next((p for p in (web / f"{key}.html", web / f"{key}.bin") if p.exists()), None):
        return "saved earlier in this round", saved
    mine = folder / "opened.txt"
    with Turn(web, who):
        if why := refusals(web).get(who):
            return f"NOT ASKED: {who} refused in this round ({why}); leave the whole company alone", None
        n = sum(company(x) == who for x in mine.read_text(encoding="utf-8").splitlines()) if mine.exists() else 0
        if n >= MOST.get(who, 10**6):
            return f"NOT ASKED: your {MOST[who]} pages of {who} are used up", None
        folder.mkdir(parents=True, exist_ok=True)
        with mine.open("a", encoding="utf-8") as f:
            f.write(url + "\n")
        try:
            status, final, text = fetch(url, WIKIMEDIA if who == "wikimedia" else AGENT)
        except Exception as e:      # noqa: BLE001 — any failure of a site is an answer to the reader, not a crash
            return f"no answer ({type(e).__name__})", None
        if status in REFUSED:
            with (web / "refused.txt").open("a", encoding="utf-8") as f:
                f.writelines(f"{w}\t{status} at {url}\n" for w in sorted({who, company(final)}))
            return f"REFUSED ({status}): {who} is closed for every reader of this round", None
    if status != 200:
        return f"status {status}", None
    page = web / (key + (".bin" if isinstance(text, bytes) else ".html"))
    page.write_bytes(text if isinstance(text, bytes) else text.encode("utf-8", "replace"))
    return "opened", page


def _httpx(url: str, agent: str):
    import httpx
    r = httpx.get(url, headers={"User-Agent": agent}, timeout=30, follow_redirects=True)
    kind = r.headers.get("content-type", "text/html")
    return r.status_code, str(r.url), r.text if re.search(r"text|html|xml|json|javascript", kind) else r.content


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("folder", type=Path)
    ap.add_argument("urls", nargs="+")
    ap.add_argument("--find", help="show only the places where this stands")
    ap.add_argument("--chars", type=int, default=3000)
    a = ap.parse_args()
    if not a.folder.is_dir():       # an unquoted path with a space saved pages outside the project
        ap.error(f"no folder {a.folder}: put the path in quotes")
    for url in a.urls:
        what, page = get(a.folder, url, _httpx)
        print(f"## {url}\n{what}" + (f" | {page}" if page else ""))
        if page and page.suffix == ".bin":
            print("a picture or a file: open it from the disk")
        elif page:
            t = plain(page.read_text(encoding="utf-8"))
            if a.find:
                at = [m.start() for m in re.finditer(re.escape(a.find), t)][:12]
                print("\n".join("… " + t[max(0, i - 150):i + 250] for i in at) or "not on this page")
            else:
                print(t[:a.chars])


if __name__ == "__main__":
    main()
