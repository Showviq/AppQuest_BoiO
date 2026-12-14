import unittest

from boio_catalog.bn_names import spelling_key, verdict
from boio_catalog import en_names

LEX = {"মোঃ", "রহমান", "হাবিবুর", "দাশ", "পরিতোষ", "ড"}


def ans(bn, conf="high", kind="bn_name"):
    return {"bn": bn, "conf": conf, "kind": kind}


class SpellingKey(unittest.TestCase):
    def test_case_dots_spacing(self):
        self.assertEqual(spelling_key("Md. Habibur  Rahman"), spelling_key("md habibur rahman"))
        self.assertEqual(spelling_key("Rahman, Md Habibur"), "rahman md habibur")
        self.assertNotEqual(spelling_key("Md Habibur Rahman"), spelling_key("Md Habibur Rahaman"))


class Verdict(unittest.TestCase):
    P = {"wd_bn": None}

    def test_wikidata_name_needs_no_writer(self):
        self.assertEqual(verdict(None, None, {"wd_bn": "এনিড ব্লাইটন"}, LEX)[0], "accept")

    def test_writer_disagreeing_with_wikidata_is_unsure(self):
        v = verdict(ans("সতীশচন্দ্র বিদ্যাভূষণ"), None, {"wd_bn": "সতীশচন্দ্র আচার্য"}, LEX)
        self.assertEqual(v[0], "unsure")

    def test_joiners_do_not_count_as_disagreement(self):
        v = verdict(ans("মিল্টন ফ্রিডম্যান"), None, {"wd_bn": "মিল্টন ফ্রিড‌ম্যান"}, LEX)
        self.assertEqual(v[0], "accept")

    def test_sure_writer_common_words(self):
        self.assertEqual(verdict(ans("মোঃ হাবিবুর রহমান"), None, self.P, LEX)[1], "common name words")

    def test_sure_writer_rare_word_is_unsure(self):
        self.assertEqual(verdict(ans("মোঃ হাবিবুর রাহমান"), None, self.P, LEX)[0], "unsure")

    def test_medium_alone_is_unsure(self):
        self.assertEqual(verdict(ans("ড. পরিতোষ দাশ", "medium"), None, self.P, LEX)[0], "unsure")

    def test_two_medium_readings_and_common_words(self):
        v = verdict(ans("ড. পরিতোষ দাশ", "medium"), ans("ড. পরিতোষ দাশ", "medium"), self.P, LEX)
        self.assertEqual(v[1], "two readings and common words")

    def test_two_readings_differ_is_unsure(self):
        v = verdict(ans("ড. পরিতোষ দাশ", "medium"), ans("ড. পরিতোষ দাস", "high"), self.P, LEX)
        self.assertEqual(v[0], "unsure")

    def test_second_sure_reading_agrees_with_rare_word(self):
        v = verdict(ans("আর. এল. স্টাইন", "medium"), ans("আর. এল. স্টাইন", "high"), self.P, LEX)
        self.assertEqual(v[1], "two readings agree")

    def test_low_first_reading_never_accepted(self):
        v = verdict(ans("ড. পরিতোষ দাশ", "low"), ans("ড. পরিতোষ দাশ", "high"), self.P, LEX)
        self.assertEqual(v[0], "unsure")

    def test_latin_letters_or_non_person_rejected(self):
        self.assertEqual(verdict(ans("Md রহমান"), None, self.P, LEX)[0], "reject")
        self.assertEqual(verdict(ans("", kind="organisation"), None, self.P, LEX)[0], "reject")


class EnglishVerdict(unittest.TestCase):
    LEX = {"md", "habibur", "rahman", "chowdhury"}
    P = {"wd_en": None}

    def a(self, en, conf="high"):
        return {"en": en, "conf": conf, "kind": "bn_name"}

    def test_wikidata_english_name(self):
        self.assertEqual(en_names.verdict(None, None, {"wd_en": "Humayun Ahmed"}, self.LEX)[0], "accept")

    def test_one_reading_is_never_enough(self):
        v = en_names.verdict(self.a("M. A. Habibur Rahman"), None, self.P, self.LEX)
        self.assertEqual(v[0], "unsure")

    def test_two_readings_initials_free(self):
        v = en_names.verdict(self.a("M. A. Habibur Rahman", "medium"), self.a("M A Habibur Rahman", "medium"),
                             self.P, self.LEX)
        self.assertEqual(v[1], "two readings and common words")

    def test_case_and_dots_ignored_between_readings(self):
        v = en_names.verdict(self.a("Md. Rahman", "medium"), self.a("md rahman", "medium"), self.P, self.LEX)
        self.assertEqual(v[0], "accept")

    def test_diacritics_or_bangla_rejected(self):
        self.assertEqual(en_names.verdict(self.a("Āhamada"), None, self.P, self.LEX)[0], "reject")
        self.assertEqual(en_names.verdict(self.a("রহমান"), None, self.P, self.LEX)[0], "reject")

    def test_rare_word_alone_unsure(self):
        self.assertEqual(en_names.verdict(self.a("Habibur Rahaman"), None, self.P, self.LEX)[0], "unsure")


if __name__ == "__main__":
    unittest.main()
