"""Which Open Library editions become ebooks and audiobooks, and who reads them (D-115)."""
import unittest
from collections import Counter

from boio_catalog.ol_formats import choose, fmt, narrators, person
from boio_catalog.purok import problems

LINE = {"id": "ol:OL1W", "title": "Rebecca", "authors": ["Daphne du Maurier"], "isbn": "9780380778553"}


def ed(ol, isbn, format="Audio CD", **kw):
    return {"ol": ol, "title": "Rebecca", "subtitle": None, "langs": ["eng"], "isbn": [isbn], "publishers": ["Hachette Audio"],
            "date": "2005", "cover": None, "by_statement": None, "format": format, **kw}


class FormatTest(unittest.TestCase):
    def test_only_a_stated_format(self):
        for f, want in {"Audio cassette": "audiobook", "Unabridged MP3 CD": "audiobook", "Kindle Edition": "ebook", "[electronic resource] /": "ebook",
                        "Paperback": None, "CD-ROM": None, "Paperback + CD": None, "Abridged audio": None, None: None}.items():
            self.assertEqual(fmt(f), want, f)


class NarratorTest(unittest.TestCase):
    def test_only_who_the_record_names_as_one(self):
        self.assertEqual(narrators({"contributions": ["Sarah Butcher (Editor)", "Emma Fielding (Narrator)"]}), ["Emma Fielding"])
        self.assertEqual(narrators({"contributors": [{"role": "Narrator/Reader", "name": "Ochlan, P. J."}, {"role": "Producer", "name": "Ann Lee"}]}), ["P. J. Ochlan"])
        self.assertEqual(narrators({"by_statement": "read by Kate Reading and Michael Kramer"}), ["Kate Reading", "Michael Kramer"])
        self.assertEqual(narrators({"by_statement": "with an introd. for modern readers by Peter Quennell"}), [])
        self.assertEqual([person(x) for x in ("the author", "Full Cast", "Reader's Digest", "Cher")], [None] * 4)


class ChooseTest(unittest.TestCase):
    def pick(self, eds, read_by={}, held=()):
        left = Counter()
        return choose(LINE, eds, read_by, set(held), left), left

    def test_one_per_house_the_one_naming_its_narrator(self):
        got, left = self.pick([ed("OL1M", "9781"), ed("OL2M", "9782", "MP3 CD"), ed("OL3M", "9783", "eBook", publishers=["Little, Brown"])], {"OL2M": ["Anna Massey"]})
        self.assertEqual([(d["id"], d["format"], d.get("narrators")) for d in got], [("ol:OL2M", "audiobook", ["Anna Massey"]), ("ol:OL3M", "ebook", None)])
        self.assertEqual(left["audiobook: same publisher's again"], 1)

    def test_left_out(self):
        eds = [ed("OL1M", "9781", langs=["ger"]), ed("OL2M", "9782", title="Rebecca (abridged)"), ed("OL3M", "9783", title="Jamaica Inn"),
               ed("OL4M", "9784", "eBook"), ed("OL5M", "9784", "Paperback"), ed("OL6M", "9786"),
               ed("OL7M", "9780194225434", publishers=["Oxford University Press"]), ed("OL8M", "9785555771940"), ed("OL9M", "9787", "eBook", publishers=["NuVision Publications"])]
        self.assertEqual(self.pick(eds, held=["9786"])[0], [])      # 9784 is the printed book's ISBN

    def test_line_is_accepted_and_an_author_who_reads_is_spelled_as_the_author(self):
        got, _ = self.pick([ed("OL1M", "9780061120084")], {"OL1M": ["Daphne Du Maurier"]})
        self.assertEqual(problems(got[0]), [])
        self.assertEqual(got[0]["narrators"], ["Daphne du Maurier"])


if __name__ == "__main__":
    unittest.main()
