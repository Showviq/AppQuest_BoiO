import unittest
from collections import Counter

from boio_catalog.titles import shown, sounds_like, spelt

WORDS = set("the of and a in to treasure island game thrones is last part dopamine detox mother alchemist little prince".split())


def book(title, lang, rom=None, **k):
    return {"title": title, "lang": lang, "rom": rom, "orig": None, "label": None, "said": None, "second": None, "eds": Counter(), "own": Counter(), "alias": [], **k}


class Shown(unittest.TestCase):
    def test_a_bangla_book_keeps_its_bangla_title_and_its_spelling(self):
        b = book("আমার বন্ধু রাশেদ", "bn", "Rashed, my friend.", alias=["Amar Bondhu Rashed"])
        self.assertEqual(shown(b, WORDS)[:2], ("আমার বন্ধু রাশেদ", "Amar Bondhu Rashed"))
        self.assertEqual(shown({**b, "alias": []}, WORDS)[3], "translation")

    def test_an_english_book_shows_its_english_title(self):
        self.assertEqual(shown(book("ট্রেজার আইল্যান্ড", "en", "Treasure Island", orig="Treasure Island"), WORDS)[:2], ("Treasure Island", "ট্রেজার আইল্যান্ড"))

    def test_another_language_shows_the_english_translation(self):
        self.assertEqual(shown(book("দ্য আলকেমিস্ট", "pt", orig="O Alquimista", label="The Alchemist"), WORDS)[0], "The Alchemist")
        self.assertEqual(shown(book("মা", "ru", label="Mat'", eds=Counter({"Mother": 2})), WORDS)[0], "Mother")

    def test_arabic_urdu_persian_and_unknown_books_stay(self):
        for lang in ("ar", "ur", "fa", "sa", None):
            self.assertEqual(shown(book("মা", lang, "Mother", label="Mother"), WORDS)[0], "মা")

    def test_a_word_for_word_title_is_not_taken(self):
        self.assertEqual(shown(book("এ গেম অব থ্রোনস -শেষ খণ্ড", "en", "The Game Of Thrones Is The Last Part"), WORDS)[2], "no english title")
        self.assertEqual(shown(book("ডোপামিন ডিটক্স", "en", "Dopamine Detox"), WORDS)[0], "Dopamine Detox")

    def test_a_volume_does_not_become_the_whole_book(self):
        self.assertEqual(shown(book("ট্রেজার আইল্যান্ড ২", "en", label="Treasure Island"), WORDS)[0], "ট্রেজার আইল্যান্ড ২")

    def test_a_title_page_of_1719_is_not_a_usual_title(self):
        self.assertEqual(shown(book("মা", "en", orig="The Life of " + "a mother and " * 9), WORDS)[0], "মা")

    def test_spelling_and_translation(self):
        self.assertTrue(spelt("ইন দ্য কোয়েস্ট অব বাংলা টাইপোগ্রাফি", "In the Quest of Bangla Typography"))
        self.assertFalse(spelt("হলদে পাখির পালক", "the yellow bird"))
        self.assertTrue(sounds_like("পথের পাঁচালী", "Pather Panchali"))


if __name__ == "__main__":
    unittest.main()
