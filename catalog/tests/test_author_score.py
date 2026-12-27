import unittest

from boio_catalog import author_score as S


class Score(unittest.TestCase):
    def test_tiers(self):
        self.assertEqual(S.tier({"bangla": 40, "shop": 60, "langs": 110, "views": 200000, "readers": 30000}), "popular")
        self.assertEqual(S.tier({"bangla": 3, "langs": 31, "readers": 90}), "popular")      # few readers there, wanted here
        self.assertEqual(S.tier({"bangla": 2, "langs": 13, "readers": 67000}), "popular")    # James Clear
        self.assertEqual(S.tier({"readers": 2500}), "known")
        self.assertEqual(S.tier({"langs": 40, "views": 90000}), "known")                     # Wikipedia counts once
        self.assertEqual(S.tier({"bangla": 1, "readers": 600}), "known")
        self.assertEqual(S.tier({"readers": 600}), "other")

    def test_the_right_page(self):
        pages = {"John Lewis": {"qid": "Q1", "desc": "American politician"}, "Jo Doe": {"qid": "Q2", "desc": "cricketer"}}
        self.assertIsNone(S.page_of({"name": "John Lewis", "qid": "Q9"}, pages))           # we know him to be somebody else
        self.assertEqual(S.page_of({"name": "村上春樹", "latin": ["John Lewis"], "qid": "Q1"}, pages)["qid"], "Q1")
        self.assertIsNone(S.page_of({"name": "Jo Doe", "qid": None}, pages))

    def test_views_only_where_they_matter(self):
        self.assertFalse(S.views_matter({"langs": 110, "bangla": 40}))
        self.assertTrue(S.views_matter({"langs": 3, "readers": 2500}))

    def test_a_page_found_by_name(self):
        self.assertTrue(S.writer({"qid": "Q1", "desc": "American novelist (born 1950)"}))
        self.assertFalse(S.writer({"qid": "Q1", "desc": "Australian cricketer"}))
        self.assertFalse(S.writer({"qid": "Q1", "desc": "writers of that name", "dis": True}))
        self.assertFalse(S.writer(None))


if __name__ == "__main__":
    unittest.main()
