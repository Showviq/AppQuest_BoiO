"""Title matching across spellings and scripts, adaptations, translated originals, and the name
checks behind person links. Plain asserts:

    .venv/Scripts/python tests/test_titles.py      (or: python -m unittest discover -s tests)

The SQL title_key cases run only when the catalog database is reachable.
"""
from __future__ import annotations

import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from boio_catalog.build import _original  # noqa: E402
from boio_catalog.text import (adaptation, name_keys, names_compatible, number_words,  # noqa: E402
                               digits_lost, self_subtitle_main, strip_title_tags, title_phon_keys, title_words)

# Same title in two spellings/scripts: phonetic keys must share one.
SAME_TITLE = [
    ("দ্য আলকেমিস্ট", "The Alchemist"),
    ("দি আলকেমিস্ট", "The Alchemist"),
    ("দি ওল্ড ম্যান অ্যান্ড দ্য সি", "The Old Man and the Sea"),
    ("ক্রাইম অ্যান্ড পানিশমেন্ট", "Crime and Punishment"),
    ("হ্যারি পটার অ্যান্ড দ্য ফিলোসফার্স স্টোন", "Harry Potter and the Philosopher's Stone"),
    ("দ্য হাউন্ড অব দ্য বাস্কারভিলস", "The Hound of the Baskervilles"),
    ("পথের পাঁচালী", "Pather Panchali"),
    ("Pother Panchali", "Pather Panchali"),
    ("Nirbācita galpa", "নির্বাচিত গল্প"),                      # library romanization: c = চ
    ("The Alchemist (About 65 Million Copies Sold)", "দ্য আলকেমিস্ট (অনুবাদ)"),
]
DIFFERENT_TITLE = [
    ("লা মিজারেবল", "Les Misérables"),           # not a transliteration: missed on purpose
    ("Harry Potter and the Chamber of Secrets", "Harry Potter and the Philosopher's Stone"),
    ("শার্লক হোমস ১", "শার্লক হোমস ২"),          # volume numbers are kept
    ("Natural Products Vol. I", "Natural Products Vol. II"),  # roman numerals too
]

# Same person in two scripts (incl. foreign authors: English c/ch = k)
SAME_PERSON = [
    ("Michael Madhusudan Dutt", "মাইকেল মধুসূদন দত্ত"),
    ("Agatha Christie", "আগাথা ক্রিস্টি"),
    ("Charles Dickens", "চার্লস ডিকেন্স"),
    ("Victor Hugo", "ভিক্টর হুগো"),
    ("Fyodor Dostoevsky", "ফিওদর দস্তয়েভস্কি"),
    ("Arthur Conan Doyle", "আর্থার কোনান ডয়েল"),
]


