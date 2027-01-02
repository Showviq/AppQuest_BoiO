"""The RokomariBG data set (boio_catalog/sources/rokomari_bg.py): which page is of which book. No database."""
from __future__ import annotations

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from boio_catalog.sources import rokomari_bg as R  # noqa: E402


class SameTitle(unittest.TestCase):
    def test_one_book(self):
        for a, b in (("কাশবনের কন্যা", "কাশবনের কন্যা (হার্ডকভার)"), ("বাংলার ইতিহাস", "বাংলার ইতিহাস : প্রাচীন যুগ"),
                     ("শাপমোচন", "শাপমোচন"), ("গল্পসমগ্র ১ম খণ্ড", "গল্পসমগ্র প্রথম খণ্ড"), ("সাঁতারু ও জলকন্যা", "সাতারু ও জলকন্যা")):
            self.assertTrue(R.same_title(a, b), (a, b))

    def test_an_isbn_used_again(self):
        for a, b in (("শ্রেষ্ঠ রম্যরচনা", "বাংলা গদ্যের পদাঙ্ক"), ("উড়ুক্কু", "দুধভাতে উৎপাত"), ("অপরাজিত", "অপরাজিতা"), ("", "উড়ুক্কু"), (None, None)):
            self.assertFalse(R.same_title(a, b), (a, b))

    def test_two_volumes(self):
        self.assertFalse(R.same_title("রচনাবলী ১", "রচনাবলী ২"))
        self.assertFalse(R.same_title("রচনাবলী", "রচনাবলী ২"))
        self.assertFalse(R.same_title("রচনাবলী ১ম খণ্ড", "রচনাবলী ২য় খণ্ড"))

    def test_the_text_without_the_page_button(self):
        long = "গ্রামের এক জেলের জীবন নিয়ে লেখা একটি উপন্যাস। " * 4
        self.assertEqual(R.text_of({"book_summary": long + " Show More"}), long.strip())
        self.assertIsNone(R.text_of({"book_summary": "Show More"}))


if __name__ == "__main__":
    unittest.main()
