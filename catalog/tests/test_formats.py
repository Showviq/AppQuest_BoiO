"""Ebook and audiobook editions, and narrators (D-115)."""
import unittest

from boio_catalog import purok
from boio_catalog.build import Cand, own_tags

ISBN = "9780061120084"


def line(**kw):
    return {"kind": "edition", "basis": "source", "url": "https://openlibrary.org/books/OL1M", "title": "Mockingbird",
            "publisher": "Harper Audio", "format": "audiobook", "edition_of": "ol:OL1W", "isbn": ISBN, **kw}


class LineTest(unittest.TestCase):
    def test_what_an_edition_needs(self):
        self.assertEqual(purok.problems(line(narrators=["Sissy Spacek"])), [])
        for bad in ({"format": "paperback"}, {"edition_of": None}, {"isbn": "123"}, {"authors": ["Harper Lee"]},
                    {"format": "ebook", "narrators": ["Sissy Spacek"]}, {"narrators": "Sissy Spacek"}):
            self.assertTrue(purok.problems(line(**bad)), bad)

    def test_the_cand_carries_format_and_narrator(self):
        c = purok.cand("ol:OL1M", line(narrators=["Sissy Spacek"]))
        self.assertEqual((c.format, c.narrators, c.edition_of, c.authors), ("audiobook", ["Sissy Spacek"], "ol:OL1W", []))


class PlaceTest(unittest.TestCase):
    def test_takes_the_books_title_or_leaves(self):
        book = Cand("purok", "ol:OL1W", title="To Kill a Mockingbird", authors=["Harper Lee"], lang="en")
        audio, orphan = purok.cand("ol:OL1M", line()), purok.cand("ol:OL2M", line(edition_of="ol:OL9W"))
        cands = [book, audio, orphan]
        self.assertEqual(purok.place_formats(cands), 1)
        self.assertEqual(cands, [book, audio])
        self.assertEqual((audio.title, audio.lang, audio.work_hint), ("To Kill a Mockingbird", "en", "ol:OL1W"))


class Rows(list):
    fetchall = lambda self: list(self)  # noqa: E731


class Conn:
    def __init__(self, narrated):
        self.narrated = narrated

    def execute(self, q, *_):
        return Rows(self.narrated if "narrators" in q else [])


class NarratorTest(unittest.TestCase):
    def tags(self, *row):
        tags = {}
        own_tags(Conn([row]), tags, norm=lambda s: s)
        return tags

    def test_a_narrator_is_not_the_writer_of_that_name(self):
        self.assertEqual(self.tags("ol:OL1M", ["John Lee"], ["Ken Follett"], None), {("purok", "ol:OL1M", "John Lee"): "narrator"})

    def test_an_author_reading_their_own_book_stays_one_person(self):
        self.assertEqual(self.tags("ol:OL1M", ["Neil Gaiman"], ["Neil Gaiman"], None), {})
        tag = {"name": "John Lewis", "tag": "ol-OL5A"}
        self.assertEqual(self.tags("ol:OL1M", ["John Lewis"], ["John Lewis"], tag), {("purok", "ol:OL1M", "John Lewis"): "ol-OL5A"})


if __name__ == "__main__":
    unittest.main()
