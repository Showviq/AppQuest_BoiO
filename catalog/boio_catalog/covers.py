"""Covers in Boi-O's own storage (D-061, RULES.md "Covers").

    python -m boio_catalog covers mirror [--limit N] [--all] [--workers 8]   fetch + shrink new covers (resumable)
    python -m boio_catalog covers apply                                      catalog.cover.file from clean.cover_file, refresh serving
    python -m boio_catalog covers push --bucket NAME [--profile P] [--dry]   upload new files to S3 (aws s3 sync)
    python -m boio_catalog covers stats
    python -m boio_catalog covers sources                                    covers-sources.csv beside COVER_DIR: which file came from where
    python -m boio_catalog covers photos [--top 2000]                        Wikidata portraits for popular authors (tiers: enrich)

Each source cover is fetched once, checked (decodes, not tiny, not blank, not a shared placeholder),
and stored as small WebP thumbnails named by the sha256 of the source bytes: <COVER_DIR>/<key>-<w>.webp
(w = WIDTHS). The names never change for the same image, so the files are cached for a year
(immutable). Low resolution on purpose: thumbnails for discovery, never a full-size copy.
Order: listed works by popularity first, so the covers readers see most arrive first.
"""
from __future__ import annotations

import argparse
import asyncio
import base64
import csv
import hashlib
import io
import os
import shutil
import subprocess
import threading
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import httpx

from . import ol_covers
from .db import DATA_DIR, SQL_DIR, connect
from .sources.wikipedia import CONTACT_ENV, DEFAULT_CONTACT

COVER_DIR = Path(os.environ.get("COVER_DIR") or DATA_DIR.parent / "covers")
# Rokomari covers with the watermark removed, under Rokomari's permission (D-061, 2026-12-21): same names as
# COVER_DIR. Only Rokomari covers are taken from it (its process also re-drew other images and damaged some
# text). SERVE_DIR holds what readers get: hard links, a clean copy for a Rokomari cover that has one, else ours.
CLEAN_DIR = Path(os.environ.get("COVER_CLEAN_DIR") or Path(COVER_DIR).parent / "covers_clean")
SERVE_DIR = Path(os.environ.get("COVER_SERVE_DIR") or Path(COVER_DIR).parent / "covers_serve")
WIDTHS = (128, 256)            # sm (rails, 2x of ~64 px) and md (book page, 2x of ~128 px); never upscaled
QUALITY = 70
MIN_SIDE = 80                  # smaller sources are icons or placeholders, not covers
PLACEHOLDER_WORKS = 5          # one image on this many different works = a "no cover" placeholder
# Wikimedia refuses (403) a client that names no contact: the public repository (D-069).
USER_AGENT = f"book-cover-thumbnails/1.0 (low-resolution covers; {(os.environ.get(CONTACT_ENV) or '').strip() or DEFAULT_CONTACT})"
# Publishers' own shops: seconds between covers, one at a time. The first refusal (403, 429) ends that shop for the run.
SHOPS = {"esales.banglaacademy.gov.bd": 0.5, "uplbooks.com": 0.5, "www.uplbooks.com": 0.5, "oitijjhya.com": 0.5,
         "assets.professorsprokashon.com": 0.5, "www.prothoma.com": 5.0,
         **dict.fromkeys(("admin.somoy.com", "anindyaprokash.com", "mowlabrothers.com", "www.utsoprokashan.com", "shahityaprakash.com.bd",
                          "anupranon.com", "adarsha.bd", "gyankoshprokashoni.com", "ftp.guardianpubs.com",
                          "bucketstore7.s3-ap-southeast-2.amazonaws.com"), 0.5)}
# Books printed wider than tall: shown whole and upright in the portrait frame (portrait_frame). Named one by one, after
# a look at the picture: most landscape images on a shop's page are banners and logos.
LANDSCAPE = {"https://assets.professorsprokashon.com/kathaprokash/images/product/98f2abb24c0eee386eecdff9787af5b4.jpg"}   # ড'য়লির ঢাকা
# Open Library cover numbers, looked at on 2026-12-28 (41 of 94 wide ones: picture books, mostly; the rest were photos of people,
# title pages, unfolded jackets)
LANDSCAPE |= {ol_covers.URL.format(n) for n in (
    14324, 15398, 24970, 48152, 104584, 104604, 114311, 114486, 116426, 786251, 1056250, 1199659, 9259505,
    9324327, 9324330, 10135046, 10330403, 10646675, 10646697, 10646808, 10959591, 11318215, 11383681, 11451646, 11677441, 11696976,
    12589773, 12710053, 12798899, 12799933, 13080299, 13257818, 13282906, 13865530, 14516674, 14584367, 14951803, 15256060, 15256094,
    15256111, 15275121)}
# Per host: at most this many requests at once (Open Library asks for gentle use; Wikimedia's robot
# policy refuses bursts with 403), and a pause after each request.
HOST_LIMIT = {"covers.openlibrary.org": 2, "upload.wikimedia.org": 1,
              **dict.fromkeys(SHOPS, 1)}
HOST_DELAY = {"upload.wikimedia.org": 0.5, **SHOPS}
DEFAULT_LIMIT = 6
RETRY_AFTER_DAYS = 7           # an error is tried again after this long (3 tries at most)


def ensure(conn) -> None:
    conn.execute((SQL_DIR / "019_covers.sql").read_text(encoding="utf-8"))
    conn.commit()


def path_of(key: str, width: int) -> Path:
    return COVER_DIR / f"{key}-{width}.webp"


# ───────────── processing (pure: bytes in, files out) ─────────────

