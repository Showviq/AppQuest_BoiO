"""clean.apply_patches: set and drop on one clean record (docs/catalog/overview.md)."""
import unittest
from collections import Counter

from boio_catalog.clean import apply_patches, cleaner_hash, says


class Hash(unittest.TestCase):
    def test_a_reworded_comment_cleans_nothing_again(self):
        was = 'def f(x):\n    """Old words."""\n    return x + 1     # why\n'
        self.assertEqual(says(was), says('def f(x):\n\n    """New words."""\n    # moved\n    return x + 1\n'))
        self.assertNotEqual(says(was), says(was.replace("1", "2")))

    def test_purok_has_a_cleaner_of_its_own(self):
        self.assertEqual(cleaner_hash("nanl"), cleaner_hash())
        self.assertNotEqual(cleaner_hash("purok"), cleaner_hash())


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
