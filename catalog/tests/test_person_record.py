import unittest

from boio_catalog.build import best_ol_author

OL = {"/authors/OL660A": {"wikidata": "Q1683785", "born": 1904, "died": 1976}, "/authors/OL3877A": {},
      "/authors/OL9A": {"wikidata": "Q5", "born": 1900}, "/authors/OL2478A": {"born": 1918}}


class BestOpenLibraryRecord(unittest.TestCase):
    def test_the_record_that_knows_the_item(self):
        self.assertEqual(best_ol_author({"/authors/OL3877A", "/authors/OL660A"}, OL, None), "/authors/OL660A")

    def test_the_persons_own_item_first(self):
        self.assertEqual(best_ol_author({"/authors/OL9A", "/authors/OL660A"}, OL, "Q5"), "/authors/OL9A")

    def test_a_record_of_the_namesake_is_not_used(self):
        self.assertEqual(best_ol_author({"/authors/OL3877A", "/authors/OL660A"}, OL, "Q5"), "/authors/OL3877A")
        self.assertIsNone(best_ol_author({"/authors/OL660A"}, OL, "Q5"))

    def test_life_years_then_the_oldest_record(self):
        self.assertEqual(best_ol_author({"/authors/OL3877A", "/authors/OL2478A"}, OL, None), "/authors/OL2478A")
        self.assertEqual(best_ol_author({"/authors/OL77A", "/authors/OL3877A"}, OL, None), "/authors/OL77A")

    def test_none(self):
        self.assertIsNone(best_ol_author(set(), OL, "Q5"))


if __name__ == "__main__":
    unittest.main()
