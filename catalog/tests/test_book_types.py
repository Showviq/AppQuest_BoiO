"""Book types (docs/catalog/types.md "Book types"): reports and reference works. Plain asserts:

    .venv/Scripts/python tests/test_book_types.py      (or: python -m unittest discover -s tests)
"""
from __future__ import annotations

import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from boio_catalog.text import book_type, is_reference, is_report  # noqa: E402

REPORTS = [   # institution publisher + a report title
    "জনশুমারি ও গৃহগণনা ২০২২ জেলা রিপোর্ট- সিলেট",
    "কৃষি শুমারি ২০১৯, জেলা প্রতিবেদন: বান্দরবান",
    "খানারআয় ও ব্যয়জরিপ ২০২২",
    "জাতীয় শিশুশ্রম জরিপ ২০২২ বাংলাদেশ প্রভিশনাল রিপোর্ট",
    "বার্ষিক প্রতিবেদন ২০২২-২০২৩",
    "Proceedings of ICECE 2006",
    "Census of agriculture, 1996.",
    "Child nutrition survey of Bangladesh, 1992",
    "Report on social safety net programs, 2007.",
]
NOT_REPORTS = [   # institution publisher, but a book
    "বাংলা কারক সমীক্ষা",                  # a study (Bangla Academy)
    "বেনী সংহার নাটক সমীক্ষা",
    "বাংলাদেশ সাংস্কৃতিক সমীক্ষামালা - ১০: লোকসঙ্গীত",
    "টেকনিক্যাল রিপোর্ট প্রণয়ন",            # how to write reports
    "Report Writing for Business",
    "Handbook on election reporting",
    "Biswer protham reporter",
    "A survey of Bengali literature",       # weak word, no year
    "Statistical Procedures for Agricultural Research",
]
REFERENCE = [
    "সংসদ বাংলা অভিধান", "উদ্ধৃতি-অভিধান", "ব্যবহারিক শব্দকোষ", "নলেজ এনসাইক্লোপিডিয়া",
    "সীরাত বিশ্বকোষ ১৬শ খণ্ড", "Oxford Wordpower Dictionary", "Merriam-Webster's Collegiate Thesaurus",
    "World Atlas", "Atlas of Human Anatomy (with CD Rom)", "Collins Mini Atlas Of The Worlds",
]
NOT_REFERENCE = ["Atlas Shrugged", "Cloud Atlas", "অভিধানের বাইরে",  "The Atlas Six"]


class BookTypes(unittest.TestCase):
    def test_reports(self):
        for t in REPORTS:
            assert is_report(t, True), t
            assert not is_report(t, False), t       # a trade house's "রিপোর্ট" is a book
        for t in NOT_REPORTS:
            assert not is_report(t, True), t

    def test_literary_category_vetoes(self):
        assert not is_report("গোয়েন্দা রিপোর্ট ২০২২", True, ["Thriller"])
        assert not is_reference("The Dictionary of Lost Words", ["Historical Fiction"])

    def test_reference(self):
        for t in REFERENCE:
            assert is_reference(t), t
        for t in NOT_REFERENCE:
            assert not is_reference(t), t

    def test_order(self):
        assert book_type(entry="periodical", academic=True, report=True, reference=True) == "periodical"
        assert book_type(entry=None, academic=True, report=True, reference=False) == "report"
        assert book_type(entry=None, academic=True, report=False, reference=True) == "academic"
        assert book_type(entry=None, academic=False, report=False, reference=True) == "reference"
        assert book_type(entry=None, academic=False, report=False, reference=False) is None


if __name__ == "__main__":
    unittest.main()


class UninvertTest(unittest.TestCase):
    def test_turns(self):
        from boio_catalog.text import uninvert_name as u
        for a, b in [("Ganguli, Taraknath", "Taraknath Ganguli"), ("Quader, Md. Abdul.", "Md. Abdul Quader"),
                     ("Haka, Māsudula Ḍa.", "Māsudula Haka"), ("Khābīrujjāmāna, Esa. Ema.", "Esa. Ema. Khābīrujjāmāna"),
                     ("Datta, Dilip Kumar Dr.", "Dilip Kumar Datta")]:
            self.assertEqual(u(a), b)

    def test_keeps(self):
        from boio_catalog.text import uninvert_name as u
        for n in ["Rahim, Karim and Others", "Abdul, Karim Sarkar", "Rahman, PhD", "Rāmamohana Semināra, Calcutta",
                  "Banerji, Gopal Chandra rai bahadur", "হুমায়ূন আহমেদ", "Smith, Jr."]:
            self.assertEqual(u(n), n)
