import unittest

from boio_catalog.ref import award_quote, check_extract_claim, exact_year, lead_life, quote_in_text, seed_year, status_of, year_in_quote

TEXT = ("রবীন্দ্রনাথ ঠাকুর (৭ মে ১৮৬১ – ৭ আগস্ট ১৯৪১; ২৫ বৈশাখ ১২৬৮ বঙ্গাব্দ – ২২ শ্রাবণ ১৩৪৮ বঙ্গাব্দ) ছিলেন "
        "অগ্রণী বাঙালি কবি। তিনি ভানুসিংহ ঠাকুর ছদ্মনামে লিখতেন। তাঁর গীতাঞ্জলি কাব্যগ্রন্থ বিখ্যাত।")


class QuoteChecks(unittest.TestCase):
    def test_quote_must_be_in_text(self):
        self.assertTrue(quote_in_text("৭ মে ১৮৬১", TEXT))
        self.assertTrue(quote_in_text("৭  মে\n১৮৬১", TEXT))          # spacing ignored
        self.assertFalse(quote_in_text("৮ মে ১৮৬১", TEXT))
        self.assertFalse(quote_in_text("১৮", TEXT))                  # too short to be a quote

    def test_year_gregorian_not_bengali_calendar(self):
        self.assertTrue(year_in_quote(1861, "৭ মে ১৮৬১"))
        self.assertTrue(year_in_quote(1861, "7 May 1861"))
        self.assertFalse(year_in_quote(1268, "২৫ বৈশাখ ১২৬৮ বঙ্গাব্দ"))
        self.assertFalse(year_in_quote(1368, "১৩৬৮ সনে"))
        self.assertFalse(year_in_quote(1861, "১৮৬১০"))              # part of a longer number

    def test_extract_claims(self):
        ok = {"prop": "born_year", "value": 1861, "quote": "৭ মে ১৮৬১"}
        self.assertIsNone(check_extract_claim(ok, TEXT))
        self.assertEqual(check_extract_claim({**ok, "value": 1268, "quote": "২৫ বৈশাখ ১২৬৮ বঙ্গাব্দ"}, TEXT),
                         "year not in quote")
        self.assertEqual(check_extract_claim({**ok, "value": 1862}, TEXT), "year not in quote")
        self.assertEqual(check_extract_claim({**ok, "value": "1861"}, TEXT), "implausible year")
        self.assertEqual(check_extract_claim({**ok, "prop": "spouse"}, TEXT), "prop")
        pen = {"prop": "pen_name", "value": "ভানুসিংহ ঠাকুর", "quote": "তিনি ভানুসিংহ ঠাকুর ছদ্মনামে লিখতেন"}
        self.assertIsNone(check_extract_claim(pen, TEXT))
        self.assertEqual(check_extract_claim({**pen, "value": "ভানু"}, TEXT), None)   # a substring of the quote
        self.assertEqual(check_extract_claim({**pen, "value": "কবিগুরু"}, TEXT), "value not in quote")
        self.assertEqual(check_extract_claim({**pen, "quote": "তিনি ভানুসিংহ নামে লিখতেন"}, TEXT), "quote not in text")


class LifeDates(unittest.TestCase):
    def test_seed_year(self):
        self.assertTrue(seed_year("born_year", 1861))
        for y in (1900, 2000, 427, 0, None):          # century precision, BCE without its sign, missing
            self.assertFalse(seed_year("born_year", y), y)

    def test_exact_year(self):
        for s, y in (("1930", 1930), ("8 May 1970", 1970), ("November 21, 1902", 1902), ("1867-01-19", 1867), ("1st June 1996", 1996)):
            self.assertEqual(exact_year(s), y, s)
        for s in ("1409?", "1948 or 1949", "ca. 1253", "15th cent.", "approximately 1900", "fl. 976", "", None, "19301"):
            self.assertIsNone(exact_year(s), s)

    def test_lead(self):
        self.assertEqual(lead_life("Dilara Hashem (née Khanom, 25 August 1935 – 19 March 2022) was a writer.")[:2], (1935, 2022))
        self.assertEqual(lead_life("Sayaka Murata (村田沙耶香 Murata Sayaka; born August 14, 1979) is a writer.")[:2], (1979, None))
        self.assertIsNone(lead_life("Anwarul Haque (c. 1956 – 13 July 2017) was a justice."))
        self.assertIsNone(lead_life("Afzal Hossain (Bengali: আফজাল হোসেন) is a politician. He won (1973)."))
        self.assertIsNone(lead_life("The Company (1657 – 1858) was a firm."))     # too long for a life
        self.assertIsNone(lead_life("X (born 1950 or 1951) is a poet."))


class Status(unittest.TestCase):
    def test_status(self):
        self.assertEqual(status_of(True, 2, 2, 2), "disputed")
        self.assertEqual(status_of(False, 2, 1, 1), "single")       # set-valued: another value is no dispute
        self.assertEqual(status_of(True, 1, 2, 1), "corroborated")
        self.assertEqual(status_of(True, 1, 2, 2), "confirmed")


class AwardQuote(unittest.TestCase):
    def test_line_linking_the_winner(self):
        wt = "|-\n| 1961 || [[Ahsan Habib (poet)|Ahsan Habib]] || Poetry\n| 1962 || [[Ahsan Habib (writer)]]"
        self.assertEqual(award_quote(wt, "Ahsan Habib (poet)"), "| 1961 || [[Ahsan Habib (poet)|Ahsan Habib]] || Poetry")
        self.assertIsNone(award_quote(wt, "Ahsan Habib"))           # a prefix of another title is not a link to it


if __name__ == "__main__":
    unittest.main()


class TitleKeyAndCreditNameTest(unittest.TestCase):
    def test_title_key_folds_forms_not_scripts(self):
        from boio_catalog.ref import title_key
        decomposed = "কায়সার"          # য + nukta
        self.assertEqual(title_key(decomposed), title_key("কায়সার"))
        self.assertEqual(title_key("পথের পাঁচালী (উপন্যাস)"), title_key("পথের পাঁচালী"))
        self.assertEqual(title_key("Animal Farm"), title_key("animal  farm!"))
        self.assertNotEqual(title_key("Animal Farm"), title_key("অ্যানিমেল ফার্ম"))
        self.assertNotEqual(title_key("রাশা"), title_key("রাশি"))        # vowel signs are letters here
        self.assertEqual(title_key("নানা-রঙের দিন।"), title_key("নানা রঙের দিন"))

    def test_credit_name_prop(self):
        from boio_catalog.ref import credit_name_prop
        self.assertEqual(credit_name_prop("হুমায়ূন আহমেদ"), "name_bn")
        self.assertEqual(credit_name_prop("Humayun Ahmed"), "name_en")
        self.assertEqual(credit_name_prop("O'Brien-Smith"), "name_en")
        self.assertIsNone(credit_name_prop("হুমায়ূন Ahmed"))
        self.assertIsNone(credit_name_prop("Bureau 2021"))
        self.assertIsNone(credit_name_prop("Hāsanāta Ābadula"))   # diacritic romanization: not a spelling anyone uses
        self.assertIsNone(credit_name_prop(""))
