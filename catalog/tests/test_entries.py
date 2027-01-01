"""What is a catalog entry (bundles, non-book products, periodicals), near-duplicate and over-merged
people, and the translator rule's title / credit filters (docs/catalog/taking-in.md). Plain asserts:

    .venv/Scripts/python tests/test_entries.py      (or: python -m unittest discover -s tests)
"""

import os
import sys
import unittest
from collections import Counter

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from boio_catalog.text import bundle_marker, entry_kind, is_generic_title, is_group_credit, is_house_credit, is_junk_credit, labelled_credits, office_credits, is_selection_title, rokomari_flags, split_names  # noqa: E402


class EntryTest(unittest.TestCase):
    def test_bundle_titles(self):
        for t in ["মিসির আলি অমনিবাস (১ম-৩য় খণ্ড)(রকমারি কালেকশন)", "Onnorokom Bigganbaksho (Rokomari Collection)",
                  "হুমায়ূন আহমেদ রচনাবলী ১ম-১১তম খণ্ড রকমারি কালেকশন"]:
            assert bundle_marker(t, True) and bundle_marker(t, False), t          # the store says so: always
        for t in ["অণুগল্প কম্বো", "রম্য-বিদ্রুপ কালেকশন -৪টি বই", "রোজার বই সমূহ", "মুহম্মদ জাফর ইকবালের সকল বই",
                  "আল-কুরআনের রহস্য ও বিস্ময় নিয়ে ৩টি বইয়ের কালেকশন", "তফসীরে নূরুল কোরআন (১-৩০ খণ্ডের সেট)",
                  "Brain Trainer for Clever Kids: - Set of Five Books", "Kids Time Story Book Set", "Awesome Friendly Book Bundle"]:
            assert bundle_marker(t, False), t
        # retail words with an ISBN: a publisher's box set, a published collection
        assert not bundle_marker("International Bestselling English Classics - Combo Set of 4 Books", True)
        assert not bundle_marker("আমার প্রথম রং করার বই - ৭টি বইয়ের সেট", True)
        for t in ["A Bundle of Trouble", "Baby Names..Names for Your Little Bundle of Joy", "কম্বোডিয়ার খেমার সাম্রাজ্যে",
                  "লোটা কম্বোল", "আমলী প্যাকেজ", "ফোটন কালেকশন", "দশটি উপন্যাস", "মিসির আলি অমনিবাস-১", "সানসেট ক্যাফে",
                  "Vampire Academy Box Set"]:
            assert not bundle_marker(t, False), t

    def test_rokomari_flags(self):
        price_list = {"01": "450.0 Tk.", "02": "431.0 Tk.", "No.": "Current Price", "Title": "x", "Author": "a", "Publisher": "p"}
        assert rokomari_flags(price_list, False) == 1
        assert rokomari_flags({"No.": "Current Price", "01": "1 Tk.", "Publisher": "p"}, False) == 0   # one item: no bundle
        assert rokomari_flags({"Title": "x", "Author": "a", "Publisher": "রকমারি কালেকশন"}, False) == 1
        assert rokomari_flags({"Title": "Logitech MK235 Combo", "Brand": "Logitech"}, False) == 2      # not a book
        assert rokomari_flags({"Title": "x", "Publisher": "p"}, False) == 0
        assert rokomari_flags({"Title": "x"}, True) == 0                                              # an ISBN: a book

    def test_non_book_products(self):
        def nb(title, publisher="p", category="Others", isbn=False):
            return bool(rokomari_flags({"Title": title, "Author": publisher, "Publisher": publisher}, isbn, category, title) & 2)
        # sellers whose products are never books
        assert nb("Argentina Home Jersey : Very Exclusive Half Sleeve Only Jersey", "Sports World", "Home")
        assert nb("Battlefield 4 - Xbox 360", "Games World")
        assert nb("Matador Signature Gel Pen - A perfect Gift pen", "Matador Group", "Gel pen")
        # a CD / DVD on its own
        for t in ["Mina Smiles (Video CD)", "ফুল বানুর গল্প (ভিডিও সিডি)", "মোমবাতি তৈরি -সিডি", "জ্যাম জেলি তৈরি- সিডি",
                  "পাইথন পরিচিতি (ডিভিডি)", "Discrete Mathematics (DVD)", "গ্রাফিক্স ডিজাইন( সিডি/ডিভিডি)"]:
            assert nb(t), t
        assert nb("জল গোধূলি", category="Multimedia CD/DVD")
        # a book that comes with a disc or stickers is a book
        for t in ["ক্যানভাসে কবিতার মুখ (সিডিসহ)", "সারাবেলা টই টই -উইথ সিডি", "ছড়ায় বর্ণমালা (বই ও সিডি)",
                  "MASTARING LANGUAGE SKILLS (with CD)", "বিবিসি জানালা ইংরেজী শেখার বই (সিডি)", "পাথর সিডিতে সূর্যাস্ত বাসনা",
                  "ডোরেমন কমিক্স(৩ খন্ড একত্রে ডোরেমন স্টিকারসহ)", "এবিসিডি লিমিটেড"]:
            assert not nb(t), t
        assert nb("প্রয়োজনীয় দু'আর স্টিকার")
        # stationery filed under "Stationary"; the same words elsewhere are book titles
        for t in ["অনুশীলন খাতা (গণিত)", "ভূগোল (ব্যবহারিক নোট বুক)", "ফ্লাশকার্ড (গণিত)", "নাম্বার ১-১০ -পাজেল (কোড -১২০)",
                  "স্বরবর্ণ চার্ট", "নাম্বার ডোমিনো (১-৬) (কোড -১১৯) (পেপারব্যাক)", "Babies Learning Pen ( 6 books ) (Paperback)"]:
            assert nb(t, category="Stationary"), t
        assert not nb("Handwriting Master (English Part-3) (Paperback)", category="Stationary")
        for t in ["নীল খাতা লাল খাতা", "কলমের কন্যা", "রুপোর কলম, সোনার মেয়ে"]:
            assert not nb(t, category="Poem- Bangla"), t
        # an ISBN: a book, unless the seller only sells products
        assert not nb("রসায়ন (ব্যবহারিক নোট বুক)", category="Stationary", isbn=True)

    def test_house_credit(self):
        for n in ["এমদাদিয়া লাইব্রেরী", "মাকতাবাতুল ফাতাহ বাংলাদেশ", "সেবা প্রকাশনী", "বিসিএস প্রকাশন", "আসক প্রকাশনা",
                  "কারেন্ট পাবলিকেশন্স লিঃ", "প্রগতি পাবলিশার্স", "ইসলামিয়া কুতুবখানা", "সোলেমানিয়া বুক হাউস", "Oxford University Press",
                  "Dreamland Publications", "Adigonto Prokashani", "Emdadia Library", "DK Publishing"]:
            assert is_house_credit(n), n
        for n in ["Jyotiprokash Datta", "Prokash Kumar Das", "Engineer Joy Prokash Ray", "প্রকাশ রায়", "হুমায়ূন আহমেদ",
                  "Recent Publication Editorial Board", "ব্যতিক্রম প্রকাশনীর সম্পাদনা পরিষদ", "William Stallings", None]:
            assert not is_house_credit(n), n

    def test_office_credits(self):
        bbs = "Bangladesh Bureau of Statistics"
        assert office_credits(["Director General Bangladesh Bureau of Statistics"]) == ([], [bbs])
        assert office_credits(["Director General", bbs]) == ([], [bbs])
        assert office_credits(["মহাপরিচালক", "বাংলাদেশ পরিসংখ্যান ব্যুরো"]) == ([], ["বাংলাদেশ পরিসংখ্যান ব্যুরো"])
        assert office_credits(["মহাপরিচালক বাংলাদেশ পরিসংখ্যান ব্যুরো"]) == ([], ["বাংলাদেশ পরিসংখ্যান ব্যুরো"])
        assert office_credits(["Dr. Iftekharuzzaman", "Executive Director", "TIB"]) == (["Dr. Iftekharuzzaman"], ["TIB"])
        assert office_credits(["Director Nazrul Research Centre"]) == ([], ["Nazrul Research Centre"])
        assert office_credits(["Bangladesh."]) == ([], [])
        assert office_credits(["Bangladesh. Parisaṃkhyāna Byuro"]) == ([], ["Parisaṃkhyāna Byuro"])
        assert office_credits(["Bangladesh Bureau of Statistics"]) == (["Bangladesh Bureau of Statistics"], [])
        # people are never office credits
        for names in (["হুমায়ূন আহমেদ"], ["Chiefy Rahman"], ["Satyajit Ray", "Directorate Smith"], ["পরিচালকের ডায়েরি"]):
            assert office_credits(names) == (names, []), names

    def test_split_names(self):
        assert split_names("সমরেশ বসু (ছদ্মনাম- কালকূট, ভ্রমর)") == ["সমরেশ বসু"]
        assert split_names("A. Rahman (ed.), B. Karim") == ["A. Rahman (ed.)", "B. Karim"]
        assert split_names("রবীন্দ্রনাথ ঠাকুর, কাজী নজরুল ইসলাম ও জসীম উদদীন") == ["রবীন্দ্রনাথ ঠাকুর", "কাজী নজরুল ইসলাম", "জসীম উদদীন"]

    def test_group_credit(self):
        for n in ["GENESIS Expert Panel", "Genesis Editor Panel", "পাঞ্জেরী সম্পাদনা পর্ষদ", "নিয়োগ সম্পাদনা পরিষদ", "MN Editorial Team",
                  "Panjeree Editorial Board", "Board of Editors", "GPH Panel of Experts", "Al Warraq Pedagogy Team", "Editorial Commitee"]:
            assert is_group_credit(n), n
        for n in ["টিম মার্শাল", "Team Little Ummah", "The College Board", "Sunni Nurani Board Bangladesh", "হুমায়ূন আহমেদ",
                  "Peter Panel", None]:
            assert not is_group_credit(n), n

    def test_corporate_author(self):
        from collections import Counter
        from boio_catalog.records import Cand, _fix_credits
        c = Cand("nanl", "1", title="Statistical Yearbook", authors=["Director General Bangladesh Bureau of Statistics"])
        _fix_credits(c, Counter())
        assert c.authors == ["Bangladesh Bureau of Statistics"] and c.publisher == "Bangladesh Bureau of Statistics"
        c = Cand("nanl", "2", title="X", authors=["A. Karim", "Director General Bangladesh Bureau of Statistics"])
        _fix_credits(c, Counter())
        assert c.authors == ["A. Karim"]
        c = Cand("rokomari", "3", title="Y", authors=["GENESIS Expert Panel"])
        _fix_credits(c, Counter())
        assert c.authors == []

    def test_labelled_credits(self):
        assert labelled_credits("Fatematuz Zohra Editor: Vishal Kumar Taunk.", "authors") == [
            ("authors", "Fatematuz Zohra"), ("editors", "Vishal Kumar Taunk")]
        assert labelled_credits("Illustrated by: Dhiman Sarker Editor: M.M. Rahman.", "authors") == [
            (None, "Dhiman Sarker"), ("editors", "M.M. Rahman")]
        assert labelled_credits("Author: A. Karim Author: B. Rahman Language Editor: C. Das", "authors") == [
            ("authors", "A. Karim"), ("authors", "B. Rahman"), ("editors", "C. Das")]
        assert labelled_credits("Translator : Abdul Karim", "authors") == [("translators", "Abdul Karim")]
        assert labelled_credits("Professor Mesbah-us-Saleheen; Standardisation: Mozibur Rahman.", "authors") == [
            ("authors", "Professor Mesbah-us-Saleheen"), ("editors", "Mozibur Rahman")]
        assert labelled_credits("Humayun Ahmed", "authors") is None
        assert labelled_credits("সম্পাদনা : সরোজ মোস্তফা", "authors") == [("editors", "সরোজ মোস্তফা")]
        assert labelled_credits("অনুবাদ: তানভীর হোসেন", "authors") == [("translators", "তানভীর হোসেন")]
        assert labelled_credits("সম্পাদনাঃ আনিসুজ্জামান", "authors") == [("editors", "আনিসুজ্জামান")]
        assert labelled_credits("আন্দালিব রাশদী মূল: পুণ্যকান্তে বিজেনায়েক", "translators") == [
            ("translators", "আন্দালিব রাশদী"), ("authors", "পুণ্যকান্তে বিজেনায়েক")]
        assert labelled_credits("হুমায়ূন আহমেদ অলংকরণ: ধ্রুব এষ", "authors") == [("authors", "হুমায়ূন আহমেদ"), (None, "ধ্রুব এষ")]
        for n in ["মো: রফিকুল ইসলাম", "ডা: মো: আবদুল করিম", "লে: কর্ণেল (অব:) কাজী", "দুঃখী মানুষ"]:
            assert labelled_credits(n, "authors") is None, n

    def test_junk_credit(self):
        for n in ["NA", "N A", "Not Applicable", "Not Translated", "-", "No", "None", "Self", "PhD", "Ph.D.", "psc", "Md",
                  "The book does not have a translator", "The book has not been translated", "The original book is in English",
                  "This is an original book", "নাই", "প্রযোজ্য নয়", "Anonymous"]:
            assert is_junk_credit(n), n
        for n in ["Nazrul", "Noor", "Nadia", "Md. Rahim", "Dr. Kamal", "No Name Club", "Anonna"]:
            assert not is_junk_credit(n), n

    def test_periodical(self):
        mag = ["Literature Magazine: Monthly"]
        assert entry_kind(has_isbn=False, rokomari_only=True, subjects=mag) == "periodical"
        assert entry_kind(has_isbn=True, rokomari_only=True, subjects=mag) is None
        assert entry_kind(has_isbn=False, rokomari_only=False, subjects=mag) is None
        assert entry_kind(has_isbn=False, rokomari_only=True, subjects=["Children & Teen Magazine: Special Edition"]) is None
        assert entry_kind(has_isbn=False, rokomari_only=True, subjects=["Contemporary Novel"]) is None

    def test_periodical_title(self):
        # any source, ISBN or not: the title names an issue
        for t in ["রোকেয়া পাঠ ৫ম বর্ষ, ৫ম সংখ্যা", "রাষ্ট্রচিন্তা জার্নাল বর্ষ ৯ সংখ্যা ১", "বাংলা একাডেমী পত্রিকা ৫১ বর্ষ ৩য়-৪র্থ সংখ্যা",
                  "কচিপতা -(বর্ষ -২, সংখ্যা -১) -২০১৮", "সমকাল : ঈদ সংখ্যা ২০১২", "বাবুই ঈদসংখ্যা ২০২৩", "পতাকা : ঈদ সংখ্যা",
                  "খেরোখাতা (গল্প কবিতা স্মৃতিকথা ভ্রমণ সংকলন) পূজা সংখ্যা", "এডিটোরিয়াল নিউজ বিশেষ সংখ্যা - ২০২১",
                  "Bangladesh Journal of Law : Vol. 16 No. 2", "The Bangladesh Development Studies, Volume XXII, Number 4, December 1994"]:
            assert entry_kind(has_isbn=True, rokomari_only=False, title=t) == "periodical", t
        # books: a number of years (৫০ বর্ষ) without an issue, a book about special issues, special issue without a year,
        # a volume of a book, a numbered chapter
        for t in ["মুক্তিযুদ্ধের ৫০ বর্ষ", "মুজিব বর্ষের বিশেষ সংখ্যার অভিসন্দর্ভ ২০২১", "তবু একলব্য ছোট গল্পকার (বিশেষ সংখ্যা)",
                  "সংখ্যা ও গণিত", "মৌলিক সংখ্যার রহস্য ২০২০", "রবীন্দ্র-রচনাবলী ভলিউম ৩", "Harry Potter Vol. 2", "ঈদের দিনে", None]:
            assert entry_kind(has_isbn=True, rokomari_only=False, title=t) is None, t


