"""Volumes sold together, kinds of series, publishers' own sets (sets.py, docs/catalog/series.md "Sets of volumes")."""
from __future__ import annotations

import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from boio_catalog.series import _named_series, _set_base, parse_title, work_text  # noqa: E402
from boio_catalog.sets import fill_sets, keep_set, line_tag, series_kind, set_lines, span, stated_count, verdict  # noqa: E402

# title, pages, price, volumes listed one by one → verdict, range
CASES = [
    ("রবীন্দ্র-রচনাবলি (১-৩০খণ্ড)", 20662, None, 30, ("set", (1, 30))),
    ("রবীন্দ্র-রচনাবলি (২১-২৫ খণ্ড)", None, None, 5, ("set", (21, 25))),
    ("রবীন্দ্র-রচনাবলি (৩০ খণ্ড) রেক্সিন বাঁধাই", 22000, None, 30, ("set", (1, 30))),
    ("রবীন্দ্র-রচনাবলি ১ম খন্ড -৩০ খণ্ড", None, 44000, 30, ("set", (1, 30))),
    ("রচনাবলী (২৫ খন্ড একত্রে)", 9733, None, 0, ("set", (1, 25))),
    ("সুবোধ ঘোষ রচনা সমগ্র (ভলিউম ১-১০)", None, None, 9, ("set", (1, 10))),
    ("রফিক আজাদ-রচনাবলি (খণ্ড১-৪)", 1336, None, 0, ("set", (1, 4))),
    ("পাঁচকড়ি দে রচনাবলী ( ১ থেকে ৬ খন্ড সেট)", 1650, None, 5, ("set", (1, 6))),
    ("বঙ্কিম রচনাবলি - ১০ খণ্ড", None, 11800, 6, ("set", (1, 10))),
    ("সুলভ শরৎ সমগ্র (১-২)", 2238, None, 0, ("set", (1, 2))),
    # one binding
    ("বেহেশতী জেওর (১ থেকে ১১ খণ্ড একত্রে)", 592, None, 11, ("book", (1, 11))),
    ("নজরুল-সঙ্গীত স্বরলিপি সংগ্রহ (১৭-২০ খণ্ড) - পঞ্চম সংকলন", 360, None, 0, ("book", (17, 20))),
    ("ঢাকার ইতিহাস -(১ম ও ২য় খন্ড একত্রে)", 1680, None, 3, ("book", (1, 2))),
    ("রাহে আমল ( ১-২খন্ড)", None, 220, 4, ("book", (1, 2))),
    # nothing to go by
    ("তোহফাতুল আলমাঈ (১-৮ খণ্ড)", None, None, 0, ("unsure", (1, 8))),
    # one volume, or no volumes at all
    ("রবীন্দ্র-রচনাবলি- ৮ খণ্ড", None, 1500, 30, None),
    ("রবীন্দ্র রচনাবলী - ৩০তম খণ্ড", 800, 1500, 30, None),
    ("উপন্যাস সমগ্র ৭ খণ্ড", 781, None, 4, None),
    ("মাসুদ রানা ১০১ ও ১০২: স্বর্গরাজ্য", 300, None, 9, None),
    ("নবারুন লার্নিং নাম্বারস্ বুক-১ (১-৫০)", None, 185, 0, None),
    ("পথের পাঁচালী", 300, None, 0, None),
]


