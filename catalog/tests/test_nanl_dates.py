"""NANL registration dates (docs/catalog/editions.md "NANL dates"): a slip never becomes a price date. Plain asserts:

    .venv/Scripts/python tests/test_nanl_dates.py      (or: python -m unittest discover -s tests)
"""
from __future__ import annotations

import datetime as dt
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from boio_catalog.records import _from_nanl, _reg_date, believable_year  # noqa: E402

READ = dt.datetime(2026, 12, 12, 9, 30, tzinfo=dt.timezone.utc)


class BelievableYear(unittest.TestCase):
    def test_placeholders_and_slips(self):
        for src, y in (("rokomari", 1905), ("rokomari", 1820), ("ol_edition", 1900), ("nanl", 1953),
                       ("rokomari", 2028), ("nanl", 2028), ("rokomari", None)):
            self.assertIsNone(believable_year(src, y, READ), (src, y))

    def test_real(self):
        for src, y in (("rokomari", 1931), ("ol_edition", 1899), ("ol_edition", 1905), ("nanl", 1998), ("nanl", 2027),
                       ("rokomari", 2027)):
            self.assertEqual(believable_year(src, y, READ), y)


class RegDate(unittest.TestCase):
    def test_real(self):
        for s in ("2024-02-21", "1998-01-01", "2026-12-12"):
            self.assertEqual(_reg_date(s, READ), s)

    def test_slips(self):
        for s in ("9999-08-09", "0024-01-12", "2123-02-01", "2027-01-01", "1857-05-06",
                  "12024-01-12", "1-2-2024", "একুশে বইমেলা ২০২৪", "2022", None, ""):
            self.assertIsNone(_reg_date(s, READ), s)

    def test_price_date_falls_back_to_read(self):
        c = _from_nanl("9789840000000", {"Book Name (BN)": "বই", "Price": "800", "Year": "9999-08-09"}, READ)
        self.assertEqual((c.date, c.price_date, c.year), (None, "2026-12-12", None))
        c = _from_nanl("9789840000000", {"Book Name (BN)": "বই", "Price": "800", "Year": "2024-02-21"}, READ)
        self.assertEqual((c.date, c.price_date, c.year), ("2024-02-21", "2024-02-21", 2024))

    def test_year(self):
        def year(s):
            return _from_nanl("9789840000000", {"Book Name (BN)": "বই", "Year": s}, READ).year
        self.assertEqual(year("2027-01-01"), 2027)   # next fair, planned
        self.assertIsNone(year("2033-01-13"))


if __name__ == "__main__":
    unittest.main()
