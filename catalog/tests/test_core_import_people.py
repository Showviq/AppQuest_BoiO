"""Who a new record's writer is (core_import.who): what our own line says about them goes before the printed name."""
import unittest
from collections import Counter, defaultdict
from types import SimpleNamespace

from boio_catalog.core_import import Held, who


def held(told=None, tag=None):
    h = Held.__new__(Held)
    h.norm = lambda s: s.lower()
    h.on, h.people = defaultdict(list), defaultdict(list)
    h.spelt = defaultdict(Counter, {"john lewis": Counter({"politician": 3, "programmer": 9})})
    h.told, h.tag, h.tagged = told or {}, tag or {}, {}
    return h


def line(i, *authors, **more):
    return SimpleNamespace(source="purok", source_id=i, authors=list(authors), translators=[], editors=[], narrators=[], **more)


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


if __name__ == "__main__":
    unittest.main()
