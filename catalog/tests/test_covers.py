"""Cover thumbnails (covers.py, D-061): which images count as covers, and the Rokomari URL filter.

    .venv/Scripts/python -m unittest tests.test_covers
"""
from __future__ import annotations

import io
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from PIL import Image, ImageDraw  # noqa: E402

from boio_catalog import covers  # noqa: E402
from boio_catalog.sources.rokomari import cover_url  # noqa: E402


def png(w: int, h: int, blank: bool = False) -> bytes:
    im = Image.new("RGB", (w, h), (200, 30, 30))
    if not blank:
        d = ImageDraw.Draw(im)
        for i in range(0, w, 12):
            d.rectangle([i, 0, i + 5, h], fill=(20, 20, 120))
    b = io.BytesIO()
    im.save(b, "PNG")
    return b.getvalue()


class ShrinkTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        covers.COVER_DIR = covers.Path(self.dir.name)

    def tearDown(self):
        self.dir.cleanup()

    def test_cover_two_widths(self):
        r = covers.shrink(png(260, 372))
        self.assertEqual(r["status"], "ok")
        for w in covers.WIDTHS:
            with Image.open(covers.path_of(r["key"], w)) as im:
                self.assertEqual(im.format, "WEBP")
                self.assertLessEqual(im.width, w)
        self.assertEqual(r["key"], covers.shrink(png(260, 372))["key"])   # same bytes, same name

    def test_never_upscaled(self):
        r = covers.shrink(png(100, 150))
        with Image.open(covers.path_of(r["key"], 256)) as im:
            self.assertEqual(im.width, 100)

    def test_not_covers(self):
        self.assertEqual(covers.shrink(b"<html>not found</html>")["status"], "broken")
        self.assertEqual(covers.shrink(png(40, 60))["status"], "placeholder")       # tiny
        self.assertEqual(covers.shrink(png(400, 300))["status"], "placeholder")     # landscape: a banner or logo
        self.assertEqual(covers.shrink(png(300, 300))["status"], "placeholder")     # square
        self.assertEqual(covers.shrink(png(260, 372, blank=True))["status"], "placeholder")


    def test_photo_square_any_shape(self):
        r = covers.shrink(png(400, 300), "photo")   # landscape: fine for a photo
        self.assertEqual(r["status"], "ok")
        with Image.open(covers.path_of(r["key"], 128)) as im:
            self.assertEqual(im.size, (128, 128))   # a square for the round frame

    def test_photo_without_face_is_top_square(self):
        im = Image.new("RGB", (300, 400))
        self.assertEqual(covers.face_square(im), (0, 0, 300, 300))


class TakenDownTest(unittest.TestCase):
    """A rights holder's removal (cover_block with file + edition, D-078). Local database, rolled back."""

    def test_drop_blocked(self):
        from boio_catalog.db import connect
        try:
            conn = connect()
        except Exception:
            self.skipTest("no local catalog database")
        try:
            row = conn.execute("""SELECT c.edition_id, e.work_id, c.url, c.file FROM catalog.cover c JOIN catalog.edition e ON e.id = c.edition_id
                                  WHERE c.file IS NOT NULL LIMIT 1""").fetchone()
            if not row:
                self.skipTest("no stored cover")
            eid, wid, url, file = row
            did = conn.execute("""INSERT INTO catalog.decision (kind, subject_type, subject_id, data, source, decided_by)
                VALUES ('cover_block', 'work', %s, jsonb_build_object('url', %s::text, 'file', %s::text, 'edition', %s::text), 'test', 'test')
                RETURNING id""", (wid, url, file, str(eid))).fetchone()[0]
            left = "SELECT count(*) FROM catalog.cover WHERE edition_id = %s OR file = %s"
            self.assertIn(file, covers.blocked_keys(conn))
            covers.drop_blocked(conn)
            self.assertEqual(conn.execute(left, (eid, file)).fetchone()[0], 0)
            # a new source's cover of that edition stays out too
            conn.execute("INSERT INTO catalog.cover (edition_id, source, rights, url) VALUES (%s, 'publisher', 'publisher_site', 'https://example.org/new.jpg')", (eid,))
            covers.drop_blocked(conn)
            self.assertEqual(conn.execute(left, (eid, file)).fetchone()[0], 0)
            conn.execute("UPDATE catalog.decision SET revoked_at = now() WHERE id = %s", (did,))
            self.assertNotIn(file, covers.blocked_keys(conn))
        finally:
            conn.rollback()
            conn.close()


class RokomariUrlTest(unittest.TestCase):
    def test_filter(self):
        ok = "https://rokbucket.rokomari.io/ProductNew20190903/260X372/Noukadubi-Rabindranath_Tagore-72a39-3.JPG"
        self.assertEqual(cover_url(ok), ok)
        for bad in ("https://rokbucket.rokomari.io/product/ogImage/book_av.png", "/static/200/images/rokomari_og.jpg",
                    "https://example.com/x.jpg", None, ""):
            self.assertIsNone(cover_url(bad))


if __name__ == "__main__":
    unittest.main()
