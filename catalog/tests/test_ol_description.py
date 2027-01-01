"""Open Library work descriptions → catalog.work.description.

    .venv/Scripts/python -m unittest discover -s tests          (offline, fixtures)
    BOIO_LIVE=1 .venv/Scripts/python -m unittest discover -s tests   (+ 3 real works from openlibrary.org)

Fixtures are trimmed copies of real API responses (fetched 2026-12-09).
"""

import unittest

from boio_catalog.records import ol_description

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


class TestOlDescription(unittest.TestCase):
    def test_shapes(self):
        self.assertTrue(ol_description(FIXTURES["/works/OL17310845W"]).startswith("জোছনা ও জননীর গল্প"))
        self.assertIsNone(ol_description(FIXTURES["/works/OL308934W"]))
        self.assertEqual(ol_description(FIXTURES["/works/OLX1W"]), "plain\ntext")
        self.assertIsNone(ol_description({"description": {"type": "/type/text", "value": "   "}}))
        self.assertIsNone(ol_description({"description": 42}))


if __name__ == "__main__":
    unittest.main()