class TranslatorFilterTest(unittest.TestCase):
    def test_generic_and_selection_titles(self):
        for t in ["Bangladesh", "Spoken English", "নার্সারি রাইমস্", "Nursery Rhymes 1", "রূপকথা", "কবিতা", "গল্প"]:
            assert is_generic_title(t), t
        for t in ["দ্য আলকেমিস্ট", "ঠাকুরমার ঝুলি", "বাংলাদেশ পুলিশ হ্যান্ডবুক"]:
            assert not is_generic_title(t), t
        for t in ["গালিবের কবিতা", "মাহমুদ দারবিশের কবিতা", "চীনের রূপকথা", "তুরস্কের রূপকথা", "শার্লক হোমস শ্রেষ্ঠ রচনাসমগ্র",
                  "Selected Poems of Rumi", "Tales from Shakespeare"]:
            assert is_selection_title(t), t
        for t in ["দ্য অ্যালকেমিস্ট", "রুবাইয়াৎ-ই-হাফিজ", "অমৃতের সন্তান", "কালো কুয়াশা"]:
            assert not is_selection_title(t), t

    def test_junk_credits(self):
        for n in ["Not Applicable", "NA", "N/A", "n.a.", "অজ্ঞাত", "Unknown"]:
            assert is_junk_credit(n), n
        for n in ["Nazrul", "Nabil", "Ana", "নাসির"]:
            assert not is_junk_credit(n), n


if __name__ == "__main__":
    for cls in (EntryTest, TranslatorFilterTest):
        t = cls()
        for name in dir(t):
            if name.startswith("test_"):
                getattr(t, name)()
    print("ok")
