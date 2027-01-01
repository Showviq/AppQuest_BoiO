import unittest

from boio_catalog import purok
from boio_catalog.series_titles import parse_title


class Records(unittest.TestCase):
    def test_needs_evidence(self):
        ok = {"kind": "volume", "basis": "gap", "title": "ক ২", "authors": ["খ"]}
        self.assertEqual(purok.problems(ok), [])
        self.assertTrue(purok.problems({**ok, "basis": "source"}))          # no url
        self.assertTrue(purok.problems({**ok, "authors": []}))              # nobody named
        self.assertTrue(purok.problems({**ok, "basis": "guess"}))

    def test_retired_is_no_candidate(self):
        d = {"title": "ক ২", "authors": ["খ"]}
        self.assertEqual(purok.cand("x", d).lang, "bn")
        self.assertIsNone(purok.cand("x", {**d, "retired": "wrong"}))

    def test_titles_read_back(self):
        for base, pos, n, parts, want in (("সময়ের স্বর", "২য় খণ্ড", 1, True, "সময়ের স্বর - ১ম খণ্ড"),
                                          ("পাণ্ডব গোয়েন্দা", "৩", 14, False, "পাণ্ডব গোয়েন্দা ১৪"),
                                          ("তিন গোয়েন্দা", "ভলিউম ৩", 7, True, "তিন গোয়েন্দা ভলিউম ৭"),
                                          ("সাহিত্য সম্ভার", "৩য় ভাগ", 2, True, "সাহিত্য সম্ভার - ২য় ভাগ")):
            t = purok.gap_title(base, pos, n, parts)
            self.assertEqual(t, want)
            self.assertEqual(parse_title(t).vol_key, str(n))


class SiteRecords(unittest.TestCase):
    """A publisher's own page: matched with a record we hold, or the same printing by title."""

    def site(self, sid, title, joins=None, isbn=None, year=None):
        return purok.cand(sid, {"kind": "work", "basis": "source", "title": title, "authors": ["খ"], "publisher": "গ",
                                "isbn": isbn, "year": year, "cover": "https://x/y.jpg", "joins": joins})

    def test_cover_only_from_the_publisher(self):
        d = {"kind": "work", "basis": "list", "url": "https://x", "title": "ক", "authors": ["খ"], "cover": "https://x/y.jpg"}
        self.assertTrue(purok.problems(d))
        self.assertEqual(purok.problems({**d, "basis": "source"}), [])


if __name__ == "__main__":
    unittest.main()
