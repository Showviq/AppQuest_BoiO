import unittest

from collections import Counter

from boio_catalog.formulas import same_original
from boio_catalog.records import Cand, clean_record
from boio_catalog.text import fix_typing


class TypingSlips(unittest.TestCase):
    def test_impossible_sequences(self):
        for a, b in (("বাংলা গানের জীবনমুুখী কারিগর", "বাংলা গানের জীবনমুখী কারিগর"), ("ভালো ছাত্র হওয়ার কেীশল", "ভালো ছাত্র হওয়ার কৌশল"),
                     ("পশুপতি চট্রোপাধ্যায়", "পশুপতি চট্টোপাধ্যায়"), ("গৌতম ভট্রাচার্য", "গৌতম ভট্টাচার্য"), ("চট্রগ্রামের ইতিহাস", "চট্টগ্রামের ইতিহাস")):
            self.assertEqual(fix_typing(a), b)

    def test_right_words_stay(self):
        for s in ("টোমাস ট্রান্সট্রোমার", "হাট্টিমাটিম", "রাষ্ট্রভাষা", "The Eel", "পাহােড়", None):
            self.assertEqual(fix_typing(s), s)

    def test_a_record_is_set_right(self):
        c = Cand(source="nanl", source_id="1", title="জীবনমুুখী গান", authors=["প্রণব চট্রোপাধ্যায়"])
        n = Counter()
        self.assertTrue(clean_record(c, n))
        self.assertEqual((c.title, c.authors, n["impossible letter sequence set right"]), ("জীবনমুখী গান", ["প্রণব চট্টোপাধ্যায়"], 1))

    def test_original_title(self):
        self.assertEqual(same_original("চলে এসো এক কাপড়ে", "চলে এসা এক কাপড়ে", "bn"), "চলে এসো এক কাপড়ে")
        self.assertEqual(same_original("গোঁসাইবাগানের ভূত", "গোঁসাইবাগানের ভূত ( অদ্ভুতুড়ে সিরিজ ১ )", "bn"), "গোঁসাইবাগানের ভূত")
        self.assertEqual(same_original("সূর্য দীঘল বাড়ী", "আরেক নাম", "bn"), "আরেক নাম")
        self.assertEqual(same_original("মা", "Мать", "ru"), "Мать")


if __name__ == "__main__":
    unittest.main()
