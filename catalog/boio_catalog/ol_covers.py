"""Copies of Open Library covers out of its bulk files at archive.org (`covers ol`).

Open Library asks not to crawl covers.openlibrary.org and points to the bulk files: items m_covers_0000 … with 100 archives of
10,000 pictures each, named by cover id. We need a few pictures of each archive, so its list is read once (kept on disk) and
then only the bytes of the pictures we need. One request at a time. The files 0007 are not offered: those covers keep showing
from Open Library itself, which it allows on public pages.
"""
from __future__ import annotations

import gzip
import io
import json
import re
import struct
import time
import zipfile
import zlib
from collections import Counter, defaultdict

import httpx

from .db import DATA_DIR

LISTS = DATA_DIR / "openlibrary" / "cover-lists"
URL = "https://covers.openlibrary.org/b/id/{}-L.jpg"       # the address catalog.cover holds, and clean.cover_file is keyed by
_ID = re.compile(r"covers\.openlibrary\.org/b/id/(\d+)-")
PAUSE = 0.25


class Refused(Exception):
    pass


class _Remote(io.RawIOBase):
    """A file on the server, read by ranges: zipfile needs only the end of it to list what is inside."""
    def __init__(self, get, url: str, size: int):
        self.get, self.url, self.size, self.at = get, url, size, 0

    def seekable(self):
        return True

    def readable(self):
        return True

    def tell(self):
        return self.at

    def seek(self, off, whence=0):
        self.at = off + (0, self.at, self.size)[whence]
        return self.at

    def readinto(self, b):
        n = min(len(b), self.size - self.at)
        if n <= 0:
            return 0
        got = self.get(self.url, self.at, n)
        b[:len(got)] = got
        self.at += len(got)
        return len(got)


def cover_id(url: str) -> int | None:
    return int(m[1]) if (m := _ID.search(url)) else None


def parse_index(text: str) -> dict[int, tuple[int, int]]:
    """A tar's .index: "0000100000-M.jpg <offset> <size>" → {cover id: (offset, size)}"""
    out = {}
    for line in text.splitlines():
        p = line.split()
        if len(p) >= 3 and (m := re.match(r"0*(\d+)-M\.jpg$", p[0].rsplit("/", 1)[-1])):
            out[int(m[1])] = (int(p[1]), int(p[2]))
    return out


class Bulk:
    def __init__(self, agent: str):
        self.http = httpx.Client(headers={"User-Agent": agent}, timeout=60, follow_redirects=True)
        self.files: dict[str, dict[str, int]] = {}
        self.asked = 0

    def _ask(self, url: str, headers=None) -> httpx.Response:
        for attempt in range(4):
            time.sleep(PAUSE)
            self.asked += 1
            try:
                r = self.http.get(url, headers=headers)
            except httpx.HTTPError:
                time.sleep(5 * 2 ** attempt)
                continue
            if r.status_code in (403, 429):
                raise Refused(f"{r.status_code} {url}")
            if r.status_code >= 500:
                time.sleep(10 * 2 ** attempt)
                continue
            return r
        raise httpx.TransportError(f"no answer: {url}")

    def bytes(self, url: str, at: int, n: int) -> bytes:
        r = self._ask(url, {"Range": f"bytes={at}-{at + n - 1}"})
        if r.status_code != 206:
            raise httpx.TransportError(f"no range: {r.status_code} {url}")
        return r.content

    def names(self, item: str) -> dict[str, int]:
        if item not in self.files:
            r = self._ask(f"https://archive.org/metadata/{item}")
            self.files[item] = {f["name"]: int(f.get("size") or 0) for f in (r.json() or {}).get("files", [])}
        return self.files[item]

    def listing(self, part: int) -> dict | None:
        """{"url", "kind", "at": {cover id: [offset, size on disk, method]}} of the archive with ids part × 10,000 …; None = not offered."""
        item, base = f"m_covers_{part // 100:04d}", f"m_covers_{part // 100:04d}_{part % 100:02d}"
        kept = LISTS / f"{base}.json.gz"
        if kept.exists():
            return json.loads(gzip.decompress(kept.read_bytes()))
        have, root = self.names(item), f"https://archive.org/download/{item}/"
        if f"{base}.index" in have and f"{base}.tar" in have:
            r = self._ask(root + f"{base}.index")
            out = {"url": root + f"{base}.tar", "kind": "tar", "at": {str(k): [*v, 0] for k, v in parse_index(r.text).items()}}
        elif f"{base}.zip" in have:
            url = root + f"{base}.zip"
            z = zipfile.ZipFile(io.BufferedReader(_Remote(self.bytes, url, have[f"{base}.zip"]), 1 << 20))
            out = {"url": url, "kind": "zip", "at": {str(int(m[1])): [i.header_offset, i.compress_size, i.compress_type] for i in z.infolist()
                                                     if (m := re.match(r"0*(\d+)-M\.jpg$", i.filename.rsplit("/", 1)[-1]))}}
        else:
            return None
        LISTS.mkdir(parents=True, exist_ok=True)
        kept.write_bytes(gzip.compress(json.dumps(out).encode()))
        return out

    def picture(self, listing: dict, cover: int) -> bytes | None:
        at = listing["at"].get(str(cover))
        if not at:
            return None
        off, size, method = at
        if listing["kind"] == "tar":
            return self.bytes(listing["url"], off, size)
        raw = self.bytes(listing["url"], off, 30 + 300 + size)       # local header, name and extra field, then the picture
        name, extra = struct.unpack("<HH", raw[26:30])
        body = raw[30 + name + extra:][:size]
        return zlib.decompress(body, -15) if method == 8 else body


def mirror(items: list[tuple[str, str]], agent: str, shrink, save, minutes: float) -> Counter:
    """items: (url, source) of covers without a copy, most read first. Archive by archive, the one with the most read cover first."""
    parts, st, t0 = defaultdict(list), Counter(), time.time()
    for url, source in items:
        if (n := cover_id(url)) is not None:
            parts[n // 10000].append((n, url, source))
    bulk = Bulk(agent)
    for part, want in parts.items():
        if time.time() - t0 > minutes * 60:
            st["left for a later run"] += len(want)
            continue
        rows = []
        try:
            listing = bulk.listing(part)
            for n, url, source in want:
                data = bulk.picture(listing, n) if listing else None
                if data is None:
                    st["not in the bulk files (shown from Open Library)"] += 1
                    continue
                res = shrink(data, "cover") | {"http_status": 200, "url": url, "source": source}
                rows.append(res)
                st[res["status"]] += 1
        except Refused as e:
            print("archive.org refused:", e, "- stopped", flush=True)
            st["refused"] += 1
            save(rows)
            break
        except (httpx.HTTPError, zipfile.BadZipFile, zlib.error, struct.error, OSError) as e:
            st[f"archive skipped ({type(e).__name__})"] += 1
        save(rows)
        if sum(st.values()) % 200 < len(want):
            print(f"  {dict(st)} | {bulk.asked} requests, {time.time() - t0:.0f}s", flush=True)
    return st
