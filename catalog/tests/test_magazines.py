import unittest
from unicodedata import normalize

from boio_catalog.magazines import issue, magazine_of, place

MAGS = [{"key": "desh", "name": "দেশ"}, {"key": "anandadhara", "name": "আনন্দধারা", "aliases": ["আনন্দ ধারা"]},
        {"key": "saptahik2000", "name": "সাপ্তাহিক ২০০০"}, {"key": "zero", "name": "জিরো টু ইনফিনিটি"}, {"key": "kk", "name": "কিশোরকণ্ঠ", "aliases": ["কিশোর কণ্ঠ"]}]


class Issues(unittest.TestCase):
    def test_dates_and_numbers(self):
        for t, pos, sk in ((" - ৫ জুন ‘ ১৩", "৫ জুন ২০১৩", 20130605), (" - জুলাই ‘ ১২", "জুলাই ২০১২", 20120700),
                           (" - ১৬-২৮ ফেব্রুয়ারী ‘ ১৩", "১৬–২৮ ফেব্রুয়ারি ২০১৩", 20130216), (" - আষাঢ় ১৪২০", "আষাঢ় ১৪২০", 20130600),
                           (", জুলাই, ২০২৫", "জুলাই ২০২৫", 20250700), (" মে-জুন ২০২৪", "মে–জুন ২০২৪", 20240500),
                           (" (জানুয়ারি সংখ্যা-২০২১)", "জানুয়ারি ২০২১", 20210100), (" (ফেব্রুয়ারি-2022)", "ফেব্রুয়ারি ২০২২", 20220200),
                           (" -৭ম বর্ষ তৃতীয় সংখ্যা", "৭ম বর্ষ, ৩য় সংখ্যা", 7003), (" : চৈত্র ১৪২১", "চৈত্র ১৪২১", 20150300),
                           (", বর্ষ - ৭ সংখ্যা - ১৮ সেপ্টেম্বর- ২০২১", None, None), ("", None, None)):
            got = issue(t)
            if pos:
                self.assertEqual(got, (normalize("NFC", pos), sk), t)
        self.assertEqual(issue(" : ঈদ ফ্যাশন ক্যাটালগ ২০১৩"), (normalize("NFC", "ঈদ ফ্যাশন ক্যাটালগ ২০১৩"), 20130000))
        self.assertEqual(issue(" - নবপর্যায় ৭৯তম সংখ্যা, ২০১৯"), (normalize("NFC", "৭৯তম সংখ্যা, ২০১৯"), 20190079))
        self.assertEqual(issue(" ২৮৮"), (normalize("NFC", "২৮৮তম সংখ্যা"), 288))
        self.assertEqual(issue(", বর্ষ - ৭ সংখ্যা - ১৮ সেপ্টেম্বর- ২০২১")[1] // 100, 202109)

    def test_names(self):
        key = lambda t: (m := magazine_of(t, MAGS)) and m[0]["key"]
        self.assertEqual(key("দেশ - মে ’ ১২"), "desh")
        self.assertIsNone(key("দেশ বিদেশ - মে ’ ১২"))
        self.assertEqual(key("আনন্দ ধারা মে ’১২"), "anandadhara")
        self.assertEqual(key("সাপ্তাহিক ২০০০ - জুলাই ‘ ১২"), "saptahik2000")
        self.assertIsNone(key("সাপ্তাহিক - জুলাই ‘ ১২"))
        self.assertIsNone(key("পাই জিরো টু ইনফিনিটি - জুন ‘ ১৩"))
        self.assertEqual(key("কিশোর কন্ঠ - মে ‘ ১৩"), "kk")

    def test_place(self):
        shop = {str(i): (f"দেশ - {m} ২০১২", False) for i, m in enumerate(("মে", "জুন", "জুলাই", "আগস্ট", "মার্চ"))}
        self.assertEqual(place(shop, set(), MAGS), {})                                    # 5 from a shop: no page
        self.assertEqual(len(place(shop, set(), [{**MAGS[0], "popular": True}])["desh"]), 5)
        self.assertEqual(len(place({**shop, "x": ("দেশ মে ‘ ১২", True)}, set(), MAGS)), 0)  # a double is not a sixth
        self.assertEqual(len(place({**shop, "x": ("দেশ - মার্চ ২০১৪", False)}, {"x"}, MAGS)["desh"]), 6)
        six = place({**shop, "y": ("দেশ - এপ্রিল ২০১২", False)}, set(), MAGS)["desh"]
        self.assertEqual([e[1] for e in six][:3], ["মার্চ ২০১২", "এপ্রিল ২০১২", "মে ২০১২"])


if __name__ == "__main__":
    unittest.main()
