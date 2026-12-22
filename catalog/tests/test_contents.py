"""Contents lists typed by library cataloguers (contents.py; no database)."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from boio_catalog.contents import fix_slips, read_list, wiki_book_list  # noqa: E402


class Contents(unittest.TestCase):
    def titles(self, *lines):
        return [t for t, _ in read_list([{"title": x} for x in lines])[0]]

    def test_library_romanization(self):
        self.assertEqual(self.titles("Aśru-bhejā patha calate", "Asvasti", "Jarimānā --"), ["অশ্রু-ভেজা পথ চলতে", "অস্বস্তি", "জরিমানা"])

    def test_a_plain_title_among_marked_ones(self):
        self.assertEqual(self.titles("1. Meherajānera mā.", "2. Kanaka", "3. Śakuni."), ["মেহেরজানের মা", "কনক", "শকুনি"])

    def test_bangla_lines(self):
        self.assertEqual(self.titles('১. "কাঠুরে ও দাঁড়কাক" (১৯৯২)', '২. "এই সময়" (১৯৯৩)', "৩. \"কাঁটা\" (১৯৯৫)"),
                         ["কাঠুরে ও দাঁড়কাক", "এই সময়", "কাঁটা"])

    def test_whole_or_not_at_all(self):
        for lines in (("Śoka", "Bau"),                                              # too few
                      ("1. Śoka", "3. Mukhośa", "4. Bishādayoga"),                  # 2 is missing
                      ("v. 1. Prema", "v. 2. Prema o Prakr̥ti", "v. 3. Uddīpanā"),   # volumes
                      ("Śoka", "Mukhośa", "Selected poems"),                        # one does not convert
                      ("আমার শরীরে আজ প্রভাতের,", "আমার অন্তরে অনুভূতি।", "আমার হৃদয় কেঁপেছে,"),   # a poem's lines
                      ("Procession", "Bhoma", "Stale news.")):
            self.assertEqual(self.titles(*lines), [], lines)

    def test_slips(self):
        self.assertEqual(fix_slips("ও রাধা ও কৃষ্ঞ"), "ও রাধা ও কৃষ্ণ")
        self.assertEqual(fix_slips("বিচার চাই সম্রাত"), "বিচার চাই সম্রাট")


class WikiLists(unittest.TestCase):
    ART = "{{তথ্যছক বই\n| লেখক = [[%s]]\n| ধরন = %s\n}}\n== গল্পের তালিকা ==\n* [[এক রাত্রি]]\n* মহামায়া\n* %s\n"

    def read(self, author="রবীন্দ্রনাথ ঠাকুর", genre="ছোটগল্প", third="জীবিত ও মৃত", **more):
        d = {"label_bn": "গল্পের বই", "bnwiki": {"title": "গল্পের বই", "text": self.ART % (author, genre, third)}, **more}
        items, src, _ = wiki_book_list(d, {"রবীন্দ্রনাথ ঠাকুর"})
        return [t for t, _ in items], src

    def test_an_articles_list(self):
        self.assertEqual(self.read(), (["এক রাত্রি", "মহামায়া", "জীবিত ও মৃত"], "wikipedia"))

    def test_the_authors_name_spelled_another_way(self):
        self.assertEqual(self.read(author="রবীন্দ্রনাথ ঠাকূর")[1], "wikipedia")

    def test_not_used(self):
        for kw in ({"author": "অন্য কেউ"}, {"genre": "উপন্যাস"}, {"third": "Selected stories"}, {"third": "মহামায়া"}):
            self.assertEqual(self.read(**kw), ([], ""), kw)

    def test_part_of_the_contents(self):
        for note in ("এতে রয়েছে ৫০টি [[গল্প]]।", "উল্লেখযোগ্য গল্প"):
            d = {"label_bn": "গল্পের বই", "bnwiki": {"title": "গল্পের বই", "text": note + "\n" + self.ART % ("রবীন্দ্রনাথ ঠাকুর", "ছোটগল্প", "ছুটি")}}
            self.assertEqual(wiki_book_list(d, {"রবীন্দ্রনাথ ঠাকুর"})[2], "a part of the contents")

    def test_printed_contents(self):
        toc = {"text": "".join(f"[[গল্পের বই/{t}|{t}]] [[গল্পের বই/{t}|১২]]\n" for t in ("মেঘ", "রৌদ্র", "ছুটি"))}
        one = {"index": "নির্ঘণ্ট:গল্পের বই.djvu", "text": "{{পাতা:গল্পের বই.djvu/৫}}", "toc": toc}
        self.assertEqual(self.read(wikisource=one), (["মেঘ", "রৌদ্র", "ছুটি"], "wikisource"))
        for ch in (("এক", "দুই", "তিন"), ("প্রথম সর্গ", "দ্বিতীয় সর্গ", "তৃতীয় সর্গ"),
                   ("প্রথম খণ্ড — প্রথম পরিচ্ছেদ", "প্রথম খণ্ড — দ্বিতীয় পরিচ্ছেদ", "দ্বিতীয় খণ্ড — প্রথম পরিচ্ছেদ")):
            nums = {**one, "toc": {"text": "".join(f"[[গল্পের বই/{t}|{t}]]\n" for t in ch)}}
            self.assertEqual(self.read(wikisource=nums)[1], "wikipedia")
        two = {**one, "text": one["text"] + "{{পাতা:গল্পের বই.djvu/৬}}"}           # cut short: only page one is stored
        volume = {**one, "index": "নির্ঘণ্ট:গল্পের বই (তৃতীয় খণ্ড).djvu"}
        for ws in (two, volume):
            self.assertEqual(self.read(wikisource=ws)[1], "wikipedia")


if __name__ == "__main__":
    unittest.main()