class TitleTest(unittest.TestCase):
    def test_phonetic_same(self):
        for a, b in SAME_TITLE:
            ka, kb = title_phon_keys(a), title_phon_keys(b)
            assert set(ka) & set(kb), (a, ka, b, kb)

    def test_phonetic_different(self):
        for a, b in DIFFERENT_TITLE:
            assert not set(title_phon_keys(a)) & set(title_phon_keys(b)), (a, b)

    def test_volume_numbers(self):
        assert not set(title_phon_keys("স্বরবিতান ২২")) & set(title_phon_keys("স্বরবিতান ২"))
        assert digits_lost("কিরীটী অমনিবাস ৪", "Kiriti Omnibus")
        assert not digits_lost("কিরীটী অমনিবাস ৪", "Kiriti Omnibus 4") and not digits_lost("কিরীটী", "Kiriti")

    def test_phonetic_short(self):
        assert title_phon_keys("Mother") == [] and title_phon_keys("নাইট") == []  # too short to trust
        assert title_phon_keys(None) == []

    def test_title_words(self):
        # English titles on one phonetic key are told apart by spelling (build: ambiguity check)
        assert title_words("The Hound of Baskervilles") == title_words("Hound of the Baskervilles (Bengali Edition)")
        assert title_words("Readings in Microeconomics") != title_words("Readings in Macroeconomics")
        assert strip_title_tags("The Alchemist (About 65 Million Copies Sold)") == "The Alchemist"

    def test_adaptation(self):
        assert adaptation("দি আলকেমিস্ট (গ্রাফিক নভেল)") == ("graphic_novel", "দি আলকেমিস্ট")
        assert adaptation("The Alchemist: A Graphic Novel") == ("graphic_novel", "The Alchemist")
        assert adaptation("Abridged Classics : Little Women") == ("abridged", "Little Women")
        assert adaptation("শেষের কবিতা (নাট্যরূপ)") == ("dramatization", "শেষের কবিতা")
        assert adaptation("The Adventures of Huckleberry Finn (Abridged) (Abridged Classics)") == \
            ("abridged", "The Adventures of Huckleberry Finn")
        assert adaptation("দ্য আলকেমিস্ট") is None
        assert adaptation("Popular Delusions: All Volumes, Complete and Unabridged") is None
        assert adaptation("মুক্তিযুদ্ধের কমিক সিরিজ-৫ : বীরযোদ্ধা ইমান আলী") is None  # series name, not a marker
        assert adaptation("শার্লক হোমস সমগ্র (১ম খণ্ড)") is None

    def test_names(self):
        for a, b in SAME_PERSON:
            assert set(name_keys(a)) & set(name_keys(b)), (a, name_keys(a), b, name_keys(b))
        assert names_compatible("Rabindranath", "Rabindranath Tagore")      # part of the name
        assert names_compatible("Humayun Ahmed", "হুমায়ূন আহমেদ")
        assert not names_compatible("Michael Madhusudan Dutt", "মাসুম খান")  # the wrong ISBN link
        assert not names_compatible("Ali", "আলী")                           # too short to vouch
        assert names_compatible("Āuẏāla Caudhurī", "আউয়াল চৌধুরী")          # library romanization
        assert names_compatible("Shashi Tharoor", "শশী থারুর")              # short key, every word
        assert names_compatible("Buddhadeba Guha", "বুদ্ধদেব গুহ")           # library: silent final a
        assert names_compatible("Dwijendranath Banerjee", "দ্বিজেন্দ্রনাথ ব্যানার্জী")
        assert names_compatible("Anoyara Haka Saiyada", "আনোয়ারা সৈয়দ হক")  # word order
        assert not names_compatible("Farhad Hossain Masum", "পাওলো কোয়েলহো")  # translator ≠ author

    def test_names_compatible_loose(self):
        # curation run 12: approved single-ISBN person links that the vetting held back
        for a, b in [("Imam ibn Rajob Hambali rh.", "ইমাম ইবনে রজব আল-হাম্বলী (রাহিমাহুল্লাহ)"),
                     ("KESHAB GIPSY", "কেশব জিপসী"), ("G. M. Quader", "Ghulam Muhammed Quader"),
                     ("Anarjo Shanto", "অনার্য শান্ত"), ("Ashalaa Sen", "আশালতা সেন"),
                     ("Shaikh Harun Azhari Rah", "শায়খ মুহাম্মদ হারুন আজহারি"), ("Noor Ankhi", "নূর আঁখি")]:
            assert names_compatible(a, b, loose=True), (a, b)
        # ... and the rejected ones stay apart
        for a, b in [("Mawlana Imran", "সাইয়্যেদ সুলাইমান নদভি (রহ.)"), ("Rokon Raiyan", "ড. নরম্যান ভিনসেন্ট পিল"),
                     ("Mufti muhammad jamal uddin", "হাফেজ মুফতি সাইফুল ইসলাম"), ("Kamrul Ahsan", "ওশো"),
                     ("Enamul Haque Palash", "নাজিম হিকমত"), ("Michael Madhusudan Dutt", "মাসুম খান"),
                     ("Rahim Shah", "হান্স ক্রিশ্চিয়ান অ্যান্ডারসন")]:
            assert not names_compatible(a, b, loose=True), (a, b)
        assert not names_compatible("KESHAB GIPSY", "কেশব জিপসী")      # g = j only when loose
        assert not names_compatible("G. M. Kader", "Golam Mostofa Rahman")  # surname must match


def meta(title, lang, authors=("A",), translators=()):
    # ed_meta layout used by build._original: 7 title, 11 author pids, 13 lang, 14 translators
    m = [None] * 16
    m[7], m[11], m[13], m[14] = title, list(authors), lang, tuple(translators)
    return m