# A photo's square crop, version in the key (a new crop rule makes new files, never a changed one under
# a cached URL).
PHOTO_CROP = b"face-square-1"


def _face(rgb):
    """The largest face (x, y, w, h), frontal first then profile (either way round); None if none."""
    import cv2
    import numpy as np
    g = cv2.equalizeHist(cv2.cvtColor(np.asarray(rgb), cv2.COLOR_RGB2GRAY))
    min_side = max(24, min(g.shape) // 8)
    for name in ("haarcascade_frontalface_default.xml", "haarcascade_profileface.xml"):
        det = cv2.CascadeClassifier(cv2.data.haarcascades + name)
        for flip in (False, True) if "profile" in name else (False,):
            img = cv2.flip(g, 1) if flip else g
            found = det.detectMultiScale(img, scaleFactor=1.1, minNeighbors=6, minSize=(min_side, min_side))
            if len(found):
                x, y, w, h = max(found, key=lambda f: f[2] * f[3])
                return (g.shape[1] - x - w if flip else x), y, w, h
    return None


def face_square(rgb) -> tuple[int, int, int, int]:
    """The square to show in a round frame: around the face (face centre a little above the middle, a
    small face zoomed in to about head and shoulders), kept inside the picture, so a head the photo
    itself cuts stays cut. No face found: the top square, centred across."""
    w, h = rgb.size
    side = min(w, h)
    f = _face(rgb)
    if f is None:
        left, top = (w - side) // 2, 0
    else:
        fx, fy, fw, fh = f
        side = max(min(side, round(fw * 2.6)), min(side, 2 * MIN_SIDE))
        cx, cy = fx + fw / 2, fy + fh / 2
        left = round(min(max(cx - side / 2, 0), w - side))
        top = round(min(max(cy - side * 0.45, 0), h - side))
    return left, top, left + side, top + side


# Rokomari's "no cover" picture (a blank blue book with its logo), 8x12 RGB. The store saves it again and again
# as slightly different files, on 1-4 books each, so counting equal files (mark_placeholders) misses it.
# Measured over all 95,718 covers, 2026-12-24: its 13 versions differ from each other by at most 13, the nearest
# real cover by 23.
_BLANK_BOOK = base64.b64decode(
    "jcLQpKaylsnXk8jWk8fUkMTUjMTSkL7JXbzUYsDWYcDXXL3VVrjSTrPQQq7MdrTEY8DXaMfcZ8bcY8HYWrrUUbXQRa/OeLTFZMLZ"
    "a8neasjdZcPaW7zUU7bSRq/OeLTFYsDXaMbdZMPZXbzTVrjRUrXRRa/OeLXFYbzUZMLZYL7VWrjQU7TPT7TQRK/MeLTFW7fSXLzV"
    "V7jRUrLMT7LPSK/OP63Md7PGT7LOUbTQTrHNSq/MRa7NPqzLNqfKdLLEQ6zLRK/ORK/OQa3NPKzMN6jLL6THcrHDOKfJOanLOKrM"
    "N6jKNKfJLqTHKaLFcbHDL6PFLqbHLqXGLaPGKqLFKKDCJ5/Cb7HCl8zckqa5ls3dl8zdl8zclszcl8zcz+bs")
BLANK_BOOK_DIFF = 17
BLANK_BOOK_NOTE = "store's blank book"


def is_blank_book(rgb) -> bool:
    from PIL import Image
    px = rgb.convert("RGB").resize((8, 12), Image.BOX).tobytes()
    return sum(abs(a - b) for a, b in zip(px, _BLANK_BOOK)) / len(px) < BLANK_BOOK_DIFF


SQUARE = 0.88                            # height / width from here to 1.1 is a square cover
LANDSCAPE_FRAME = b"landscape-frame-1"   # in the key, as PHOTO_CROP


def portrait_frame(rgb):
    """A landscape cover, whole, in the middle of a 2:3 frame; the bands above and below are the cover itself, blurred."""
    from PIL import Image, ImageFilter, ImageOps
    w = max(WIDTHS)
    size = (w, w * 3 // 2)
    out = ImageOps.fit(rgb, size, Image.LANCZOS).filter(ImageFilter.GaussianBlur(w // 18))
    cover = rgb.resize((w, round(rgb.height * w / rgb.width)), Image.LANCZOS)
    out.paste(cover, (0, (size[1] - cover.height) // 2))
    return out


def shrink(data: bytes, kind: str = "cover") -> dict:
    """Source bytes → {status, key, width, height, bytes, note}; writes the WebP files when ok.
    kind "cover": portrait, scaled by width. kind "open library": as cover, and a square one is framed whole. kind "landscape": a cover named in LANDSCAPE (portrait_frame). kind "photo" (an author's portrait): a square around the
    face (face_square), for the round frame."""
    from PIL import Image, ImageStat, UnidentifiedImageError
    try:
        im = Image.open(io.BytesIO(data))
        im.load()
    except (UnidentifiedImageError, OSError, ValueError) as e:
        return {"status": "broken", "note": f"not an image: {type(e).__name__}"}
    w, h = im.size
    if min(w, h) < MIN_SIDE:
        return {"status": "placeholder", "width": w, "height": h, "note": f"tiny {w}x{h}"}
    if kind == "open library" and h / w < 1.1:         # square: picture books, audio boxes; wider: often a photo or a T-shirt, so looked at
        kind = "landscape" if h / w >= SQUARE else kind
    if kind in ("cover", "open library") and not 1.1 <= h / w <= 2.2:   # covers are portrait; a square or landscape image is a logo or banner
        return {"status": "placeholder", "width": w, "height": h, "note": f"not portrait {w}x{h}"}
    rgb = im.convert("RGB")
    if max(ImageStat.Stat(rgb.convert("L")).stddev) < 6:
        return {"status": "placeholder", "width": w, "height": h, "note": "blank"}
    if kind in ("cover", "open library") and is_blank_book(rgb):
        return {"status": "placeholder", "width": w, "height": h, "note": BLANK_BOOK_NOTE}
    if kind == "photo":
        rgb = rgb.crop(face_square(rgb))
        w2, h2 = rgb.size
        key = hashlib.sha256(PHOTO_CROP + data).hexdigest()[:20]
    elif kind == "landscape":
        rgb = portrait_frame(rgb)
        w2, h2 = rgb.size
        key = hashlib.sha256(LANDSCAPE_FRAME + data).hexdigest()[:20]
    else:
        w2, h2 = w, h
        key = hashlib.sha256(data).hexdigest()[:20]
    key = f"{key[:2]}/{key}"
    total = 0
    for tw in WIDTHS:
        p = path_of(key, tw)
        if not p.exists():
            p.parent.mkdir(parents=True, exist_ok=True)
            side = w2   # covers: by width; photos are square
            out = rgb if side <= tw else rgb.resize((round(w2 * tw / side), round(h2 * tw / side)), Image.LANCZOS)
            # unique temp name: two URLs with the same image can be processed at the same time
            tmp = p.with_name(f"{p.stem}.{os.getpid()}.{threading.get_ident()}.tmp")
            out.save(tmp, "WEBP", quality=QUALITY, method=6)
            try:
                tmp.replace(p)
            except PermissionError:   # Windows: the other writer holds it; its copy is the same image
                tmp.unlink(missing_ok=True)
                if not p.exists():
                    raise
        total += p.stat().st_size
    return {"status": "ok", "key": key, "width": w, "height": h, "bytes": total}


# ───────────── mirror ─────────────

def candidates(conn, limit: int | None, everything: bool) -> list[tuple[str, str]]:
    """(url, source) not mirrored yet: author photos shown on pages first (few), then covers of listed
    works by popularity (unlisted too with --all)."""
    photos = conn.execute("""
      SELECT DISTINCT p.profile->'photo'->>'url',
             CASE WHEN p.profile->'photo'->>'source' = 'publisher' THEN 'publisher_photo' ELSE 'commons' END
      FROM catalog.person p
      LEFT JOIN clean.cover_file f ON f.url = p.profile->'photo'->>'url'
      WHERE p.profile->'photo'->>'url' IS NOT NULL AND (f.url IS NULL OR (f.status = 'error' AND f.tries < 3))""").fetchall()
    return photos + _cover_candidates(conn, limit, everything)


def _cover_candidates(conn, limit: int | None, everything: bool) -> list[tuple[str, str]]:
    q = f"""
      SELECT c.url, min(c.source)
      FROM catalog.cover c
      JOIN catalog.edition e ON e.id = c.edition_id
      JOIN serving.book_search b ON b.work_id = e.work_id
      LEFT JOIN clean.cover_file f ON f.url = c.url
      WHERE (f.url IS NULL OR (f.status = 'error' AND f.tries < 3
                               AND f.fetched_at < now() - interval '{RETRY_AFTER_DAYS} days'))
        {"" if everything else "AND b.visibility = 'listed'"}
      GROUP BY c.url
      ORDER BY bool_or(b.visibility = 'listed') DESC, max(b.popularity) DESC NULLS LAST, c.url
      {"LIMIT %s" if limit else ""}"""
    return conn.execute(q, (limit,) if limit else ()).fetchall()


async def _fetch_all(items, workers: int, on_done) -> None:
    sems: dict[str, asyncio.Semaphore] = {}
    total = asyncio.Semaphore(workers)
    loop = asyncio.get_running_loop()
    refused: set[str] = set()
    async with httpx.AsyncClient(headers={"User-Agent": USER_AGENT}, timeout=30, follow_redirects=True,
                                 limits=httpx.Limits(max_connections=workers * 2)) as client:
        async def one(url: str, source: str):
            host = httpx.URL(url).host
            sem = sems.setdefault(host, asyncio.Semaphore(HOST_LIMIT.get(host, DEFAULT_LIMIT)))
            async with sem, total:   # the host's turn first: a slow host then never holds the places of the others
                if host in refused:
                    return   # not asked and not recorded: a later run takes it
                res = {"status": "error", "note": "no response"}
                for attempt in range(3):
                    try:
                        r = await client.get(url)
                    except httpx.HTTPError as e:
                        res = {"status": "error", "note": type(e).__name__}
                        await asyncio.sleep(2 * (attempt + 1))
                        continue
                    await asyncio.sleep(HOST_DELAY.get(host, 0))
                    if r.status_code in (403, 429, 500, 502, 503, 504):   # 403: Wikimedia's rate limit
                        res = {"status": "error", "http_status": r.status_code, "note": "retry later"}
                        if host in SHOPS and r.status_code in (403, 429):
                            refused.add(host)
                            print(f"{host} refused ({r.status_code}): its other covers wait for a later run", flush=True)
                            break
                        await asyncio.sleep(float(r.headers.get("retry-after") or 5 * (attempt + 1)))
                        continue
                    if r.status_code != 200:
                        res = {"status": "broken", "http_status": r.status_code, "note": f"HTTP {r.status_code}"}
                        break
                    try:
                        res = await loop.run_in_executor(None, shrink, r.content, "photo" if source in ("commons", "publisher_photo")
                                                         else "landscape" if url in LANDSCAPE else "cover")
                    except OSError as e:   # a disk error on one file never stops the run (retried later)
                        res = {"status": "error", "note": f"store: {type(e).__name__}"}
                    res["http_status"] = 200
                    break
            on_done(url, source, res)
        await asyncio.gather(*(one(u, s) for u, s in items))


def _save(conn, rows: list) -> None:
    with conn.cursor() as cur:
        cur.executemany(
            """INSERT INTO clean.cover_file (url, source, status, key, width, height, bytes, http_status, note)
               VALUES (%(url)s, %(source)s, %(status)s, %(key)s, %(width)s, %(height)s, %(bytes)s, %(http_status)s, %(note)s)
               ON CONFLICT (url) DO UPDATE SET status = excluded.status, key = excluded.key, width = excluded.width,
                 height = excluded.height, bytes = excluded.bytes, http_status = excluded.http_status,
                 note = excluded.note, tries = clean.cover_file.tries + 1, fetched_at = now()""",
            [{"key": None, "width": None, "height": None, "bytes": None, "http_status": None, "note": None, **r} for r in rows])
    conn.commit()


def mark_placeholders(conn) -> int:
    """One image on PLACEHOLDER_WORKS+ different works is a store's "no cover" picture, not a cover."""
    n = conn.execute("""
      UPDATE clean.cover_file f SET status = 'placeholder', note = 'same image on ' || s.works || ' works'
      FROM (SELECT f2.key, count(DISTINCT e.work_id) AS works
            FROM clean.cover_file f2 JOIN catalog.cover c ON c.url = f2.url JOIN catalog.edition e ON e.id = c.edition_id
            WHERE f2.status = 'ok' GROUP BY f2.key HAVING count(DISTINCT e.work_id) >= %s) s
      WHERE f.key = s.key AND f.status = 'ok'""", (PLACEHOLDER_WORKS,)).rowcount
    conn.commit()
    return n


def mark_blank_books(conn, workers: int = 8) -> int:
    """is_blank_book over the copies already stored (about 2 minutes); new ones are checked in shrink."""
    from PIL import Image
    keys = [k for k, in conn.execute("SELECT DISTINCT key FROM clean.cover_file WHERE status = 'ok' AND source = 'rokomari' AND key IS NOT NULL")]
    conn.commit()

    def blank(key: str) -> bool:
        try:
            with Image.open(path_of(key, WIDTHS[0])) as im:
                return is_blank_book(im)
        except OSError:
            return False

    with ThreadPoolExecutor(workers) as ex:
        found = [k for k, b in zip(keys, ex.map(blank, keys)) if b]
    n = conn.execute("UPDATE clean.cover_file SET status = 'placeholder', note = %s WHERE key = ANY(%s) AND status = 'ok'", (BLANK_BOOK_NOTE, found)).rowcount
    conn.commit()
    print(f"covers blanks: {len(keys):,} pictures read, {len(found)} are the {BLANK_BOOK_NOTE}, at {n} addresses")
    return n


def mirror(conn, limit: int | None = None, everything: bool = False, workers: int = 8) -> Counter:
    ensure(conn)
    # Open Library asks not to crawl its cover service: those come from its bulk files (`covers ol`)
    items = [x for x in candidates(conn, None, everything) if ol_covers.cover_id(x[0]) is None][:limit]
    print(f"covers mirror: {len(items):,} to fetch into {COVER_DIR}")
    COVER_DIR.mkdir(parents=True, exist_ok=True)
    stats: Counter = Counter()
    batch: list = []
    t0 = time.monotonic()

    def done(url, source, res):
        stats[res["status"]] += 1
        batch.append({"url": url, "source": source, **res})
        if len(batch) >= 200:
            _save(conn, batch)
            batch.clear()
            n = sum(stats.values())
            print(f"  {n:,}/{len(items):,}  {dict(stats)}  {n / (time.monotonic() - t0):.1f}/s")

    conn.commit()                              # no read left open: a build's swap would wait for it
    asyncio.run(_fetch_all(items, workers, done))   # every site in one queue: a slow one never holds up the rest
    if batch:
        _save(conn, batch)
    stats["placeholder (shared image)"] = mark_placeholders(conn)
    print(f"covers mirror: {dict(stats)} in {time.monotonic() - t0:.0f}s")
    return stats


def mirror_ol(conn, minutes: float, limit: int | None = None) -> Counter:
    ensure(conn)
    items = [x for x in candidates(conn, None, False) if ol_covers.cover_id(x[0]) is not None][:limit]
    conn.commit()
    print(f"covers ol: {len(items):,} covers without a copy", flush=True)

    def save(rows):
        for r in rows:
            for k in ("key", "width", "height", "bytes", "note"):
                r.setdefault(k, None)
        if rows:
            _save(conn, rows)
    stats = ol_covers.mirror(items, USER_AGENT, lambda data, url: shrink(data, "landscape" if url in LANDSCAPE else "open library"), save, minutes)
    stats["placeholder (shared image)"] = mark_placeholders(conn)
    print(f"covers ol: {dict(stats)}")
    return stats


# ───────────── apply ─────────────

_PM_DDL = """CREATE TABLE IF NOT EXISTS clean.publisher_media (site text NOT NULL, kind text NOT NULL, source_id text NOT NULL,
  entity_type text NOT NULL, entity_id uuid NOT NULL, url text NOT NULL, page text, note text,
  PRIMARY KEY (site, kind, source_id, entity_id))"""   # same as sources/publisher_sites.DDL


# Covers taken down (cover_block decisions, D-078). A rights holder's removal names the stored copy and the
# edition too: the same picture under another URL, or a new source's cover of that edition, stays out.
_BLOCKED = """d.kind = 'cover_block' AND d.revoked_at IS NULL"""


def drop_blocked(conn) -> int:
    return conn.execute(f"""
      DELETE FROM catalog.cover c USING catalog.decision d
      WHERE {_BLOCKED} AND (c.url = d.data->>'url' OR c.file = d.data->>'file' OR c.edition_id::text = d.data->>'edition')""").rowcount


def blocked_keys(conn) -> set[str]:
    return {k for (k,) in conn.execute(f"SELECT DISTINCT d.data->>'file' FROM catalog.decision d WHERE {_BLOCKED} AND d.data->>'file' IS NOT NULL")}


def apply_photos(conn) -> tuple[int, int]:
    """Author photos in catalog.person.profile: the publishers' ones, then the key of our stored copy, which is what lists
    show. `enrich apply` writes profiles anew, so it calls this too (no commit). Returns (publisher photos, copies set)."""
    # publishers' author photos: for people with no other photo (a Wikidata one stays). Shown for living
    # authors too: the publisher shows them publicly as its author (D-061)
    pph_n = conn.execute("""
      UPDATE catalog.person p SET profile = p.profile || jsonb_build_object('photo',
               jsonb_build_object('url', m.url, 'page', m.page, 'license', NULL, 'artist', NULL, 'source', 'publisher'))
      FROM (SELECT DISTINCT ON (entity_id) entity_id, url, page FROM clean.publisher_media
            WHERE kind = 'photo' ORDER BY entity_id, site) m
      WHERE p.id = m.entity_id AND (NOT p.profile ? 'photo' OR p.profile->'photo'->>'source' = 'publisher')
        AND p.profile->'photo'->>'url' IS DISTINCT FROM m.url""").rowcount
    # author photos: profile.photo.copy = our copy (the app shows the outside URL until it exists;
    # photo.file is the Commons file name)
    photo_n = conn.execute("""
      UPDATE catalog.person p SET profile = jsonb_set(p.profile, '{photo,copy}', to_jsonb(f.key))
      FROM clean.cover_file f
      WHERE f.url = p.profile->'photo'->>'url' AND f.status = 'ok'
        AND p.profile->'photo'->>'copy' IS DISTINCT FROM f.key""").rowcount
    return pph_n, photo_n


def apply(conn, refresh: bool = True) -> dict:
    """catalog.cover.file from clean.cover_file; a cover found to be a placeholder or broken is dropped
    (it is not a cover). Run by build after the swap, and after each mirror run."""
    ensure(conn)
    conn.execute(_PM_DDL)
    conn.commit()
    with conn.transaction():
        # publishers' own covers (sources/publisher_sites.py): source 'publisher', one per edition
        # (a cover that came with a purok record is build's)
        conn.execute("""DELETE FROM catalog.cover WHERE source = 'publisher' AND url NOT IN
                        (SELECT data->>'cover' FROM raw.record WHERE source = 'purok' AND data ? 'cover')""")
        pub_n = conn.execute("""
          INSERT INTO catalog.cover (edition_id, source, rights, url)
          SELECT DISTINCT ON (m.entity_id) m.entity_id, 'publisher', 'publisher_site', m.url
          FROM clean.publisher_media m JOIN catalog.edition e ON e.id = m.entity_id
          WHERE m.kind = 'cover' ORDER BY m.entity_id, m.site ON CONFLICT DO NOTHING""").rowcount
        gone_n = enforce_takedowns(conn)
        set_n = conn.execute("""
          UPDATE catalog.cover c SET file = f.key FROM clean.cover_file f
          WHERE f.url = c.url AND f.status = 'ok' AND c.file IS DISTINCT FROM f.key""").rowcount
        clear_n = conn.execute("""
          UPDATE catalog.cover c SET file = NULL
          WHERE c.file IS NOT NULL AND NOT EXISTS
                (SELECT 1 FROM clean.cover_file f WHERE f.url = c.url AND f.status = 'ok')""").rowcount
        drop_n = conn.execute("""
          DELETE FROM catalog.cover c USING clean.cover_file f
          WHERE f.url = c.url AND f.status IN ('placeholder', 'broken', 'rejected')""").rowcount
        block_n = drop_blocked(conn)
        pph_n, photo_n = apply_photos(conn)
    conn.commit()
    delete_unused_files(conn)
    st = {"publisher covers": pub_n, "taken down": gone_n + block_n, "publisher photos": pph_n, "file set": set_n, "file cleared": clear_n,
          "dropped (placeholder/broken/rejected)": drop_n, "photos set": photo_n}
    if refresh and (set_n or clear_n or drop_n or pub_n or gone_n or block_n):   # photos are read from catalog.person directly
        from .build import refresh_serving
        t = time.monotonic()
        refresh_serving(conn)
        st["serving refreshed s"] = round(time.monotonic() - t)
    print(f"covers apply: {st}")
    return st


# ───────────── takedown ─────────────
# A publisher (or anyone with the rights) asks: its covers go, from every source, and never come back at a build.

_TAKEDOWN_DDL = """CREATE TABLE IF NOT EXISTS clean.cover_takedown (
  id serial PRIMARY KEY, scope text NOT NULL CHECK (scope IN ('url', 'work', 'publisher', 'site')), value text NOT NULL,
  reason text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), revoked_at timestamptz)"""


def _taken(conn, tid: int | None = None) -> int:
    """Temp table _taken: (edition, url, takedown) of every stored cover under a live takedown. Returns the covers."""
    conn.execute("DROP TABLE IF EXISTS _taken")
    conn.execute("CREATE TEMP TABLE _taken (edition_id uuid, url text, t int) ON COMMIT DROP")
    for t, scope, value in conn.execute("SELECT id, scope, value FROM clean.cover_takedown WHERE revoked_at IS NULL AND (%s::int IS NULL OR id = %s)",
                                        (tid, tid)).fetchall():
        if scope in ("work", "publisher"):   # merged since: the page it is now
            new = conn.execute("SELECT new_id FROM catalog.redirect WHERE old_id = %s::uuid", (value,)).fetchone()
            conn.execute(f"INSERT INTO _taken SELECT c.edition_id, c.url, %s FROM catalog.edition e JOIN catalog.cover c ON c.edition_id = e.id "
                         f"WHERE e.{scope}_id = %s::uuid", (t, new[0] if new else value))
        elif scope == "url":
            conn.execute("INSERT INTO _taken SELECT edition_id, url, %s FROM catalog.cover WHERE url = %s", (t, value))
        else:
            conn.execute("INSERT INTO _taken SELECT edition_id, url, %s FROM catalog.cover "
                         "WHERE split_part(split_part(url, '://', 2), '/', 1) = %s", (t, value))
    return conn.execute("SELECT count(DISTINCT url) FROM _taken").fetchone()[0]


def enforce_takedowns(conn) -> int:
    """Covers under a live takedown leave the catalog; their files are marked rejected (no commit)."""
    conn.execute(_TAKEDOWN_DDL)
    if not _taken(conn):
        return 0
    conn.execute("""INSERT INTO clean.cover_file (url, source, status, note)
                    SELECT DISTINCT ON (k.url) k.url, c.source, 'rejected', 'takedown ' || k.t FROM _taken k JOIN catalog.cover c USING (edition_id, url)
                    ORDER BY k.url, k.t
                    ON CONFLICT (url) DO UPDATE SET status = 'rejected', note = excluded.note""")
    return conn.execute("DELETE FROM catalog.cover c USING _taken k WHERE k.edition_id = c.edition_id AND k.url = c.url").rowcount


def _taken_keys(conn) -> list[str]:
    """Files only a taken-down cover used (one image can stand at two addresses)."""
    return [k for (k,) in conn.execute("""
        SELECT DISTINCT f.key FROM clean.cover_file f WHERE f.status = 'rejected' AND f.note LIKE 'takedown %' AND f.key IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM clean.cover_file o WHERE o.key = f.key AND o.status = 'ok')""")]


def delete_unused_files(conn) -> int:
    n = 0
    for key in _taken_keys(conn):
        for d in (Path(COVER_DIR), CLEAN_DIR, SERVE_DIR):
            for w in WIDTHS:
                p = d / f"{key}-{w}.webp"
                if p.exists():
                    p.unlink()
                    n += 1
    return n


def takedown(conn, scope: str, value: str, reason: str) -> int:
    conn.execute(_TAKEDOWN_DDL)
    tid = conn.execute("INSERT INTO clean.cover_takedown (scope, value, reason) VALUES (%s, %s, %s) RETURNING id",
                       (scope, value, reason)).fetchone()[0]
    print(f"takedown {tid}: {_taken(conn, tid)} covers of {scope} {value}")
    return tid


def restore(conn, tid: int) -> int:
    """Undo a takedown: its covers can be fetched again (the next build and mirror bring them back)."""
    if not conn.execute("UPDATE clean.cover_takedown SET revoked_at = now() WHERE id = %s AND revoked_at IS NULL", (tid,)).rowcount:
        raise SystemExit(f"no live takedown {tid}")
    return conn.execute("DELETE FROM clean.cover_file WHERE status = 'rejected' AND note = %s", (f"takedown {tid}",)).rowcount


# ───────────── which file came from where ─────────────

SOURCE_COLUMNS = ("file", "source", "site", "publisher", "title", "original_size", "fetched", "clean_copy", "url")


def _files() -> set[str]:
    """Keys of the stored pictures ("27/27eec5…")."""
    root = Path(COVER_DIR)
    return {f"{d.name}/{f.name.rsplit('-', 1)[0]}" for d in os.scandir(root) if d.is_dir()
            for f in os.scandir(d.path) if f.name.endswith(".webp")}


def sources_csv(conn, path: Path | None = None) -> Counter:
    """covers-sources.csv, made again from clean.cover_file: a line per stored picture and address it came from. The
    names on disk are only hashes. A file no record names is listed as "not recorded", so nothing is hidden."""
    path = Path(path or Path(COVER_DIR).parent / "covers-sources.csv")
    rows = conn.execute("""
      SELECT f.key, f.source, split_part(f.url, '/', 3), min(coalesce(p.name_bn, p.name_en)), min(e.title),
             f.width || 'x' || f.height, f.fetched_at::date, f.url
      FROM clean.cover_file f LEFT JOIN catalog.cover c ON c.url = f.url LEFT JOIN catalog.edition e ON e.id = c.edition_id
      LEFT JOIN catalog.publisher p ON p.id = e.publisher_id
      WHERE f.key IS NOT NULL AND f.status = 'ok' GROUP BY f.url ORDER BY f.source, 3, f.key""").fetchall()
    conn.commit()
    files, n = _files(), Counter()
    lost = files - {r[0] for r in rows}
    rejected = {k for k, in conn.execute("SELECT DISTINCT key FROM clean.cover_file WHERE key IS NOT NULL AND status <> 'ok'")}
    conn.commit()
    tmp = path.with_suffix(".tmp")
    with open(tmp, "w", encoding="utf-8-sig", newline="") as fh:   # the mark lets Excel read Bangla
        w = csv.writer(fh)
        w.writerow(SOURCE_COLUMNS)
        for key, source, site, house, title, size, day, url in rows:
            if key in files:
                clean = "yes" if source == "rokomari" and (CLEAN_DIR / f"{key}-{WIDTHS[-1]}.webp").exists() else ""
                w.writerow((key, source, site, house, title, size, day, clean, url))
                n[source] += 1
        for key in sorted(lost):
            kind = "not used (placeholder or taken down)" if key in rejected else "not recorded"
            w.writerow((key, kind, *[""] * (len(SOURCE_COLUMNS) - 2)))
            n[kind] += 1
    try:
        tmp.replace(path)
    except PermissionError:   # open in Excel: the new list waits beside it
        path = tmp
    print(f"covers sources: {dict(n)} → {path}")
    return n


# ───────────── author photos: find ─────────────

PHOTO_TAG = "open:photos"


def photos_find(conn, top: int) -> dict:
    """Wikidata P18 portraits for the main authors of the most popular listed works (D-061, RULES.md
    "Author profiles"): profiles not fetched yet are fetched (Wikimedia, polite), then each person with
    no photo row gets one. Public domain / CC0 → tier 2 (shown); other free licences and living people
    → tier 3 (stored only: a credit line and the privacy rule decide). Then `enrich apply` + `covers mirror`."""
    from .enrich import insert, is_living, photo_of
    from .sources import wikiprofile as wp
    from .sources.wikipedia import Client
    people = conn.execute("""
      SELECT p.id::text, p.wikidata_qid FROM catalog.person p
      JOIN serving.work_author wa ON wa.person_id = p.id AND wa.main
      JOIN serving.book_search b ON b.work_id = wa.work_id AND b.visibility = 'listed'
      WHERE p.wikidata_qid IS NOT NULL
      GROUP BY 1, 2 ORDER BY sum(b.popularity) DESC, 1 LIMIT %s""", (top,)).fetchall()
    have = {r[0] for r in conn.execute(
        "SELECT source_id FROM raw.record WHERE source = 'wikidata_profile' AND source_id = ANY(%s)", ([q for _, q in people],))}
    need = sorted({q for _, q in people} - have)
    n = Counter({"people": len(people), "profiles fetched": 0})
    if need:
        n["profiles fetched"] = wp.fetch_profiles(conn, Client(), need)["profiles"]
        conn.commit()
    profs = dict(conn.execute("SELECT source_id, data FROM raw.record WHERE source = 'wikidata_profile' AND source_id = ANY(%s)",
                              ([q for _, q in people],)).fetchall())
    has = {str(r[0]) for r in conn.execute(
        "SELECT entity_id FROM catalog.enrichment WHERE entity_type = 'person' AND field = 'photo' AND entity_id = ANY(%s::uuid[])",
        ([p for p, _ in people],))}   # revoked ones too: a revoked photo is not offered again
    for pid, q in people:
        prof = profs.get(q)
        if pid in has or not prof:
            continue
        ph = photo_of(prof)
        if not ph:
            n["no free photo"] += 1
            continue
        tier = 3 if is_living(prof) else ph[0]
        insert(conn, "person", pid, "photo", None, ph[1], tier, PHOTO_TAG)
        n[f"photo tier {tier}" + (" (living)" if is_living(prof) else "")] += 1
    conn.commit()
    print(f"photos find: {dict(n)}")
    return n


# ───────────── push / stats ─────────────

def _listing(root: Path) -> dict[str, tuple[int, int]]:
    """Every file below a folder, by its path from there: (size, time changed)."""
    out, todo = {}, [(root, "")]
    while todo:
        folder, at = todo.pop()
        if not folder.is_dir():
            continue
        with os.scandir(folder) as it:
            for e in it:
                if e.is_dir():
                    todo.append((Path(e.path), f"{at}{e.name}/"))
                else:
                    st = e.stat()
                    out[at + e.name] = (st.st_size, st.st_mtime_ns)
    return out


def link_served(conn) -> dict:
    """SERVE_DIR ← hard links (no extra disk): each stored file, its clean copy for a Rokomari cover.
    A cover taken down leaves the folder (our own copy stays, so an undone removal needs no new fetch)."""
    n = {"clean": 0, "ours": 0, "unchanged": 0, "taken down": 0}
    blocked = blocked_keys(conn)
    for key in blocked:
        for w in WIDTHS:
            f = SERVE_DIR / f"{key}-{w}.webp"
            if f.exists():
                f.unlink()
                n["taken down"] += 1
    # one listing per folder instead of opening 200,000 files: two names of one file show the same size and time
    clean_dir, own_dir, served = _listing(CLEAN_DIR), _listing(Path(COVER_DIR)), _listing(SERVE_DIR)
    for key, source in conn.execute("SELECT key, source FROM clean.cover_file WHERE status = 'ok' AND key IS NOT NULL"):
        if key in blocked:
            continue
        for w in WIDTHS:
            name = f"{key}-{w}.webp"
            clean = source == "rokomari" and name in clean_dir
            have = clean_dir[name] if clean else own_dir.get(name)
            if not have:
                continue
            if served.get(name) == have:
                n["unchanged"] += 1
                continue
            src, dst = (CLEAN_DIR if clean else Path(COVER_DIR)) / name, SERVE_DIR / name
            dst.parent.mkdir(parents=True, exist_ok=True)
            tmp = dst.with_name(dst.name + ".lnk")
            tmp.unlink(missing_ok=True)
            os.link(src, tmp)
            tmp.replace(dst)
            n["clean" if clean else "ours"] += 1
    print("covers serve:", n)
    return n


def push(bucket: str, profile: str | None, dry: bool) -> None:
    """SERVE_DIR → s3://bucket/ (relinked first). Compares size and time, so a file whose served copy
    changed (a clean copy arriving) goes up again under its name. Covers taken down are deleted there."""
    aws = shutil.which("aws")
    if not aws:
        raise SystemExit("aws CLI not found")
    conn = connect()
    link_served(conn)
    cmd = [aws, "s3", "sync", str(SERVE_DIR), f"s3://{bucket}/", "--exclude", "*", "--include", "*.webp",
           "--content-type", "image/webp", "--cache-control", "public, max-age=31536000, immutable",
           "--only-show-errors"]
    if profile:
        cmd += ["--profile", profile]
    if dry:
        cmd.append("--dryrun")
    print("covers push:", " ".join(cmd))
    subprocess.run(cmd, check=True)
    # sync never deletes: covers taken down, by command or by staff for a rights holder, leave the bucket here
    gone = sorted({*_taken_keys(conn), *blocked_keys(conn)})
    for key in gone:
        for w in WIDTHS:
            rm = [aws, "s3", "rm", f"s3://{bucket}/{key}-{w}.webp", "--only-show-errors", *(["--profile", profile] if profile else [])]
            subprocess.run(rm + (["--dryrun"] if dry else []), check=True)
    if gone:
        print(f"covers push: {len(gone)} taken-down covers removed. The CDN keeps copies: invalidate these paths:")
        print("  " + " ".join(f"/{k}-*" for k in gone[:50]))

def stats(conn) -> None:
    ensure(conn)
    for row in conn.execute("""SELECT source, status, count(*), round(sum(bytes) / 1e6, 1) AS mb
                               FROM clean.cover_file GROUP BY 1, 2 ORDER BY 1, 2"""):
        print("  file", *row)
    row = conn.execute("""
      SELECT count(*), count(*) FILTER (WHERE cover_url IS NOT NULL),
             count(*) FILTER (WHERE visibility = 'listed'), count(*) FILTER (WHERE visibility = 'listed' AND cover_url IS NOT NULL)
      FROM serving.book_search""").fetchone()
    print(f"  works with a cover: {row[1]:,} of {row[0]:,}; listed {row[3]:,} of {row[2]:,}")
    row = conn.execute("""SELECT count(*) FILTER (WHERE profile ? 'photo'), count(*) FILTER (WHERE profile->'photo' ? 'copy')
                          FROM catalog.person""").fetchone()
    print(f"  author photos shown: {row[0]:,} ({row[1]:,} from our storage)")


def main(argv: list[str]) -> None:
    p = argparse.ArgumentParser(prog="boio_catalog covers")
    sub = p.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("mirror", help="fetch + shrink covers not stored yet (resumable), then apply")
    s.add_argument("--limit", type=int)
    s.add_argument("--all", action="store_true", help="unlisted works too")
    s.add_argument("--workers", type=int, default=8)
    s.add_argument("--no-apply", action="store_true", help="copy only; use beside a build, which applies them itself")
    s = sub.add_parser("ol", help="copies of Open Library covers out of its bulk files at archive.org (resumable), then apply")
    s.add_argument("--minutes", type=float, default=60)
    s.add_argument("--limit", type=int)
    s.add_argument("--no-apply", action="store_true", help="copy only; use beside a build, which applies them itself")
    sub.add_parser("apply", help="catalog.cover.file from clean.cover_file + refresh serving")
    s = sub.add_parser("push", help="upload new files to S3")
    s.add_argument("--bucket", required=True)
    s.add_argument("--profile")
    s.add_argument("--dry", action="store_true")
    sub.add_parser("blanks", help="mark stored copies of the store's blank book as no cover (then apply)")
    sub.add_parser("stats")
    sub.add_parser("sources", help="write covers-sources.csv: which stored picture came from where")
    s = sub.add_parser("takedown", help="remove covers on request, for good (every source; files too), then apply")
    s.add_argument("scope", choices=["url", "work", "publisher", "site"])
    s.add_argument("value", help="the cover's URL, a work or publisher id, or a site's host name")
    s.add_argument("--reason", required=True)
    s.add_argument("--yes", action="store_true", help="do it (without: only count)")
    sub.add_parser("restore", help="undo a takedown").add_argument("id", type=int)
    sub.add_parser("serve", help="relink the served folder (clean Rokomari copies, else ours)")
    s = sub.add_parser("photos", help="find Wikidata portraits for the most popular authors (then enrich apply, covers mirror)")
    s.add_argument("--top", type=int, default=2000)
    a = p.parse_args(argv)
    if a.cmd == "push":
        push(a.bucket, a.profile, a.dry)
        return
    conn = connect()
    if a.cmd == "mirror":
        mirror(conn, a.limit, a.all, a.workers)
        if not a.no_apply:
            apply(conn)
    elif a.cmd == "ol":
        mirror_ol(conn, a.minutes, a.limit)
        if not a.no_apply:
            apply(conn)
    elif a.cmd == "blanks":
        mark_blank_books(conn)
    elif a.cmd == "apply":
        apply(conn)
    elif a.cmd == "takedown":
        takedown(conn, a.scope, a.value, a.reason)
        if a.yes:
            conn.commit()
            apply(conn)
            print("now `covers push`: it removes them from the bucket")
        else:
            conn.rollback()
            print("nothing changed: add --yes to do it")
    elif a.cmd == "restore":
        print("covers to fetch again:", restore(conn, a.id))
        conn.commit()
    elif a.cmd == "photos":
        photos_find(conn, a.top)
    elif a.cmd == "serve":
        link_served(conn)
    elif a.cmd == "sources":
        pass
    else:
        stats(conn)
    if a.cmd in ("mirror", "ol", "serve", "sources") or (a.cmd == "takedown" and a.yes):
        sources_csv(conn)
