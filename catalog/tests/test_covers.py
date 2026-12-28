"""Cover thumbnails (covers.py, D-061): which images count as covers, and the Rokomari URL filter.

    .venv/Scripts/python -m unittest tests.test_covers
"""
from __future__ import annotations

import io
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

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


def store_blank_book(size=(260, 372), shift: int = 0) -> bytes:
    """The store's "no cover" picture, rebuilt from its 8x12 signature."""
    im = Image.frombytes("RGB", (8, 12), bytes(max(0, min(255, b + shift)) for b in covers._BLANK_BOOK)).resize(size, Image.NEAREST)
    b = io.BytesIO()
    im.save(b, "PNG")
    return b.getvalue()


class ShrinkTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        covers.COVER_DIR = covers.Path(self.dir.name)

    def tearDown(self):
        self.dir.cleanup()

    def test_store_blank_book(self):
        for data in (store_blank_book(), store_blank_book((185, 265)), store_blank_book(shift=8)):
            r = covers.shrink(data)
            assert (r["status"], r.get("note")) == ("placeholder", covers.BLANK_BOOK_NOTE), r
        assert covers.shrink(png(260, 372))["status"] == "ok"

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


    def test_landscape_cover_is_framed_whole(self):
        r = covers.shrink(png(600, 400), "landscape")   # a book printed wide: whole, in a 2:3 frame
        self.assertEqual(r["status"], "ok")
        self.assertNotEqual(r["key"], covers.shrink(png(600, 400), "photo")["key"])
        with Image.open(covers.path_of(r["key"], 256)) as im:
            self.assertEqual(im.size, (256, 384))

    def test_open_librarys_square_covers_are_kept(self):
        self.assertEqual(covers.shrink(png(400, 400), "open library")["status"], "ok")        # a picture book, framed whole
        self.assertEqual(covers.shrink(png(600, 400), "open library")["status"], "placeholder")   # wide: only after a look
        self.assertEqual(covers.shrink(png(400, 400))["status"], "placeholder")               # a shop's square is a logo
        self.assertEqual(covers.shrink(png(260, 390), "open library")["key"], covers.shrink(png(260, 390))["key"])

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


class Takedown(unittest.TestCase):
    """On the local catalog, rolled back: a publisher's covers go, whatever their source."""

    def test_publisher(self):
        from boio_catalog.db import connect
        try:
            conn = connect()
        except Exception:
            self.skipTest("no catalog database")
        try:
            row = conn.execute("""SELECT e.publisher_id::text, e.id, c.url FROM catalog.cover c JOIN catalog.edition e ON e.id = c.edition_id
                                  WHERE e.publisher_id IS NOT NULL LIMIT 1""").fetchone()
            if not row:
                self.skipTest("no covers")
            covers.takedown(conn, "publisher", row[0], "test")
            self.assertGreater(covers.enforce_takedowns(conn), 0)
            left = conn.execute("""SELECT count(*) FROM catalog.cover c JOIN catalog.edition e ON e.id = c.edition_id
                                   WHERE e.publisher_id = %s""", (row[0],)).fetchone()[0]
            self.assertEqual(left, 0)
            self.assertEqual(conn.execute("SELECT status FROM clean.cover_file WHERE url = %s", (row[2],)).fetchone()[0], "rejected")
        finally:
            conn.rollback()
            conn.close()


class SourcesCsv(unittest.TestCase):
    def test_every_stored_file_is_listed_with_its_source(self):
        class Conn:
            def execute(self, q, *_):
                rows = ([("ba",)] if "DISTINCT key" in q else
                        [("aa/aa1", "publisher", "oitijjhya.com", "ঐতিহ্য", "পথের পাঁচালী", "527x800", "2026-12-23", "https://x/1.jpg"),
                         ("aa/gone", "rokomari", "r.com", None, "নেই", "1x1", "2026-12-23", "https://x/2.jpg")])
                return type("R", (), {"fetchall": lambda s: rows, "__iter__": lambda s: iter(rows)})()

            def commit(self):
                pass
        with tempfile.TemporaryDirectory() as d:
            root = Path(d) / "covers"
            for f in ("aa/aa1-128.webp", "aa/aa1-256.webp", "bb/bb2-128.webp"):
                (root / f).parent.mkdir(parents=True, exist_ok=True)
                (root / f).touch()
            old, covers.COVER_DIR = covers.COVER_DIR, root
            try:
                n = covers.sources_csv(Conn())
            finally:
                covers.COVER_DIR = old
            text = (Path(d) / "covers-sources.csv").read_text(encoding="utf-8-sig")
        self.assertEqual(dict(n), {"publisher": 1, "not recorded": 1})   # a record without its file is not listed
        self.assertIn("aa/aa1,publisher,oitijjhya.com,ঐতিহ্য,পথের পাঁচালী", text)
        self.assertIn("bb/bb2,not recorded", text)


class ShopRefusal(unittest.TestCase):
    def test_a_shop_that_refuses_is_asked_once(self):
        import asyncio
        import httpx
        from boio_catalog import covers as C
        asked, saved = [], []

        def answer(request):
            asked.append(request.url.host)
            return httpx.Response(429 if request.url.host == "oitijjhya.com" else 404)
        real = httpx.AsyncClient
        with mock.patch.object(C.httpx, "AsyncClient", lambda **k: real(transport=httpx.MockTransport(answer))):
            items = [(f"https://oitijjhya.com/{n}.jpg", "publisher") for n in range(5)] + [("https://example.org/a.jpg", "openlibrary")]
            asyncio.run(C._fetch_all(items, 2, lambda u, s, r: saved.append((u, r["status"]))))
        self.assertEqual(asked.count("oitijjhya.com"), 1)
        self.assertEqual(sorted(x for _, x in saved), ["broken", "error"])


class LinkServed(unittest.TestCase):
    """covers serve: folder listings decide what is already linked."""

    def test_links_what_changed_and_leaves_the_rest(self):
        class Conn:
            def execute(self, *_):
                return [("aa/shop", "rokomari"), ("aa/pub", "publisher")]

        w = covers.WIDTHS[0]
        with tempfile.TemporaryDirectory() as t:
            own, clean, serve = (Path(t) / x for x in ("own", "clean", "serve"))
            for d, name, text in ((own, "shop", "marked"), (own, "pub", "cover"), (clean, "shop", "clean copy")):
                (d / "aa").mkdir(parents=True, exist_ok=True)
                (d / "aa" / f"{name}-{w}.webp").write_text(text)
            with mock.patch.multiple(covers, COVER_DIR=str(own), CLEAN_DIR=clean, SERVE_DIR=serve, blocked_keys=lambda c: set()):
                n = covers.link_served(Conn())
                self.assertEqual((n["clean"], n["ours"], n["unchanged"]), (1, 1, 0))
                self.assertEqual((serve / "aa" / f"shop-{w}.webp").read_text(), "clean copy")
                self.assertTrue(os.path.samefile(serve / "aa" / f"pub-{w}.webp", own / "aa" / f"pub-{w}.webp"))
                n = covers.link_served(Conn())
                self.assertEqual((n["clean"], n["ours"], n["unchanged"]), (0, 0, 2))
                (clean / "aa" / "new").write_text("a better clean copy")
                (clean / "aa" / "new").replace(clean / "aa" / f"shop-{w}.webp")
                n = covers.link_served(Conn())
                self.assertEqual((n["clean"], n["unchanged"]), (1, 1))
                self.assertEqual((serve / "aa" / f"shop-{w}.webp").read_text(), "a better clean copy")


if __name__ == "__main__":
    unittest.main()
