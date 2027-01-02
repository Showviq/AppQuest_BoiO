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


class BookInMargin(unittest.TestCase):
    """Shops picture a book on a plain square: the book alone is the cover."""

    def shop(self, *books, ground=(250, 250, 240)):
        im = Image.new("RGB", (800, 800), ground)
        for box, colour in books:
            ImageDraw.Draw(im).rectangle(box, fill=colour)
        return im

    def test_book_is_cut_out(self):
        w, h = covers.book_in_margin(self.shop(((250, 200, 550, 650), (20, 60, 120)))).size
        self.assertAlmostEqual(w, 300, delta=8)
        self.assertAlmostEqual(h, 450, delta=8)

    def test_unsure_stays_whole(self):
        white_on_white = self.shop(((330, 300, 480, 500), (200, 30, 30)), ((250, 200, 550, 202), (200, 200, 190)))
        group = self.shop(((100, 300, 280, 560), (20, 60, 120)), ((320, 300, 500, 560), (120, 60, 20)), ((540, 300, 720, 560), (20, 120, 20)))
        full = Image.linear_gradient("L").resize((800, 800)).convert("RGB")
        for im in (white_on_white, group, full):
            self.assertIsNone(covers.book_in_margin(im))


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


class ComeBack(unittest.TestCase):
    """A picture that failed once and passed later: its book was remade in between and has to get the cover back. Rolled back."""

    def test_come_back(self):
        from boio_catalog.db import connect, has_core
        from boio_catalog.pages import remake
        try:
            conn = connect()
        except Exception:
            self.skipTest("no catalog database")
        try:
            row = has_core(conn) and conn.execute("""SELECT e.id, e.work_id::text, c.url FROM catalog.cover c JOIN catalog.edition e ON e.id = c.edition_id
                JOIN core.record_link l ON l.edition_id = e.id AND l.source = 'purok' JOIN clean.record r ON (r.source, r.source_id) = (l.source, l.source_id)
                JOIN clean.cover_file f ON f.url = c.url AND f.status = 'ok' WHERE c.source = 'publisher' AND r.data->>'cover' = c.url LIMIT 1""").fetchone()
            if not row:
                self.skipTest("no publisher's cover")
            eid, wid, url = row
            shown = lambda: conn.execute("SELECT count(*) FROM catalog.cover WHERE edition_id = %s AND url = %s", (eid, url)).fetchone()[0]
            self.assertNotIn(wid, covers.come_back(conn))
            conn.execute("UPDATE clean.cover_file SET status = 'broken' WHERE url = %s", (url,))
            remake(conn, {wid})
            self.assertEqual(shown(), 0)
            self.assertNotIn(wid, covers.come_back(conn))        # still broken
            conn.execute("UPDATE clean.cover_file SET status = 'ok' WHERE url = %s", (url,))
            self.assertIn(wid, covers.come_back(conn))
            remake(conn, {wid})
            self.assertEqual(shown(), 1)
            self.assertNotIn(wid, covers.come_back(conn))
        finally:
            conn.rollback()
            conn.close()

    def test_open_library_cover_of_an_import(self):
        """An import's record holds Open Library's picture: it comes back too."""
        from boio_catalog.db import connect, has_core
        try:
            conn = connect()
        except Exception:
            self.skipTest("no catalog database")
        try:
            row = has_core(conn) and conn.execute("""SELECT e.id, e.work_id::text FROM catalog.cover c JOIN catalog.edition e ON e.id = c.edition_id
                JOIN core.record_link l ON l.edition_id = e.id AND l.source = 'purok' JOIN clean.record r ON (r.source, r.source_id) = (l.source, l.source_id) AND r.data->>'cover' = c.url
                JOIN clean.cover_file f ON f.url = c.url AND f.status = 'ok' WHERE c.source = 'openlibrary' LIMIT 1""").fetchone()
            if not row:
                self.skipTest("no such cover")
            conn.execute("DELETE FROM catalog.cover WHERE edition_id = %s AND source = 'openlibrary'", (row[0],))
            self.assertIn(row[1], covers.come_back(conn))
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

    def test_hidden_keeps_its_files(self):
        """A cover we choose not to show leaves the page, not the disk; a rights holder's later request still takes the files."""
        from boio_catalog.db import connect, has_core
        try:
            conn = connect()
        except Exception:
            self.skipTest("no catalog database")
        try:
            row = has_core(conn) and conn.execute("""SELECT c.url, f.key, e.publisher_id::text FROM catalog.cover c JOIN catalog.edition e ON e.id = c.edition_id
                JOIN core.record_link l ON l.edition_id = e.id JOIN clean.record r ON (r.source, r.source_id) = (l.source, l.source_id) AND r.data->>'cover' = c.url
                JOIN clean.cover_file f ON f.url = c.url AND f.status = 'ok'
                WHERE e.publisher_id IS NOT NULL AND NOT EXISTS (SELECT FROM clean.cover_file o WHERE o.key = f.key AND o.url <> f.url) LIMIT 1""").fetchone()
            if not row:
                self.skipTest("no stored cover")
            url, key, pub = row
            state = lambda: conn.execute("SELECT status FROM clean.cover_file WHERE url = %s", (url,)).fetchone()[0]
            shown = lambda: conn.execute("SELECT count(*) FROM catalog.cover WHERE url = %s", (url,)).fetchone()[0]
            tid = covers.takedown(conn, "url", url, "test", keep_files=True)
            covers.enforce_takedowns(conn)
            self.assertEqual((shown(), state()), (0, "rejected"))
            self.assertNotIn(key, covers._taken_keys(conn))
            self.assertEqual(covers.restore(conn, tid), 0)     # nothing to fetch
            self.assertEqual(state(), "ok")
            conn.execute("UPDATE clean.cover_takedown SET revoked_at = NULL WHERE id = %s", (tid,))
            conn.execute("UPDATE clean.cover_file SET status = 'rejected', note = %s WHERE url = %s", (f"hidden {tid}", url))
            covers.takedown(conn, "publisher", pub, "test")
            covers.enforce_takedowns(conn)
            self.assertIn(key, covers._taken_keys(conn))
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
            with mock.patch.multiple(covers, COVER_DIR=str(own), CLEAN_DIR=clean, SERVE_DIR=serve, WIDTHS=(w,), blocked_keys=lambda c: set()):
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

    def test_a_rokomari_cover_with_its_mark_is_never_handed_out(self):
        class Conn:
            def execute(self, *_):
                return [("aa/marked", "rokomari"), ("aa/half", "rokomari"), ("aa/shared", "publisher"), ("aa/shared", "rokomari"), ("aa/pub", "publisher")]

        with tempfile.TemporaryDirectory() as t:
            own, clean, serve = (Path(t) / x for x in ("own", "clean", "serve"))
            for d in (own, clean, serve):
                (d / "aa").mkdir(parents=True)
            for name in ("marked", "half", "shared", "pub"):
                for w in covers.WIDTHS:
                    (own / "aa" / f"{name}-{w}.webp").write_text("the shop's " + name)
            (clean / "aa" / f"half-{covers.WIDTHS[0]}.webp").write_text("clean")   # one width only: not treated
            os.link(own / "aa" / f"marked-{covers.WIDTHS[0]}.webp", serve / "aa" / f"marked-{covers.WIDTHS[0]}.webp")   # from before the rule
            with mock.patch.multiple(covers, COVER_DIR=own, CLEAN_DIR=clean, SERVE_DIR=serve, blocked_keys=lambda c: set(), connect=Conn), \
                    mock.patch.object(covers.shutil, "which", return_value="aws"), mock.patch.object(covers.subprocess, "run") as upload:
                self.assertEqual(covers.link_served(Conn())["untreated"], 3)
                self.assertEqual({f.name.rsplit("-", 1)[0] for f in (serve / "aa").iterdir()}, {"pub"})
                self.assertEqual((Path(t) / "covers-untreated.txt").read_text().split(), ["aa/half", "aa/marked", "aa/shared"])
                with self.assertRaises(SystemExit):
                    covers.push("bucket", None, dry=True)
                upload.assert_not_called()


