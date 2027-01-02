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

    def test_goodreads_rule(self):
        hist, novel = ["Rome, history"], ["Rome, history", "Historical fiction"]
        for ratings, ours, subjects, want in ((10_000, False, [], "any writer"), (2_000, True, [], "a writer we hold"), (2_000, False, [], None),
                                              (500, False, hist, "history"), (499, False, hist, None), (1_999, True, novel, None)):
            self.assertEqual(I.by_goodreads(ratings, ours, subjects), want, (ratings, ours, subjects))

    def test_audio_only(self):
        self.assertTrue(I.audio_only([{"format": "Audio CD"}, {"format": "MP3 CD"}]))
        self.assertFalse(I.audio_only([{"format": "Audio CD"}, {"format": None}]))
        self.assertFalse(I.audio_only([]))

    def test_what_vouches_for_a_book_with_few_editions(self):
        def ed(pub="Viking", isbn=("9780670000000",), library=0):
            return {"isbn": list(isbn), "publishers": [pub], "library": library}
        self.assertTrue(I.vouched("popular", 64, [ed()]))                       # one edition, but read (Magic of the Lost Story)
        self.assertTrue(I.vouched("known", 0, [ed(library=1)]))                 # nobody read it: a house and a library
        self.assertTrue(I.vouched("known", 0, [ed(), ed("Orion Books")]))
        self.assertTrue(I.vouched("popular", 0, [ed(), ed()]))
        for tier, readers, eds in (("known", 0, [ed(), ed()]), ("popular", 0, [ed()]), ("popular", 64, [ed(isbn=())]),
                                   ("popular", 64, [ed("CreateSpace"), ed("Lulu.com")]), ("popular", 0, [])):
            self.assertFalse(I.vouched(tier, readers, eds), (tier, readers, eds))

    def test_a_work_without_readers_must_have_lasted(self):
        def ed(pub, year):
            return {"publishers": [pub], "date": year}
        self.assertTrue(I.lasted([ed("Viking", "1962"), ed("Viking", "1977")]))
        self.assertTrue(I.lasted([ed("Viking", "1990"), ed("Orion Books", "1991"), ed("Knopf", "1991")]))
        self.assertTrue(I.lasted([ed("Hodder", "1921")]))
        for eds in ([ed("Viking", "1990"), ed("Viking", "1995")], [ed("Viking", "")], [], [ed("CreateSpace", "2011"), ed("Lulu.com", "2012"), ed("Viking", "2013")]):
            self.assertFalse(I.lasted(eds), eds)

    def test_institutions_and_foreign_titles(self):
        for n in ("United States", "DK Publishing", "[author not identified]", "Museum of Modern Art Staff"):
            self.assertTrue(I.NO_WRITER.search(n), n)
        for n in ("Ruskin Bond", "Church Lady", "Dorothy Dunnett"):
            self.assertFalse(I.NO_WRITER.search(n), n)
        none, eng = [{"langs": []}], [{"langs": ["eng"]}]
        self.assertTrue(I.foreign_title("Las Claves del Pensamiento Positivo", none))
        self.assertTrue(I.foreign_title("Dziewczyna, Która Igrała z Ogniem", none))
        self.assertFalse(I.foreign_title("Dziewczyna, Która Igrała z Ogniem", eng))
        self.assertFalse(I.foreign_title("Binya's Blue Umbrella", none))

    def test_pen_names(self):
        for a, b in (("Eleanor Burford", "Victoria Holt"), ("Peggy Parish", "Herman Parish"), ("Ernest Hemingway", "Edward Hemingway"), ("Stan Berenstain", "Jan Berenstain")):
            self.assertTrue(I.pen_name(a, b), b)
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
