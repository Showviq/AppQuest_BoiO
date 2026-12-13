import unittest

from boio_catalog.alalc import to_bangla, to_bangla_name
from boio_catalog.small_people import kind_of_name, middle_missing
from boio_catalog.small_pub import not_publisher


class ToBangla(unittest.TestCase):
    def test_names_and_titles(self):
        cases = {
            "Tārāśaṅkara Bandyopādhyāẏa": "তারাশঙ্কর বন্দ্যোপাধ্যায়",
            "Bāṃlādeśera itihāsa": "বাংলাদেশের ইতিহাস",
            "Haṭhāt̲ tomāra janya": "হঠাৎ তোমার জন্য",
            "Cām̐pāinabābagañje muktiyuddha": "চাঁপাইনবাবগঞ্জে মুক্তিযুদ্ধ",
            "Mr̥tyugandhī bikele": "মৃত্যুগন্ধী বিকেলে",
            "Saiẏada Śāmasula Hakera kābyanāṭya": "সৈয়দ শামসুল হকের কাব্যনাট্য",
            "Dvādaśa nabhelā": "দ্বাদশ নভেলা",
            "Jñāna Cakrabartī": "জ্ঞান চক্রবর্তী",
            "Bhaṭṭācārya": "ভট্টাচার্য",
            "Śaratcandra": "শরৎচন্দ্র",            # a plain t before a consonant is ৎ
            "Biśvajit̲a Rāẏa": "বিশ্বজিৎ রায়",
            "Caṭṭopādhyāya": "চট্টোপাধ্যায়",       # older records: final -āya = য়
            "Sātai Mārcera bikela": "সাতই মার্চের বিকেল",
            "Raphikaullāha Khāna": "রফিকউল্লাহ খান",
            "saṃyoga": "সংযোগ",
            "Pān̐caṭi premera kāhinī": "পাঁচটি প্রেমের কাহিনী",
            "Āmāra rājanītira 60 bachara": "আমার রাজনীতির ৬০ বছর",
        }
        for rom, bn in cases.items():
            self.assertEqual(to_bangla(rom), bn, rom)

    def test_not_alalc(self):
        for s in ("Haka", "Bangladesher 64 Zillar", "Selected poems of Jībanānanda", "Ami keno jel khaṭachi?",
                  "Ājahārauddīna Khān", "", None):
            self.assertIsNone(to_bangla(s), s)

    def test_names(self):
        self.assertEqual(to_bangla_name("Rāẏa, Sukumāra"), "সুকুমার রায়")
        self.assertEqual(to_bangla_name("Rāẏa, Jagadānanda 1869-1933.*"), "জগদানন্দ রায়")


class Display(unittest.TestCase):
    def test_lexicon_and_displayable(self):
        from boio_catalog.alalc import displayable, title_lexicon
        titles = ["নদীর গল্প", "নদীর তীরে", "নদীর বাঁকে", "ষাটের দশক", "ষাটের কবিতা", "ষাটের গান",
                  "দশকের কথা", "দশকের গল্প", "দশকের হিসাব", "নাদীর একবার"]
        lex = title_lexicon(titles)
        assert "নদীর" in lex and "ষাটের" in lex
        assert "নাদীর" not in lex                     # in one title only: a typo is not a word
        assert displayable(to_bangla("Nadīra"), lex)
        assert not displayable(to_bangla("Nādīra"), lex)          # the cataloguer's slip stays romanized
        assert not displayable(to_bangla("Shātera daśakera"), lex)  # ষাতের: not a word
        assert not displayable(None, lex) and not displayable("Kabita", lex)


class SmallEntries(unittest.TestCase):
    def test_not_publisher(self):
        self.assertEqual(not_publisher("Adarsha Printers"), "printer")
        self.assertEqual(not_publisher("Bryāka Prinṭārsa"), "printer")
        self.assertIsNone(not_publisher("Hīrā Prinṭārsa eṇḍa Pābaliśārsa"))   # prints and publishes
        self.assertIsNone(not_publisher("Kumudranjan Ray"))
        self.assertIsNone(not_publisher("দে বুক স্টোর"))
        self.assertEqual(not_publisher("2011."), "number")
        self.assertEqual(not_publisher("Kalakata"), "place")

    def test_people(self):
        self.assertEqual(kind_of_name("Not Applicable"), "junk")
        self.assertEqual(kind_of_name("Bangladesh Bureau of Statistics"), "not_person")
        self.assertIsNone(kind_of_name("সুকুমার রায়"))
        self.assertTrue(middle_missing("Abul Ahsan Chowdhury", "Abul Chowdhury"))
        self.assertFalse(middle_missing("Abul Ahsan", "Abul Kalam"))


if __name__ == "__main__":
    unittest.main()
