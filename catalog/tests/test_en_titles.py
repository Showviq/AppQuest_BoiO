import unittest

from boio_catalog.en_titles import norm, verdict

LEX = {"pather", "panchali", "golpo", "samagra", "shesher", "kobita"}
W = {"latin": ["pother pachali", "PATHER PANCHALI"]}


def ans(en, conf="high", kind="translit"):
    return {"en": en, "conf": conf, "kind": kind}


class Norm(unittest.TestCase):
    def test_case_apostrophes_punctuation(self):
        self.assertEqual(norm("Gulliver's Travels"), "gullivers travels")
        self.assertEqual(norm("GULLIVER’S  travels"), "gullivers travels")
        self.assertEqual(norm("Golpo Samagra - 2"), "golpo samagra 2")


class Verdict(unittest.TestCase):
    def test_one_reading_matching_a_source_title(self):
        self.assertEqual(verdict(ans("Pather Panchali", "medium"), None, W, LEX)[1], "matches a source title")

    def test_one_reading_alone_is_unsure(self):
        self.assertEqual(verdict(ans("Shesher Kobita"), None, {"latin": []}, LEX)[0], "unsure")

    def test_two_readings_agree(self):
        v = verdict(ans("Chander Pahar", "medium"), ans("chander pahar"), {"latin": []}, LEX)
        self.assertEqual(v[1], "two readings agree")

    def test_two_medium_readings_need_common_words(self):
        w = {"latin": []}
        self.assertEqual(verdict(ans("Shesher Kobita", "medium"), ans("Shesher Kobita", "medium"), w, LEX)[0], "accept")
        self.assertEqual(verdict(ans("Chander Pahar", "medium"), ans("Chander Pahar", "medium"), w, LEX)[0], "unsure")

    def test_guess_diacritics_skip_rejected_or_unsure(self):
        self.assertEqual(verdict(ans("Pather Panchali", "low"), None, W, LEX)[0], "unsure")
        self.assertEqual(verdict(ans("Pathera pām̐cālī"), None, W, LEX)[0], "reject")
        self.assertEqual(verdict(ans("", kind="skip"), None, W, LEX)[0], "reject")


if __name__ == "__main__":
    unittest.main()
