"""clean.apply_patches: set and drop on one clean record (docs/12-clean-sources.md)."""
import unittest
from collections import Counter

from boio_catalog.clean import apply_patches


class PatchTest(unittest.TestCase):
    def test_set_and_drop(self):
        st = Counter()
        d = apply_patches({"cover": "https://x/1.jpg", "authors": ["A", "B"], "title": "T"},
                          [(1, "set", "cover", None), (2, "drop", "authors", "B"), (3, "set", "title", "T2")], st)
        self.assertEqual(d, {"cover": None, "authors": ["A"], "title": "T2"})
        self.assertEqual(st["patch applied"], 3)

    def test_null_on_a_list_means_nobody(self):
        d = apply_patches({"translators": ["A"], "year": 1900},
                          [(1, "set", "translators", None), (2, "set", "year", None)], Counter())
        self.assertEqual(d, {"translators": [], "year": None})

    def test_skips_what_no_longer_applies(self):
        st = Counter()
        d = apply_patches({"authors": ["A"], "title": "T"},
                          [(1, "drop", "authors", "Z"), (2, "drop", "title", "T"), (3, "set", "nope", 1)], st)
        self.assertEqual(d, {"authors": ["A"], "title": "T"})
        self.assertEqual(st["patch skipped: value not in field"], 2)
        self.assertEqual(st["patch skipped: unknown field"], 1)


if __name__ == "__main__":
    unittest.main()
