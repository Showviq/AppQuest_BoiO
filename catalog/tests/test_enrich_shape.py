import unittest

from boio_catalog.enrich import shape_problem

BN = "এটি একটি উপন্যাস। এর গল্প ঢাকায়।"


class ShapeTest(unittest.TestCase):
    def test_good(self):
        self.assertIsNone(shape_problem(BN, "A novel by Humayun Ahmed. It is set in Dhaka, published in 1990."))

    def test_one_sentence(self):
        self.assertEqual(shape_problem(BN, "A novel by Humayun Ahmed."), "one sentence")
        self.assertEqual(shape_problem("এটি একটি উপন্যাস।", "A novel. Set in Dhaka."), "one sentence")

    def test_abbreviation_is_not_a_sentence_end(self):
        self.assertIsNone(shape_problem(BN, "A history of Dhaka by Dr. S. M. Ahmed. It covers 1840 to 1921."))

    def test_bangla_abbreviation_is_not_a_sentence_end(self):
        en = "A memoir. It is set in Dhaka."
        self.assertEqual(shape_problem("ডা. এ. এফ. সালাম এর স্মৃতিকথা।", en), "one sentence")
        self.assertIsNone(shape_problem("ডা. সালামের স্মৃতিকথা। এর পটভূমি ঢাকা।", en))

    def test_fragment(self):
        self.assertEqual(shape_problem(BN, "He taught in Amsterdam. is professor emeritus there."), "fragment")

    def test_library_romanization_and_script(self):
        self.assertEqual(shape_problem(BN, "A novel by Mihira Senagupta. Saṃgīti is its theme."), "library romanization")
        self.assertEqual(shape_problem(BN, "A poet. His books include ঝাউয়ের শব্দ."), "Bangla script in English")


if __name__ == "__main__":
    unittest.main()