class OriginalTest(unittest.TestCase):
    def test_translated(self):
        metas = [meta("দ্য আলকেমিস্ট", "bn", translators=("T1",)), meta("দি আলকেমিস্ট", "bn", translators=("T2",)),
                 meta("The Alchemist", "en"), meta("The Alchemist", "en")]
        assert _original(metas, "দ্য আলকেমিস্ট", set()) == ("The Alchemist", "en")

    def test_bangla_original(self):
        metas = [meta("পথের পাঁচালী", "bn"), meta("পথের পাঁচালী", "bn"),
                 meta("Pather Panchali: Song of the Road", "en", translators=("Clark",))]
        assert _original(metas, "পথের পাঁচালী", set()) == ("পথের পাঁচালী", "bn")

    def test_unknown(self):
        # only a Bangla translation in the catalog: the original language is not known
        assert _original([meta("হ্যারি পটার", "bn", translators=("T",))], "হ্যারি পটার", set()) == (None, None)
        # a translated author's Bangla book without a translator credit is not called a Bangla original
        assert _original([meta("হ্যারি পটার", "bn")], "হ্যারি পটার", {"A"}) == (None, None)
        # a category saying it was translated into Bangla outranks "all editions Bangla, no translator"
        m = meta("রুবাইয়াৎ-ই-ওমর খৈয়াম", "bn")
        m[6] = ["Translated Poem"]
        assert _original([m], "রুবাইয়াৎ-ই-ওমর খৈয়াম", set()) == (None, None)
        # …but a category about translations out of Bangla does not
        m[6] = ["Translations into Arabic", "Translations from Bengali"]
        assert _original([m], "ঘরে বাইরে", set()) == ("ঘরে বাইরে", "bn")

    def test_translated_into_bangla(self):
        from boio_catalog.build import translated_into_bangla as t
        assert t("Translated Novel") and t("Translations into Bengali") and t("Mystery: Translated & English")
        assert not t("Translations into Arabic") and not t("Translations from Bengali") and not t("Translators")
        assert not t("Translate & Tafseer") and not t("Poem- Bangla")


class SelfSubtitleTest(unittest.TestCase):
    # "MAIN : SUB" where SUB only repeats MAIN → MAIN (build joins it to MAIN's work, same author)
    SAME = [
        ("1984 : Nineteen Eighty Four", "1984"), ("1984 Nineteen Eighty Four - (Text)", "1984"),
        ("Nineteen Eighty-Four (Dystopian Novel)", "1984"), ("Nineteen Eighty-Four", "1984"),
        ("এক পুলিশের ডায়েরি - পেপারব্যাক", "এক পুলিশের ডায়েরি"), ("দেয়াল : Deyal", "দেয়াল"),
        ("ময়ূরাক্ষী - Mayurakshi", "ময়ূরাক্ষী"),
    ]
    # real subtitles, series, volumes, collections, adaptations, short numbers: never
    NOT = ["1984 and Animal Farm", "Diary of a Wimpy Kid: Old School", "মাসুদ রানা : কালো কুয়াশা",
           "Goosebumps : 08 Girl Who Cried Monster", "ভাষা আন্দোলন : ইতিহাস ও তাৎপর্য", "Seven",
           "Eleven Minutes", "A Thousand Splendid Suns", "দ্য গ্র্যান্ড ডিজাইন : মহান রূপরেখা",
           "The Alchemist (Graphic Novel)", "তিরমিযী শরীফ - ৬ষ্ঠ খণ্ড", "Songs of Ourselves: Volume 2",
           "ত্রিত্ববাদ - Trinity", "1984 Deluxe Hardbound Edition"]

    def test_same(self):
        for t, m in self.SAME:
            assert self_subtitle_main(t) == m, (t, self_subtitle_main(t))

    def test_not(self):
        for t in self.NOT:
            assert self_subtitle_main(t) is None, (t, self_subtitle_main(t))

    def test_number_words(self):
        assert "nineteeneightyfour" in number_words(1984)
        assert "onethousandninehundredandeightyfour" in number_words(1984)
        assert number_words(7) == {"seven"} and "twothousandtwelve" in number_words(2012)