def mark_folder(root: Path) -> Path:
    """Measured marks for the test: white strokes on the line of a 260x372 cover, nothing anywhere else."""
    import numpy as np
    root.mkdir()
    for name, (h, w) in {"line260": (40, 260), "line185": (30, 185), "line112": (20, 112), "corner260": (72, 60), "corner185": (40, 40),
                         **{f"strip{i}": (60, 60) for i in range(11)}, "bold260": (52, 260), "solid112": (75, 82)}.items():
        a, M = np.zeros((h, w, 3), np.float32), np.zeros((h, w), bool)
        far = np.hypot(*(np.mgrid[0:h, 0:w] - 20))
        if name == "line260":
            for x in range(60, 200, 12):
                a[12:28, x:x + 4] = .4
            M = a[..., 0] > 0
        elif name == "strip0":
            for x in range(6, 50, 9):   # thin upright lines, as in the outline of the shop's name
                a[8:50, x:x + 2] = .2
            M = a[..., 0] > 0
        elif name == "corner185":
            a[far < 12] = .4   # a round logo
            M = far < 12
        else:
            M[0, 0] = True   # a mark needs a place, even one that never shows
        b = a * np.array([255, 128, 128], np.float32)
        more = {"line": {"y0": 166, "y1": 166 + h, "a0": a, "b0": b, "M0": M}, "bold": {"a": a, "b": b, "M": M, "T": np.zeros(h * w, np.float32)},
                "corn": {"a": a, "b": b, "M": M, "y0": 300 if "260" in name else 225, "x0": 200 if "260" in name else 145, "rr": far, "r": 11.5},
                "stri": {"a": a, "b": b, "M": M, "y0": 205, "x0": 125}, "soli": {"m": a, "M": ~M}}[name[:4]]
        np.savez(root / f"m_{name}.npz", **more)
    return root


