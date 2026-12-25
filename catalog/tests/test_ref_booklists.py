import unittest

from boio_catalog.ref_booklists import list_items, match_years, year_fits

BN = """লেখক পরিচিতি (১৯৪৮)।
== গ্রন্থতালিকা ==
=== উপন্যাস ===
নন্দিত নরকে (১৯৭২)
* শঙ্খনীল কারাগার, ১৯৭৩
গীতবিতান (১৩৩৮ বঙ্গাব্দ)
চিতা (১৩৪০)
এইসব দিনরাত্রি (৩য় সংস্করণ, ১৯৯০)
=== চলচ্চিত্র ===
আগুনের পরশমণি (১৯৯৪)
== পুরস্কার ==
লেখক শিবির পুরস্কার (১৯৭৩)"""


class BookLists(unittest.TestCase):
    def test_items(self):
        self.assertEqual([(t, y) for t, y, _l in list_items(BN)],
                         [("নন্দিত নরকে", 1972), ("শঙ্খনীল কারাগার", 1973), ("চিতা", 1340)])

    def test_year_fits(self):
        self.assertTrue(year_fits(1972, 1948, 2012))
        self.assertFalse(year_fits(1340, None, None))      # a Bangla calendar year with no mark
        self.assertFalse(year_fits(1950, 1948, 2012))
        self.assertFalse(year_fits(2025, 1948, 2012))

    def test_match(self):
        works = [("w1", ["নন্দিত নরকে"]), ("w2", ["শঙ্খনীল কারাগার", "Shonkhonil Karagar"]), ("w3", ["চিতা"]), ("w4", ["চিতা"])]
        got = match_years(list_items(BN), works, english=False)
        self.assertEqual({w: y for w, (y, _l) in got.items()}, {"w1": 1972, "w2": 1973})   # two works called চিতা: nothing

    def test_two_years_say_nothing(self):
        items = [("ক খ গ", 1950, ""), ("ক খ গ", 1961, "")]
        self.assertEqual(match_years(items, [("w", ["ক খ গ"])], False), {})


if __name__ == "__main__":
    unittest.main()
