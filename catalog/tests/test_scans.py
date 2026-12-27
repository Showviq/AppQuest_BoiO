import unittest

from boio_catalog.scans import attach, same_name, titles


class Scans(unittest.TestCase):
    def test_a_name_across_scripts_and_order(self):
        self.assertTrue(same_name("সমরেশ বসু", "Basu, Samaresh"))
        self.assertTrue(same_name("নৃপেন্দ্রকৃষ্ণ চট্টোপাধ্যায়", "Chattopadhyay,nripendra Krishna"))
        self.assertFalse(same_name("সমরেশ বসু", "Basu, Samarendra"))
        self.assertFalse(same_name("সমরেশ", "Basu, Samaresh"))           # one name alone is nobody

    def test_titles(self):
        self.assertTrue(set(titles("Kolahal Ed. 2nd")) & set(titles("Kolahal")))
        self.assertTrue(set(titles("Badsajadi বাদসাজাদী")) & set(titles("বাদসাজাদী")))

    def test_attach(self):
        card = {"title": "উত্তরঙ্গ", "sources": []}
        left = attach([card], [{"identifier": "dli.a", "title": "Uttaranga", "creator": "Basu, Samaresh"},
                               {"identifier": "dli.b", "title": "Daha", "creator": "Basu, Samaresh", "date": "1955"}])
        self.assertEqual(len(card["scans"]), 1)
        self.assertEqual(left, ["dli.b | Daha | Basu, Samaresh"])


if __name__ == "__main__":
    unittest.main()