class Sets(unittest.TestCase):
    def test_verdict(self):
        for t, pages, price, known, want in CASES:
            with self.subTest(t):
                self.assertEqual(verdict(work_text(t), parse_title(t), pages, price, known), want)

    def test_listed_volumes_are_a_range(self):
        for t in ("তাফসীরে তাওযীহুল কুরআন - (১ম, ২য়, ৩য় খণ্ড)", "বেহেশতী জেওর (১, ২, ৩) খণ্ড", "সহজ পাঠ (১ম, ২য়,৩য় ও ৪র্থ ভাগ)"):
            self.assertEqual(span(work_text(t), parse_title(t))[0], 1, t)

    def test_not_volumes(self):
        for t in ("Hogwarts Library - Box Set (9 - 16 Years)", "মাসুদ রানা ১২৬, ১২৭ ও ১২৮ : সংকেত - ১, ২, ৩ খণ্ড"):
            self.assertIsNone(span(work_text(t), parse_title(t)), t)

    def test_keep_set(self):
        self.assertTrue(keep_set(1, 9, set(), 9))                    # সত্যজিৎ রচনাবলী ১-৯, no volume listed
        self.assertTrue(keep_set(1, 10, {1, 8}, 10))                 # 2 of 10 listed: the set says more
        self.assertFalse(keep_set(1, 30, set(range(1, 31)), 30))     # রবীন্দ্র-রচনাবলি: its 30 volumes are there
        self.assertFalse(keep_set(11, 20, set(), 30))                # a part of a set
        self.assertFalse(keep_set(1, 5, set(), 10))
        self.assertTrue(keep_set(1, None, set(), 0))                 # "সকল খণ্ড"

    def test_count_is_not_a_volume(self):
        self.assertEqual(stated_count(work_text("বাংলাদেশ মুক্তিযুদ্ধ জ্ঞানকোষ (১০ খন্ড)")), 10)
        self.assertIsNone(stated_count(work_text("মিনানুল বারী (১খন্ড)")))
        self.assertEqual(parse_title("মিনানুল বারী (১খন্ড)").position, "১ম খণ্ড")
        self.assertNotEqual(parse_title("রবীন্দ্র-রচনাবলি (৩০ খণ্ড) রেক্সিন বাঁধাই").position, "৩০তম খণ্ড")

    def test_series_kind(self):
        s, c, p = ("single", "a", False), ("collection", "a", True), ("part", "a", False)
        self.assertEqual(series_kind([s, s, s, c]), "story")
        self.assertEqual(series_kind([c, c, c]), "set")
        self.assertEqual(series_kind([p, p]), "parts")
        self.assertEqual(series_kind([("single", x, False) for x in "abcd"]), "list")
        self.assertEqual(series_kind([s, s], distinct_volumes=True), "set")

    def test_set_lines(self):
        both = [(f"{p}{n}", str(n), p, "") for p in ("o", "v") for n in (1, 2)]
        self.assertEqual(set_lines(both)["o1"], ("o", ""))
        self.assertEqual(set_lines([("a", "1", "o", ""), ("b", "2", "v", ""), ("c", "3", "v", "")]), {})   # one set
        self.assertEqual(line_tag(work_text("রবীন্দ্র-রচনাবলী : ১ম খন্ড (কালানুক্রমিক)")), "কালানুক্রমিক")

    def test_fill_sets(self):
        got = fill_sets([("a1", 1, "a", None), ("a", None, "a", None), ("b1", 1, "b", None), ("b2", 2, "b", None), ("x", 3, None, None)])
        self.assertEqual(got, {"a1": "a", "a": "a", "b1": "b", "b2": "b"})
        self.assertEqual(fill_sets([("a", 1, "o", None), ("b", 2, "v", None)]), {})      # one set, its publisher changed
        self.assertEqual(fill_sets([("a", 1, "o", None), ("b", 1, "o", None)]), {})      # one publisher, twice the same number
        self.assertEqual(fill_sets([("a", 1, "o", "o"), ("b", 2, "v", None)]), {"b": "v"})   # the series is split already

    def test_names(self):
        self.assertEqual(_set_base(work_text("আল মাহমুদ রচনাবলি ১ - ১৩খণ্ড")), "আল মাহমুদ রচনাবলি")
        self.assertIn("কিশোর মুসা রবিন", _named_series(work_text("তিন রহস্য ( কিশোর মুসা রবিন সিরিজ )")))
        self.assertIn("goosebumps", _named_series("goosebumps : 27 a night in terror tower"))
        self.assertEqual(_named_series(work_text("পথের পাঁচালী")), [])


if __name__ == "__main__":
    unittest.main()
