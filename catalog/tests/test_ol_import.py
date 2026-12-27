import tempfile
import unittest
from pathlib import Path

from boio_catalog import ol_import as I


class Rules(unittest.TestCase):
    def test_titles(self):
        for raw, want in (("Runaway (Wings of Fire", "Runaway"), ("Flyte [UNABRIDGED CD] (Audiobook)", "Flyte"), ("The choice", "The Choice"),
                          ("The Kingdom of Copper: A Novel", "The Kingdom of Copper"), ("Dragonwings CD", "Dragonwings"),
                          ("black arrow, The", "The Black Arrow"), ("Lost in the Barrens - Collector's Edition", "Lost in the Barrens"), ("1776", "1776")):
            self.assertEqual(I.clean_title(raw)[0], want)

    def test_rules(self):
        for t in ("The Complete Poems", "Harry Potter Box Set", "Naruto, Vol. 3", "Macbeth Study Guide"):
            self.assertIsNotNone(I.by_rule(t, "", []), t)
        self.assertEqual(I.by_rule("Biology", "", ["Biology -- Textbooks"]), "textbook by subject")
        for t in ("1776", "The Choice", "Girls in Love"):
            self.assertIsNone(I.by_rule(t, "", []), t)

    def test_evidence_and_year(self):
        e = lambda p, i, lib=0, y="1998": {"isbn": i, "publishers": [p], "library": lib, "date": y}  # noqa: E731
        self.assertEqual(I.evidence([e("Tor Books", ["1"]), e("Tor", [])]), [])
        self.assertEqual(I.evidence([e("Tor", ["1"]), e("Penguin", ["2"], 1)]), ["two publishers with an ISBN", "library record"])
        self.assertEqual(I.first_year([e("a", [], y="May 1999"), e("b", [], y="1998")]), (1998, True))
        self.assertEqual(I.first_year([e("a", [], y="1977"), e("b", [], y="1997")]), (1977, False))
        self.assertEqual(I.isbn13("0140449132"), "9780140449136")

    def test_audio_only(self):
        self.assertTrue(I.audio_only([{"format": "Audio CD"}, {"format": "MP3 CD"}]))
        self.assertFalse(I.audio_only([{"format": "Audio CD"}, {"format": None}]))
        self.assertFalse(I.audio_only([]))

    def test_pen_names(self):
        self.assertTrue(I.pen_name("Eleanor Burford", "Victoria Holt"))
        for a, b in (("Mbiti, John S.", "John S. Mbiti"), ("Lisa Jane Smith", "L. J. Smith"), ("川上弘美", "Hiromi Kawakami")):
            self.assertFalse(I.pen_name(a, b), a)

    def test_a_number_not_on_the_cards_stops(self):
        with tempfile.TemporaryDirectory() as t:
            p = Path(t)
            (p / "cards.txt").write_text("@ A\n7\tTitle\t-\t9rd 3ed", encoding="utf-8")
            (p / "out.tsv").write_text("7\tCO\tB; C\n", encoding="utf-8")
            self.assertEqual(I.answers(p, [p])[0][7], {"CO": ["B; C", ""]})
            (p / "out.tsv").write_text("3\tX\tseries\n", encoding="utf-8")
            with self.assertRaises(SystemExit):
                I.answers(p, [p])


if __name__ == "__main__":
    unittest.main()