class SqlTitleKeyTest(unittest.TestCase):
    SAME = [
        ("দ্য আলকেমিস্ট", "দি আলকেমিস্ট"), ("দ্য আলকেমিস্ট", "আলকেমিস্ট"), ("The Alchemist", "alchemist"),
        ("দা ভিঞ্চি কোড", "দ্য দা ভিঞ্চি কোড"),
        ("দি ওল্ড ম্যান অ্যান্ড দ্য সি", "দ্যা ওল্ড ম্যান এন্ড দি সি"),
        ("দ্য পাওয়ার অব ইওর সাবকনশাস মাইন্ড", "দ্য পাওয়ার অফ ইওর সাবকনশাস মাইন্ড"),
        ("গল্পগুচ্ছ (অখণ্ড) (সাদা)", "গল্পগুচ্ছ"), ("দেবদাস (সম্পূর্ণ)", "দেবদাস"),
        ("X (নতুন সংস্করণ)", "X"), ("বই - ২য় সংস্করণ", "বই"), ("Signals - 2nd Edition", "Signals"),
        ("Marketing (Asian Edition)", "Marketing"),
        ("সমগ্র প্রথম খন্ড", "সমগ্র ১ম খণ্ড"),
        ("সঙ্গীত", "সংগীত"), ("রঙ", "রং"), ("ভবিষ্যৎ", "ভবিষ্যত্‌"), ("দুঃখ", "দুখ"),
        ("আরণ্যক", "আরন্যক"), ("স্লোগান", "শ্লোগান"), ("পথের পাঁচালী", "পথেরপাচালি"),
        ("তিন গোয়েন্দা ভলিয়ম ১৫১", "তিন গোয়েন্দা ভলিউম ১৫১"),
        ("তিন গোয়েন্দা ভলিউম ২/১", "তিন গোয়েন্দা ভলিয়ম - ২ / ১"), ("Tin Goyenda Volume 2/1", "tin goyenda volume ২/১"),
    ]
    SAME_FORMAT = [   # paper / size / edition words are no part of the title (2026-12-10)
        ("আর রাহীকুল মাখতূম - অফসেট", "আর রাহীকুল মাখতুম"), ("আর-রাহীকুল মাখতুম (ডিমাই)", "আর রাহীকুল মাখতুম"),
        ("আর-রাহিকুল মাখতুম - প্রিমিয়াম", "আর রাহীকুল মাখতুম"), ("মিশন ইসলাম (দাওয়াহ সংস্করণ)", "মিশন ইসলাম"),
        ("মুসলিম দর্শন ও সংস্কৃতি ( সাদা)", "মুসলিম দর্শন ও সংস্কৃতি(নিউজ)"), ("খাবনামা/সাদা", "খাবনামা"),
        ("মোকছুদুল মুমিনীন (১ম-৩য় খণ্ড) সাদা", "মোকছুদুল মুমিনীন (১ম-৩য় খণ্ড)"),
        ("Chokher Bali ( Bengali Edition )", "Chokher Bali"),
    ]
    DIFFERENT = [
        ("কলঙ্কের রং সাদা", "কলঙ্কের রং"), ("ব্রেকিং নিউজ", "ব্রেকিং"),   # a bare word is part of the title
        ("শার্লক হোমস সমগ্র ১ম খণ্ড", "শার্লক হোমস সমগ্র ২য় খণ্ড"),
        ("দি আলকেমিস্ট (গ্রাফিক নভেল)", "দি আলকেমিস্ট"),
        ("বই (কিশোর সংস্করণ)", "বই"), ("Book (Abridged Edition)", "Book"),
    ]

    def test_sql(self):
        try:
            from boio_catalog.db import connect
            conn = connect()
        except Exception:
            print("  (database not reachable: SQL title_key cases skipped)")
            return
        k = lambda t: conn.execute("SELECT catalog.title_key(%s)", (t,)).fetchone()[0]  # noqa: E731
        for a, b in self.SAME + self.SAME_FORMAT:
            assert k(a) == k(b), (a, k(a), b, k(b))
        # half volumes: 2/1 is not 21 (five Tin Goyenda volumes were once fused this way)
        for a, b in (("২/১", "২১"), ("১/২", "১২"), ("৩/২", "৩২"), ("২/১", "২/২"), ("১০৪/২", "১০৪")):
            assert k(f"তিন গোয়েন্দা ভলিউম {a}") != k(f"তিন গোয়েন্দা ভলিউম {b}"), (a, b)
        assert k("Volume 2/1") != k("Volume 21")
        for a, b in self.DIFFERENT:
            assert k(a) != k(b), (a, b)
        assert k("the") == "the" and k("দ্য") == "দ্য"   # an article alone is kept


if __name__ == "__main__":
    for cls in (TitleTest, OriginalTest, SelfSubtitleTest, SqlTitleKeyTest):
        t = cls()
        for name in dir(t):
            if name.startswith("test_"):
                getattr(t, name)()
    print("ok")
