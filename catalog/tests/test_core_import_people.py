"""Who a new record's writer is (core_import.who): what our own line says about them goes before the printed name."""
import unittest
from collections import Counter, defaultdict
from types import SimpleNamespace

from boio_catalog.core_import import Held, place, who


def held(told=None, tag=None):
    h = Held.__new__(Held)
    h.norm = lambda s: s.lower()
    h.on, h.people = defaultdict(list), defaultdict(list)
    h.spelt = defaultdict(Counter, {"john lewis": Counter({"politician": 3, "programmer": 9})})
    h.told, h.tag, h.tagged = told or {}, tag or {}, {}
    return h


def line(i, *authors, **more):
    return SimpleNamespace(source="purok", source_id=i, authors=list(authors), translators=[], editors=[], narrators=[], **{"edition_of": None, **more})


class Writer(unittest.TestCase):
    def test_a_name_alone_goes_to_the_one_with_most_books(self):
        self.assertEqual(who(held(), line("a", "John Lewis"), None), [("author", 0, "John Lewis", "programmer", False)])

    def test_the_person_the_line_names_wins(self):
        h = held(told={("purok", "a"): ("authors", "politician")})
        self.assertEqual(who(h, line("a", "John Lewis", "Andrew Aydin"), None),
                         [("author", 0, "John Lewis", "politician", True), ("author", 1, "Andrew Aydin", None, True)])

    def test_a_namesake_is_new_once_then_the_same(self):
        h = held(tag={("purok", x): ("john lewis", "ol-OL1A") for x in "ab"})
        self.assertEqual(who(h, line("a", "John Lewis"), None), [("author", 0, "John Lewis", None, True)])
        h.tagged["ol-OL1A"] = "third"
        self.assertEqual(who(h, line("b", "John Lewis"), None), [("author", 0, "John Lewis", "third", True)])

    def test_a_like_name_on_the_same_title_is_a_question(self):
        def ask(printed, told):
            h = held(told={("purok", "a"): ("authors", "keene")})
            h.key = lambda t: t.lower()
            h.by_isbn, h.by_ol, h.by_title, h.by_sound, h.by_book, h.one = *(defaultdict(list) for _ in range(5)), set()
            b = line("b", printed, title="Last Dance", isbns=[], ol_work=None, publisher=None)
            h.recs, h.work, h.edition = {("purok", "b"): b}, {("purok", "b"): "w"}, {("purok", "b"): "e"}
            h.by_title["last dance"], h.on["w"] = [("purok", "b")], [("purok", "b")]
            h.people[("purok", "b")] = [(told, printed, "author")]
            h.spelt["carolyn keene"]["keene"] = 5
            return place(h, line("a", "Carolyn Keene", title="Last Dance", isbns=[], ol_work=None, publisher=None))[0]
        self.assertEqual(ask("Caroline B. Cooney", "cooney"), "ask")
        self.assertEqual(ask("Carolyn Keene", "keene"), "here")
        self.assertEqual(ask("C. Keene (house name)", "keene"), "here")

    def test_an_adaptation_and_another_year_stay_apart(self):
        def put(title, authors=(), year=None, ol="OL1W", held_title="The Alchemist", held_year=1990):
            h = held()
            h.key = lambda t: t.lower().split(" (")[0]
            h.by_isbn, h.by_ol, h.by_title, h.by_sound, h.by_book, h.one = *(defaultdict(list) for _ in range(5)), set()
            b = line("b", *authors, title=held_title, isbns=[], ol_work=ol, publisher="House", year=held_year, format=None)
            k = ("purok", "b")
            h.recs, h.work, h.edition, h.on["w"] = {k: b}, {k: "w"}, {k: "e"}, [k]
            h.by_title["the alchemist"], h.by_ol["OL1W"] = [k], [k]
            h.people[k] = [("coelho", a, "author") for a in authors]
            return place(h, line("a", *authors, title=title, isbns=[], ol_work=ol, publisher="House", year=year, format=None))[0]
        by = ("Paulo Coelho",)
        self.assertEqual(put("The Alchemist", by), "here")
        self.assertEqual(put("The Alchemist (Graphic Novel)", by), "new")
        self.assertEqual(put("The Alchemist", by, held_title="The Alchemist (Graphic Novel)"), "new")
        self.assertEqual(put("The Alchemist (Graphic Novel)", by, held_title="The Alchemist (Graphic Novel)"), "here")
        self.assertEqual(put("The Alchemist", year=1990, ol=None), "here")      # nobody printed: title, publisher and year
        self.assertEqual(put("The Alchemist", year=1995, ol=None), "ask")
        self.assertEqual(put("The Alchemist", ol=None), "ask")

    def test_an_ebook_goes_to_the_book_it_names(self):
        h = held()
        h.key = lambda t: t.lower()
        h.by_isbn, h.work, h.edition = defaultdict(list), {("purok", "book"): "w"}, {}
        ebook = lambda of: line("e", title="Quofum", isbns=["9780345509703"], ol_work=None, publisher="Random House", edition_of=of)  # noqa: E731
        self.assertEqual(place(h, ebook("book"))[:3], ("here", "w", None))
        self.assertEqual(place(h, ebook("gone"))[0], "ask")


if __name__ == "__main__":
    unittest.main()
