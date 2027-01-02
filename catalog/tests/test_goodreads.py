"""Goodreads' count of ratings on an Open Library work (boio_catalog/goodreads.py). No database, no files."""
import unittest

from boio_catalog import goodreads as G


class Match(unittest.TestCase):
    WORKS = [("OL1W", 76, "The Red Tent", "Anita Diamant"), ("OL2W", 3, "The red tent", "Anita Diamant"), ("OL3W", 9, "The Heart of the Matter", "Graham Greene"),
             ("OL4W", 50, "The Hobbit", "John Ronald Reuel Tolkien"), ("OL5W", 5, "", "Nobody")]

    def test_title_and_writer(self):
        self.assertEqual(G.match([(450_000, "The Red Tent", "Anita Diamant")], self.WORKS), {"OL1W": 450_000})
        self.assertEqual(G.match([(9_000, "The Hobbit (Middle-earth, #0)", "J.R.R. Tolkien")], self.WORKS), {"OL4W": 9_000})

    def test_the_same_title_by_somebody_else(self):
        self.assertEqual(G.match([(88_000, "Heart of the Matter", "Emily Giffin")], self.WORKS), {})
        self.assertEqual(G.match([(5_000, "", "Nobody"), (5_000, "The Red Tent", "")], self.WORKS), {})

    def test_writer(self):
        self.assertEqual(G.writer("Kurt Vonnegut Jr."), ("vonnegut", "k"))
        self.assertIsNone(G.writer("সত্যজিৎ রায়"))


if __name__ == "__main__":
    unittest.main()
