"""Which ISBN conflicts go to the review queue (build.isbn_conflict_worth_review): only pairs that
could still be one book. Cases from the open queue, 2026-12-12.

    .venv/Scripts/python tests/test_isbn_conflict.py      (or: python -m unittest discover -s tests)
"""
from __future__ import annotations

import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from boio_catalog.build import Cand, isbn_conflict_worth_review  # noqa: E402


def c(title, authors=(), title_rom=None, translators=()):
    return Cand("x", title, title=title, title_rom=title_rom, authors=list(authors), translators=list(translators))


class WorthReview(unittest.TestCase):
    def test_plain_reuse_not_queued(self):
        # one publisher's ISBN printed on unrelated books by different writers
        for a, b in [
            (c("মাই ব্রিফ হিস্ট্রি", ["স্টিফেন হকিং"]), c("ফিরে এসে ডাকবে যখন দয়িতা বলে", ["তামান্না সুলতানা তুলি"])),
            (c("আমি কে", ["তুলি আলম"]), c("তুমি আসবে বলে", ["মোঃ তাজউদ্দিন"])),
            (c("Conversation With My Unborn Child", ["Marzia Lipi"]), c("আত্মআলাপন", ["ড. মাফরুহা হোসেন সেঁজুতি"])),
            (c("দুই বাংলার নির্বাচিত কিশোর গল্প সংকলন"), c("পরিচয় নবজাতকের সুন্দর নাম")),
        ]:
            self.assertFalse(isbn_conflict_worth_review(a, b), (a.title, b.title))

    def test_same_person_queued(self):
        # same writer, another title: may be a retitled edition, a person decides
        self.assertTrue(isbn_conflict_worth_review(c("মাল্যবান", ["জীবনানন্দ দাশ"]),
                                                   c("জীবনানন্দের উপন্যাস", ["Jibanananda Das"])))

    def test_title_is_the_other_records_person(self):
        # a registry record titled with its author's name
        self.assertTrue(isbn_conflict_worth_review(c("Ālamagīra Kabira"),
                                                   c("চলচ্চিত্র ও জাতীয় মুক্তি", ["আলমগীর কবির"])))

    def test_romanized_title_inside_the_other(self):
        self.assertTrue(isbn_conflict_worth_review(c("Postaracitra"), c("পোস্টারচিত্রঃ কাইয়ুম চৌধুরী ও অন্যান্য")))


if __name__ == "__main__":
    unittest.main()