class RokomariMark(unittest.TestCase):
    """The mark comes off as the cover is stored (cover_marks.py); a cover it cannot be taken off is not stored."""

    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.root = Path(t.name)
        p = mock.patch.multiple(covers, COVER_DIR=self.root / "own", CLEAN_DIR=self.root / "clean", ORIGINAL_DIR=self.root / "original",
                                MARKS_DIR=self.root / "marks", _marks=None, _held=None)
        p.start()
        self.addCleanup(p.stop)

    def cover(self, marked: bool):
        import numpy as np
        y, x = np.mgrid[0:372, 0:260]
        rgb = np.stack([60 + y / 5, 40 + x / 5, 90 + y / 9], -1)
        if marked:
            a = np.zeros((372, 260, 1))
            for c in range(60, 200, 12):
                a[178:194, c:c + 4] = .4
            rgb = rgb * (1 - a) + 255 * a
        return rgb.round().astype(np.uint8)

    def png(self, marked=True) -> bytes:
        b = io.BytesIO()
        Image.fromarray(self.cover(marked)).save(b, "PNG")
        return b.getvalue()

    def test_the_picture_below_comes_back(self):
        import numpy as np
        from boio_catalog.cover_marks import Marks, clean_cover
        res = clean_cover(self.cover(True), Marks(mark_folder(self.root / "marks")))
        self.assertEqual([m.split()[0] for m in res.marks], ["line0"])
        self.assertGreater(np.abs(self.cover(True).astype(int) - self.cover(False)).max(), 60)
        self.assertLess(np.abs(res.picture.astype(int) - self.cover(False)).max(), 15)

    def test_stored_with_its_clean_copy_and_the_shops_file(self):
        mark_folder(self.root / "marks")
        res = covers.store(self.png(), "rokomari", "https://r/1.png")
        self.assertEqual(res["status"], "ok", res)
        self.assertTrue(covers.has_clean(res["key"]))
        self.assertEqual(covers.held_original("https://r/1.png"), self.png())
        covers._held = None   # a later run reads the list and does not ask the shop again
        self.assertEqual(covers.held_original("https://r/1.png"), self.png())

    def test_not_stored_while_the_mark_is_on(self):   # no measured marks here
        self.assertEqual(covers.store(self.png(), "rokomari", "https://r/1.png")["status"], "error")

    def outlined(self, down=0, right=0, marked=True) -> bytes:
        """A 185x265 cover with the diagonal mark, moved from its measured place."""
        import numpy as np
        y, x = np.mgrid[0:265, 0:185]
        rgb = np.stack([70 + y / 5, 60 + x / 5, 90 + y / 9], -1)
        if marked:
            a = np.zeros((265, 185, 1))
            for c in range(6, 50, 9):
                a[205 + down + 8:205 + down + 50, 125 + right + c:125 + right + c + 2] = .2
            rgb = rgb * (1 - a) + 255 * a
        b = io.BytesIO()
        Image.fromarray(rgb.round().astype(np.uint8)).save(b, "PNG")
        return b.getvalue()

    def test_a_diagonal_mark_a_little_beside_its_place(self):
        import numpy as np
        from boio_catalog.cover_marks import Marks, clean_cover, kinds_off
        marks = Marks(mark_folder(self.root / "marks"))
        truth = np.asarray(Image.open(io.BytesIO(self.outlined(marked=False)))).astype(int)
        for at in ((0, 0), (2, 1), (-2, -2)):
            res = clean_cover(np.asarray(Image.open(io.BytesIO(self.outlined(*at)))), marks)
            self.assertEqual(kinds_off(res.marks), {"strip"}, at)
            self.assertLess(np.abs(res.picture.astype(int) - truth).max(), 15, at)
        self.assertEqual(kinds_off(clean_cover(truth.astype(np.uint8), marks).marks), set())
        self.assertEqual(kinds_off(["line0 0.70>0.02", "strip4 kept"]), {"line"})

    def test_a_diagonal_mark_far_from_its_place(self):
        import numpy as np
        from boio_catalog.cover_marks import Marks, clean_cover, kinds_off
        marks = Marks(mark_folder(self.root / "marks"))
        truth = np.asarray(Image.open(io.BytesIO(self.outlined(marked=False)))).astype(int)
        for at in ((-40, -70), (-150, -100)):
            res = clean_cover(np.asarray(Image.open(io.BytesIO(self.outlined(*at)))), marks)
            self.assertEqual(kinds_off(res.marks), {"strip"}, at)
            self.assertLess(np.abs(res.picture.astype(int) - truth).max(), 15, at)

    def test_the_corner_logo_on_busy_artwork(self):
        import numpy as np
        from boio_catalog.cover_marks import Marks, clean_cover, kinds_off
        marks = Marks(mark_folder(self.root / "marks"))
        y, x = np.mgrid[0:265, 0:185]
        art = np.repeat((90 + 70 * (np.sin(x / 3.1 + y / 5) > 0) + 40 * (np.sin(y / 2.7) > .3))[..., None], 3, 2).astype(float)
        a = (np.hypot(y - 245, x - 165) < 12)[..., None] * .4
        res = clean_cover((art * (1 - a) + 255 * a).round().astype(np.uint8), marks)
        self.assertEqual(kinds_off(res.marks), {"corner"})
        spot = a[..., 0] > 0
        self.assertLess(np.abs(res.picture - art)[spot].mean(), .3 * np.abs(a * (255 - art))[spot].mean())
        self.assertEqual(kinds_off(clean_cover(art.astype(np.uint8), marks).marks), set())   # the artwork alone is left as it is

    def test_again_replaces_only_covers_with_a_new_mark_and_keeps_the_old_copies(self):
        mark_folder(self.root / "marks")
        serve, stage = self.root / "serve", self.root / "again"
        old = {}
        for key, data in (("aa/marked", self.outlined(2, 1)), ("aa/plain", self.outlined(marked=False))):
            (covers.ORIGINAL_DIR / "aa").mkdir(parents=True, exist_ok=True)
            (covers.ORIGINAL_DIR / key).write_bytes(data)
            for w in covers.WIDTHS:
                for d in (covers.CLEAN_DIR, serve):
                    (d / "aa").mkdir(parents=True, exist_ok=True)
                (covers.CLEAN_DIR / f"{key}-{w}.webp").write_text(f"old {key} {w}")
                os.link(covers.CLEAN_DIR / f"{key}-{w}.webp", serve / f"{key}-{w}.webp")
                old[f"{key}-{w}.webp"] = f"old {key} {w}"
        (covers.CLEAN_DIR / "_log.csv").write_text("aa/marked,185x265,line0,0.1,\naa/plain,185x265,line0,0.1,\naa/other,260x372,,0,none\n")

        class Here:   # in this process: the folders are patched here only
            def __init__(self, *_): pass
            def __enter__(self): return self
            def __exit__(self, *_): pass
            def map(self, f, jobs, chunksize): return map(f, jobs)
        with mock.patch.multiple(covers, SERVE_DIR=serve, ProcessPoolExecutor=Here):
            self.assertEqual(dict(covers.treat_again(stage, "185x265", "strip,corner")), {"changed": 1, "as before": 1})
            self.assertEqual(sum(covers.treat_again(stage, "185x265", "strip,corner").values()), 0)   # resumed: nothing left
            self.assertEqual((covers.CLEAN_DIR / "aa/marked-128.webp").read_text(), "old aa/marked 128")   # nothing replaced yet
            self.assertEqual(covers.swap_again(stage), {"covers": 1, "clean": 2, "served": 2})
            covers.swap_again(stage)   # once more changes nothing, the backup least of all
        back = self.root / "again-before"
        for w in covers.WIDTHS:
            name = f"aa/marked-{w}.webp"
            self.assertEqual((covers.CLEAN_DIR / name).read_bytes(), (stage / name).read_bytes())
            self.assertTrue(os.path.samefile(serve / name, covers.CLEAN_DIR / name))
            for d in ("clean", "serve"):
                self.assertEqual((back / d / name).read_text(), old[name])
            self.assertEqual((covers.CLEAN_DIR / f"aa/plain-{w}.webp").read_text(), old[f"aa/plain-{w}.webp"])
        self.assertIn("strip0", covers.treated_log()["aa/marked"][2])
        self.assertEqual(len((covers.CLEAN_DIR / "_log.csv").read_text().splitlines()), 4)

    def test_other_shops_keep_their_mark(self):
        res = covers.store(self.png(), "publisher", "https://p/1.png")
        self.assertEqual((res["status"], covers.has_clean(res["key"])), ("ok", False))


if __name__ == "__main__":
    unittest.main()
