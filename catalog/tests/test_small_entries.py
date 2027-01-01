"""Small entries and library (ALA-LC) spellings (docs/catalog/people.md "Linking people", "Publishers",
"Merging works"): the publisher `small` rule, printers, organisation words, credits that are not
a person, people's small variants and converted ALA-LC names. Examples are from the 2026-12-11
measurement samples. In-memory fixtures, no database:

    .venv/Scripts/python -m unittest tests.test_small_entries
"""

import os
import sys
import unittest
from collections import Counter

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from boio_catalog import publishers as P  # noqa: E402
from boio_catalog.alalc import to_bangla  # noqa: E402
from boio_catalog.records import Cand, _fix_credits  # noqa: E402
from boio_catalog.text import credit_kind  # noqa: E402


class Printers(unittest.TestCase):
    def test_names(self):
        for n in ("Adarsha Printers", "Bryāka Prinṭārsa", "আদর্শ প্রিন্টার্স", "কালার ভিশন প্রিন্টিং", "Nīpaśrī Mudraṇī",
                  "Sigmā Prinṭing Pres", "College Gate Binding & Printing"):
            self.assertTrue(P.is_printer_name(n), n)
        for n in ("Hīrā Prinṭārsa eṇḍa Pābaliśārsa", "মুক্তিযুদ্ধ প্রিন্টিং এন্ড পাবলিকেশন", "Bāṃlādeśa Sarakārī Mudraṇālaẏa",
                  "Bangladesh Government Press", "ছাপাখানার ভূত", "দে বুক স্টোর", "Metropolitan Printing & Pub. House"):
            self.assertFalse(P.is_printer_name(n), n)

    def test_kind_and_self(self):
        self.assertEqual(P.kind_of("Adarsha Printers", "BD", 10, 0, 1.0, 0, 1, False)[0], "printer")
        self.assertFalse(P.looks_personal("Rahman Printers"))
        self.assertIn("printer", P.KINDS)


class OrganisationWords(unittest.TestCase):
    def test_not_personal(self):
        for n in ("Jātīẏa Śikshānīti Praṇaẏana Kamiṭi", "Bangladesh Nari Progati Sangha", "Ain o Salish Kendra",
                  "নারী প্রগতি সংঘ", "Bāṃlādeśa Betāra", "Bāṃlādeśa Sosiolaji Esosiẏeśana", "Udichi Shilpigoshthi Trust",
                  "Bangladesh Betar Radio", "গ্রাম উন্নয়ন সমিতি"):
            self.assertFalse(P.looks_personal(n), n)

    def test_names_stay_personal(self):
        for n in ("সংঘমিত্রা চক্রবর্তী", "Saṅghamitrā Caudhurī", "Humayun Ahmed"):
            self.assertTrue(P.looks_personal(n), n)


class CreditKind(unittest.TestCase):
    def test_junk(self):
        for n in ("T. I. M. E.", "M.H.", "A. A.", "P H", "বাংলা", "ঢাকা", "বই", "Not Applicable", "অনুবাদ", "BP"):
            self.assertEqual(credit_kind(n), "junk", n)

    def test_organisation(self):
        for n in ("Bangladesh Bureau of Statistics", "বাংলা একাডেমি", "Jātīẏa Śikshānīti Praṇaẏana Kamiṭi",
                  "Ain o Salish Kendra (ASK)", "Bāṃlādeśa Ḍāka Bibhāga", "Kr̥shi Mantraṇālaẏa",
                  "International Conference on Water and Flood Management (2007 Dhaka, Bangladesh)",
                  "Itihāsa Sammelana (12th 1979 Bogra, Bangladesh)", "Unnayan Onneshan (Organization : Bangladesh)",
                  "বাংলাদেশ শিশু একাডেমী", "গবেষণা বিভাগ"):
            self.assertEqual(credit_kind(n), "organisation", n)

    def test_people(self):
        for n in ("সুকুমার রায়", "সরকার", "মোহাম্মদ সরকার", "ABUL KALAM", "Mo Yan", "Yu Hua", "অপু", "ভাস",
                  "সংঘমিত্রা চক্রবর্তী", "Saṅghamitrā Caudhurī", "প্রকল্প ভট্টাচার্য", "মামুন রশীদ (ব্যাংকার)",
                  "Maya Banks", "Kendra Elliot", "Henry A. Boardman", "David L Trustman", "Islam, Md. Rafiqul (Of Dhaka University)"):
            self.assertIsNone(credit_kind(n), n)

    def test_fix_credits(self):
        c = Cand("ol_edition", "1", title="X", authors=["Jātīẏa Śikshānīti Praṇaẏana Kamiṭi"])   # sole author: stays
        _fix_credits(c, Counter())
        self.assertEqual(c.authors, ["Jātīẏa Śikshānīti Praṇaẏana Kamiṭi"])
        self.assertIsNone(c.publisher)   # a committee is no publishing house
        c = Cand("ol_edition", "2", title="X", authors=["Anisuzzaman", "Bāṃlādeśa Ḍāka Bibhāga"], editors=["বাংলা একাডেমি"])
        _fix_credits(c, Counter())
        self.assertEqual((c.authors, c.editors), (["Anisuzzaman"], []))
        c = Cand("rokomari", "3", title="X", authors=["T. I. M. E.", "সুকুমার রায়"], translators=["বই"])
        _fix_credits(c, Counter())
        self.assertEqual((c.authors, c.translators), (["সুকুমার রায়"], []))


class ConvertedTitles(unittest.TestCase):
    def test_samples(self):
        for rom, bn in (("Acenā mānusha.", "অচেনা মানুষ"), ("Haluda raṅera sūrya", "হলুদ রঙের সূর্য"),
                        ("Smr̥tira paṭa.", "স্মৃতির পট"), ("Bodhodaẏa.", "বোধোদয়")):
            self.assertEqual(to_bangla(rom), bn)


if __name__ == "__main__":
    unittest.main()
