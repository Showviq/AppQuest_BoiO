"""Open Library work descriptions → catalog.work.description.

    .venv/Scripts/python -m unittest discover -s tests          (offline, fixtures)
    BOIO_LIVE=1 .venv/Scripts/python -m unittest discover -s tests   (+ 3 real works from openlibrary.org)

Fixtures are trimmed copies of real API responses (fetched 2026-12-09).
"""
from __future__ import annotations

import os
import unicodedata
import unittest

from boio_catalog.build import extract, ol_description

FIXTURES = {
    # Bangla work, description in Bangla, {"type", "value"} form
    "/works/OL17310845W": {"key": "/works/OL17310845W", "title": "জোছনা ও জননীর গল্প",
                           "description": {"type": "/type/text",
                                           "value": "জোছনা ও জননীর গল্প বাংলাদেশের জনপ্রিয় ঔপন্যাসিক হুমায়ূন আহমেদ রচিত"}},
    # Bangla-language work, English description
    "/works/OL8640095W": {"key": "/works/OL8640095W", "title": "Pather Panchali",
                          "description": {"type": "/type/text",
                                          "value": "'Pather Panchali' or 'Song of the Road' is a book wonderful beyond words"}},
    # no description
    "/works/OL308934W": {"key": "/works/OL308934W", "title": "Binodini"},
    # plain-string form (OL uses both)
    "/works/OLX1W": {"key": "/works/OLX1W", "title": "x", "description": "  plain\r\ntext  "},
}


HUMAYUN = unicodedata.normalize("NFC", "হুমায়ূন আহমেদ")


class _Cur:
    def __init__(self, rows=()):
        self.rows, self.itersize = list(rows), 0

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def execute(self, *a):
        return self

    def __iter__(self):
        return iter(self.rows)


class _Conn:
    """Just enough of psycopg for build.extract(): ol_work/ol_author queries + the raw scan."""

    def __init__(self, works):
        self.works = works

    def execute(self, sql, *a):
        return _Cur(self.works.items() if "'ol_work'" in sql else [])

    def cursor(self, name=None):
        return _Cur()


class TestOlDescription(unittest.TestCase):
    def test_shapes(self):
        self.assertTrue(ol_description(FIXTURES["/works/OL17310845W"]).startswith("জোছনা ও জননীর গল্প"))
        self.assertIsNone(ol_description(FIXTURES["/works/OL308934W"]))
        self.assertEqual(ol_description(FIXTURES["/works/OLX1W"]), "plain\ntext")
        self.assertIsNone(ol_description({"description": {"type": "/type/text", "value": "   "}}))
        self.assertIsNone(ol_description({"description": 42}))

    def test_extract_keeps_description(self):
        _, ol = extract(_Conn(FIXTURES), raw_ol=True)
        self.assertIn(HUMAYUN, ol["works"]["/works/OL17310845W"]["description"])
        self.assertIsNone(ol["works"]["/works/OL308934W"]["description"])

    @unittest.skipUnless(os.environ.get("BOIO_LIVE"), "set BOIO_LIVE=1 to fetch from openlibrary.org")
    def test_live(self):
        import httpx

        live = {}
        for key in ("/works/OL17310845W", "/works/OL8640095W", "/works/OL308934W"):
            r = httpx.get(f"https://openlibrary.org{key}.json", headers={"User-Agent": "BoiO-catalog/0.1"},
                          timeout=30, follow_redirects=True)
            r.raise_for_status()
            live[key] = r.json()
        _, ol = extract(_Conn(live), raw_ol=True)
        self.assertIn(HUMAYUN, ol["works"]["/works/OL17310845W"]["description"])
        self.assertIn("Song of the Road", ol["works"]["/works/OL8640095W"]["description"])
        self.assertIsNone(ol["works"]["/works/OL308934W"]["description"])


if __name__ == "__main__":
    unittest.main()
