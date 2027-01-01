"""Prize and bestseller words a shop adds to a title (docs/catalog/matching.md "Sales words in a title")."""
import unittest

from boio_catalog.text import strip_sales_text as s


class SalesText(unittest.TestCase):
    def test_bracket(self):
        self.assertEqual(s("সাগর থেকে ফেরা (রবীন্দ্র পুরস্কারপ্রাপ্ত)"), "সাগর থেকে ফেরা")
        self.assertEqual(s("চিরঞ্জীব বনৌষধি - ১ম খণ্ড (রবীন্দ্র পুরস্কারপ্রাপ্ত)"), "চিরঞ্জীব বনৌষধি - ১ম খণ্ড")
        self.assertEqual(s("রবীন্দ্রনাথ (প্রথম খণ্ড)"), "রবীন্দ্রনাথ (প্রথম খণ্ড)")

    def test_latin_name(self):
        self.assertEqual(s("occupy the streets award winning authors books", True), "occupy the streets")
        self.assertEqual(s("the logic of practice  paperback", True), "the logic of practice")
        self.assertEqual(s("cironjib bonowshodi 7th khondo rabindhra award", True), "cironjib bonowshodi 7th khondo")
        self.assertEqual(s("fox wins awards", True), "fox wins awards")

    def test_titles_about_prizes_stay(self):
        for t in ("ভালো কাজের পুরস্কার", "স্বাধীনতা পুরস্কার", "(নোবেল পুরস্কার)"):
            self.assertEqual(s(t), t)


if __name__ == "__main__":
    unittest.main()
