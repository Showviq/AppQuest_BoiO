import unittest

from boio_catalog.sources.wd_authors import _distinctive, _nfc, literals, name_like


class Literals(unittest.TestCase):
    def test_bangla_is_looked_up_in_bangla(self):
        self.assertEqual(literals("হুমায়ূন আহমেদ"), ['"হুমায়ূন আহমেদ"@bn'])

    def test_latin_in_english_and_mul_and_title_case(self):
        got = literals("HUMAYUN AHMED")
        self.assertIn('"Humayun Ahmed"@en', got)
        self.assertIn('"HUMAYUN AHMED"@mul', got)

    def test_library_spelling_also_in_bangla(self):
        self.assertTrue(any(x.endswith("@bn") for x in literals("Humāẏūna Āhameda")))


class NameLike(unittest.TestCase):
    def test_group_and_junk_credits_are_skipped(self):
        for n in ["1300 Scholars", "22 Editors", "(Retired)", "19th cent.* Āripha", "10 Writers-Joint Production"]:
            self.assertFalse(name_like(n), n)
        for n in ["Humayun Ahmed", "হুমায়ূন আহমেদ", "A B M Shamsul Huda"]:
            self.assertTrue(name_like(n), n)

    def test_html_entities_decoded(self):
        self.assertEqual(_nfc("&#346;r&#299;la"), "Śrīla")


class Distinctive(unittest.TestCase):
    def test_short_or_generic_titles_are_not_evidence(self):
        self.assertFalse(_distinctive("মা"))
        self.assertFalse(_distinctive("কবিতা"))
        self.assertTrue(_distinctive("নন্দিত নরকে"))


if __name__ == "__main__":
    unittest.main()
