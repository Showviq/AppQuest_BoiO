import unittest

from boio_catalog import purok
from boio_catalog.build import Cand
from boio_catalog.series import parse_title


class Keys:
    """Stands in for Normalizer: lower case, nukta and punctuation dropped."""
    def __call__(self, t):
        return " ".join("".join(ch if ch.isalnum() or "ঀ" <= ch <= "৿" else " " for ch in t.lower().replace("়", "")).split())

    def prime(self, ts):
        pass


def c(source, sid, title, authors=(), publisher=None):
    return Cand(source, sid, title=title, authors=list(authors), publisher=publisher)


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


class Attach(unittest.TestCase):
    def join(self, cands):
        groups = [[i] for i in range(len(cands))]
        n = purok.attach(groups, cands, Keys(), Keys())
        return n, sorted(sorted(g) for g in groups)

    def test_joins_the_real_record(self):
        n, g = self.join([c("rokomari", "1", "সময়ের স্বর (১ম খণ্ড)", ["মনোয়ারুল হক"]),
                          c("purok", "a", "সময়ের স্বর - ১ম খণ্ড", ["মনোয়ারুল হক"])])
        self.assertEqual((n, g), (1, [[0, 1]]))

    def test_listed_book_under_its_own_title(self):
        n, _ = self.join([c("nanl", "1", "রত্নদ্বীপ", ["কাজী আনোয়ার হোসেন"]),
                          c("purok", "a", "মাসুদ রানা ১২ : রত্নদ্বীপ", ["কাজী আনোয়ার হোসেন"])])
        self.assertEqual(n, 1)

    def test_series_named_without_a_number(self):
        n, _ = self.join([c("rokomari", "1", "মাসুদ রানা : গুপ্তসংঘ", ["কাজী আনোয়ার হোসেন"]),
                          c("purok", "a", "মাসুদ রানা ৩৪৭ : গুপ্তসংঘ", ["কাজী আনোয়ার হোসেন"])])
        self.assertEqual(n, 1)

    def test_other_volume_or_other_people_stay_apart(self):
        n, _ = self.join([c("rokomari", "1", "সময়ের স্বর (২য় খণ্ড)", ["মনোয়ারুল হক"]),
                          c("rokomari", "2", "সময়ের স্বর (১ম খণ্ড)", ["অন্য কেউ"]),
                          c("purok", "a", "সময়ের স্বর - ১ম খণ্ড", ["মনোয়ারুল হক"])])
        self.assertEqual(n, 0)


if __name__ == "__main__":
    unittest.main()
