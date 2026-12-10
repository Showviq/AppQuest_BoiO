"""Open Library monthly dumps, stream-filtered so the multi-GB files never touch disk.

1. editions dump → keep Bengali-language editions and any edition with a Bangladesh ISBN
   (group 984). Saved to .data/catalog/openlibrary/editions.jsonl
2. works dump    → keep works referenced by those editions.
3. authors dump  → keep authors referenced by those editions/works.
Then `load` puts all three into raw.record (ol_edition / ol_work / ol_author).
Open Library data is open; covers are served from covers.openlibrary.org.
"""
from __future__ import annotations

import json
import re
import time
import zlib
from pathlib import Path

import httpx

from ..db import DATA_DIR, upsert_raw

DUMP = "https://openlibrary.org/data/ol_dump_{kind}_latest.txt.gz"
UA = "BoiO-catalog/0.1 (Bangla book catalog)"
OUT = DATA_DIR / "openlibrary"
_BD_ISBN = re.compile(r'"(?:978-?)?984[-0-9X]{6,}"')


def _stream_lines(url: str):
    """Yield decompressed lines; on a dropped connection, resume with an HTTP Range request
    and keep feeding the same decompressor, so nothing is re-downloaded."""
    d = zlib.decompressobj(16 + zlib.MAX_WBITS)
    buf = b""
    got = 0
    total = 0
    failures = 0
    t0 = time.monotonic()
    while True:
        headers = {"User-Agent": UA}
        if got:
            headers["Range"] = f"bytes={got}-"
        try:
            with httpx.stream("GET", url, headers=headers, follow_redirects=True, timeout=120) as r:
                r.raise_for_status()
                if got and r.status_code != 206:
                    raise RuntimeError("server ignored Range; cannot resume")
                if not got:
                    total = int(r.headers.get("content-length", 0))
                for chunk in r.iter_bytes(1 << 20):
                    got += len(chunk)
                    buf += d.decompress(chunk)
                    *lines, buf = buf.split(b"\n")
                    yield from lines
                    if got // (256 << 20) != (got - len(chunk)) // (256 << 20):
                        rate = got / max(1, time.monotonic() - t0) / 1e6
                        print(f"  {got / 1e9:.2f}/{total / 1e9:.2f} GB  ({rate:.1f} MB/s)", flush=True)
            if total and got < total:
                raise httpx.ReadError("stream ended early")
            break
        except (httpx.TransportError, httpx.HTTPStatusError) as e:
            failures += 1
            if failures > 20:
                raise
            print(f"  ! connection dropped at {got / 1e9:.2f} GB ({e!r}); resuming in 30s", flush=True)
            time.sleep(30)
    buf += d.flush()
    if buf:
        yield buf


def _filter(kind: str, keep, out_name: str) -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    tmp = OUT / (out_name + ".part")
    n = 0
    with tmp.open("w", encoding="utf-8") as fh:
        for raw in _stream_lines(DUMP.format(kind=kind)):
            line = raw.decode("utf-8", "replace")
            parts = line.split("\t", 4)
            if len(parts) < 5 or not keep(parts[1], parts[4]):
                continue
            fh.write(parts[4] + "\n")
            n += 1
    tmp.replace(OUT / out_name)
    print(f"{kind}: kept {n}")
    return n


def fetch_editions() -> int:
    def keep(_key: str, js: str) -> bool:
        return '"/languages/ben"' in js or bool(_BD_ISBN.search(js))

    return _filter("editions", keep, "editions.jsonl")


def _keys_from(path: Path, fields: tuple[str, ...]) -> set[str]:
    keys: set[str] = set()
    for line in path.open(encoding="utf-8"):
        rec = json.loads(line)
        for f in fields:
            for item in rec.get(f) or []:
                k = item.get("key") if isinstance(item, dict) else None
                if k is None and isinstance(item, dict) and isinstance(item.get("author"), dict):
                    k = item["author"].get("key")
                if k:
                    keys.add(k)
    return keys


def fetch_works() -> int:
    wanted = _keys_from(OUT / "editions.jsonl", ("works",))
    print(f"works wanted: {len(wanted)}")
    return _filter("works", lambda key, _js: key in wanted, "works.jsonl")


def fetch_authors() -> int:
    wanted = _keys_from(OUT / "editions.jsonl", ("authors",)) | _keys_from(OUT / "works.jsonl", ("authors",))
    print(f"authors wanted: {len(wanted)}")
    return _filter("authors", lambda key, _js: key in wanted, "authors.jsonl")


def load(conn) -> None:
    for name, source in (("editions.jsonl", "ol_edition"), ("works.jsonl", "ol_work"), ("authors.jsonl", "ol_author")):
        path = OUT / name
        if not path.exists():
            print(f"skip {name} (not fetched)")
            continue

        def rows():
            for line in path.open(encoding="utf-8"):
                rec = json.loads(line)
                yield rec["key"], rec

        seen, changed = upsert_raw(conn, source, rows())
        print(f"{source}: {seen} records, {changed} new/changed")
