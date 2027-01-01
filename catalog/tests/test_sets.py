"""Volumes sold together, kinds of series, publishers' own sets (sets.py, docs/catalog/series.md "Sets of volumes")."""

import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from boio_catalog.series_titles import parse_title, work_text  # noqa: E402
from boio_catalog.sets import fill_sets, span, stated_count  # noqa: E402


class Sets(unittest.TestCase):

    def test_listed_volumes_are_a_range(self):
        for t in ("তাফসীরে তাওযীহুল কুরআন - (১ম, ২য়, ৩য় খণ্ড)", "বেহেশতী জেওর (১, ২, ৩) খণ্ড", "সহজ পাঠ (১ম, ২য়,৩য় ও ৪র্থ ভাগ)"):
            self.assertEqual(span(work_text(t), parse_title(t))[0], 1, t)

    def test_not_volumes(self):
        for t in ("Hogwarts Library - Box Set (9 - 16 Years)", "মাসুদ রানা ১২৬, ১২৭ ও ১২৮ : সংকেত - ১, ২, ৩ খণ্ড"):
            self.assertIsNone(span(work_text(t), parse_title(t)), t)

    def test_count_is_not_a_volume(self):
        self.assertEqual(stated_count(work_text("বাংলাদেশ মুক্তিযুদ্ধ জ্ঞানকোষ (১০ খন্ড)")), 10)
        self.assertIsNone(stated_count(work_text("মিনানুল বারী (১খন্ড)")))
        self.assertEqual(parse_title("মিনানুল বারী (১খন্ড)").position, "১ম খণ্ড")
        self.assertNotEqual(parse_title("রবীন্দ্র-রচনাবলি (৩০ খণ্ড) রেক্সিন বাঁধাই").position, "৩০তম খণ্ড")

    def test_fill_sets(self):
        got = fill_sets([("a1", 1, "a", None), ("a", None, "a", None), ("b1", 1, "b", None), ("b2", 2, "b", None), ("x", 3, None, None)])
        self.assertEqual(got, {"a1": "a", "a": "a", "b1": "b", "b2": "b"})
        self.assertEqual(fill_sets([("a", 1, "o", None), ("b", 2, "v", None)]), {})      # one set, its publisher changed
        self.assertEqual(fill_sets([("a", 1, "o", None), ("b", 1, "o", None)]), {})      # one publisher, twice the same number
        self.assertEqual(fill_sets([("a", 1, "o", "o"), ("b", 2, "v", None)]), {"b": "v"})   # the series is split already


if __name__ == "__main__":
    unittest.main()
