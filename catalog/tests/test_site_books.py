"""Publishers' shop pages read into facts (sources/site_books.py). The pages here are made up."""
import unittest

from boio_catalog.sources import site_books as S


class Readers(unittest.TestCase):
    def test_banglaacademy(self):
        page = """<script>var x = "ISBN";</script><a>ISBN</a><a>বই খুঁজুন</a><h3>বইয়ের বিবরণ</h3>
          <td>প্রকাশক</td><td>বাংলা একাডেমি</td><td>ISBN</td><td>978-984-07-6138-8</td><td>১ম প্রকাশ</td><td>April 2003</td>
          <td>পুনর্মুদ্রণ</td><td>পৃষ্ঠা সংখ্যা</td><td>২২৮</td><h3>সম্পর্কিত বই</h3><td>ISBN</td><td>1</td>
          <img src="https://esales.banglaacademy.gov.bd/images/book/thumb/9.jpg"><img src="https://esales.banglaacademy.gov.bd/images/book/1.jpg">"""
        r = S.banglaacademy(page, {"author": "ক খ, গ ঘ"})
        self.assertEqual((r["isbn"], r["year"], r["pages"], r["printing"]), ("9789840761388", 2003, 228, None))
        self.assertEqual(r["authors"], ["ক খ", "গ ঘ"])
        self.assertTrue(r["cover"].endswith("/book/1.jpg"))

    def test_banglaacademy_people(self):
        cell = lambda k, v: f'<tr><th class="px-4">{k}</th>\n <td>{v}</td></tr>'
        r = S.banglaacademy(cell("লেখক", "\r\n  মোঃ কামরুল ইসলাম\r\n   ,\r\n   অমলেশ চন্দ্র মণ্ডল\r\n "), {"title": "কঠিন পদার্থের বলবিদ্যা"})
        self.assertEqual(r["authors"], ["মোঃ কামরুল ইসলাম", "অমলেশ চন্দ্র মণ্ডল"])
        r = S.banglaacademy(cell("অনুবাদক", "মুহম্মদ নূরুল হুদা  মোবারক হোসেন"), {"title": "আহমদ রফিক রচনাবলি (প্রথম খন্ড)"})
        self.assertEqual((r["authors"], r["translators"], r["editors"]), (["আহমদ রফিক"], [], ["মুহম্মদ নূরুল হুদা", "মোবারক হোসেন"]))
        r = S.banglaacademy(cell("অনুবাদক", "সেলিম সারোয়ার"), {"title": "উইলিয়ম শেক্সপীয়র সনেট সমগ্র"})
        self.assertEqual(r["translators"], ["সেলিম সারোয়ার"])

    def test_annuals_of_two_years_are_two_books(self):
        self.assertEqual(S.near("একুশের প্রবন্ধ ২০২১", "একুশের প্রবন্ধ ২০২২"), 0)
        self.assertEqual(S.near("একুশের প্রবন্ধ ২০২১", "একুশের প্রবন্ধ ২০২১"), 1)

    def test_oitijjhya_menu_is_not_the_author(self):
        r = S.oitijjhya("<a>লেখক</a><a>ক্রেতা</a><b>লেখক : </b><i>সাব্বির জাদিদ</i><b>পৃষ্ঠা : </b><i>২৩২</i><b>সংস্করণ : </b><i>নভেম্বর ২০২৫</i>", {})
        self.assertEqual((r["authors"], r["pages"], r["year"]), (["সাব্বির জাদিদ"], 232, 2025))

    def test_upl_roles_follow_the_name(self):
        page = ('<h1>Seven Monsoons</h1><a href="/author/new/1" title="Rubana Huq">Rubana Huq</a><span>(</span><span>Editor</span><span>)</span>'
                '<a href="/author/new/2" title="Kaiser Haq">Kaiser Haq</a><span>(</span><span>Translator</span><span>)</span>'
                '<a href="/author/new/3" title="A B">A B</a>')
        b = S.upl(page, {"url": "https://uplbooks.com/shop/9789849991403-seven-monsoons-1"})
        self.assertEqual((b["authors"], b["editors"], b["translators"]), (["A B"], ["Rubana Huq"], ["Kaiser Haq"]))

    def test_oitijjhya_roles(self):
        t = lambda *x: "".join(f"<p>{y}</p>" for y in x)
        b = S.oitijjhya(t("লেখক :", "জালালুদ্দীন রুমি", "অনুবাদকঃ", "আনোয়ার হোসাইন মঞ্জু", "বিষয় :", "অনুবাদ বই", "Sold by:"), {"author": "জালালুদ্দীন রুমি"})
        self.assertEqual((b["authors"], b["translators"], b["translation"]), (["জালালুদ্দীন রুমি"], ["আনোয়ার হোসাইন মঞ্জু"], True))
        b = S.oitijjhya(t("বিস্তারিত", "সম্পাদক", "আলোচনা ও রেটিং"), {"author": "বদিউর রহমান"})
        self.assertEqual((b["authors"], b["editors"]), ([], ["বদিউর রহমান"]))
        b = S.oitijjhya(t("বিস্তারিত", "লেখক", "আলোচনা ও রেটিং"), {"author": "বদিউর রহমান"})
        self.assertEqual((b["authors"], b["editors"]), (["বদিউর রহমান"], []))

    def test_tidy_roles_and_printing_year(self):
        b = S.tidy({"title": "আকবর", "authors": ["অনুবাদ শিশির কুমার দাশ", "মূল লরেন বিনিয়ান"]})
        self.assertEqual((b["authors"], b["translators"]), (["লরেন বিনিয়ান"], ["শিশির কুমার দাশ"]))
        self.assertEqual(S.tidy({"title": "ক", "isbn": "9789840764778", "year": 1999, "printing": "Revised Edition : March 2023"})["year"], 2023)
        self.assertIsNone(S.tidy({"title": "ক", "isbn": "9789840764242", "year": 1966})["year"])
        self.assertEqual(S.tidy({"title": "ক", "isbn": "9840734962", "year": 1984})["year"], 1984)

    def test_degrees_and_packages(self):
        self.assertEqual(S.tidy({"title": "ক", "authors": ["জাবেদ মুহাম্মাদ", "পিএইচডি"]})["authors"], ["জাবেদ মুহাম্মাদ"])
        for t in ("আলোর গল্প, ভালোর গল্প সিরিজ ১-৫", "রচনাবলি (১-৩০ খণ্ড)"):
            self.assertTrue(S.PACKAGE.search(t), t)
        for t in ("আজব আজাব | আলোর গল্প, ভালোর গল্প সিরিজ-৪", "ইতিহাস ১৯৪৭-৭১", "কোষ ২য় খণ্ড", "গল্পসমগ্র-৫"):
            self.assertFalse(S.PACKAGE.search(t), t)

    def test_the_translator_where_each_shop_writes_it(self):
        b = S.gyankosh("<p>লেখক:</p><p>হান কাং</p><p>অনুবাদক:</p><p>ক খগ</p><p>বিষয়:</p><p>অনুবাদ</p><p>Specification</p><p>ISBN</p><p>1</p>", {})
        self.assertEqual((b["translators"], b["editors"]), (["ক খগ"], []))
        b = S.adorn("<p>by</p><p>Ahmad Didat</p><p>,</p><p>M Alam</p><p>(Translator)</p><p>Format</p><p>Hard</p><p>Ahmad Didat / আহমদ দীদাত</p>",
                    {"title": "কুরআন এক বিস্ময়", "authors": ["Ahmad Didat", "M Alam"]})
        self.assertEqual((b["authors"], b["translators"]), (["আহমদ দীদাত"], ["M Alam"]))
        self.assertEqual(S.tidy({"title": "স্বপ্নের রং / Swapner Rong"})["title"], "স্বপ্নের রং")

    def test_json_ld_and_state_pages(self):
        page = '<script type="application/ld+json">{"@type": "Book", "name": "ক খ", "author": [{"name": "গ ঘ"}], "isbn": "978-984-9266-10-5", "numberOfPages": 96, "datePublished": "2019-02-01", "image": "https://x/y.jpg"}</script>'
        b = S.adarsha(page, {"url": "https://adarsha.bd/1s2e63/k"})
        self.assertEqual((b["title"], b["authors"], b["isbn"], b["pages"], b["year"]), ("ক খ", ["গ ঘ"], "9789849266105", 96, 2019))
        self.assertIsNone(S.adarsha("<p>none</p>", {"url": "x"})["title"])
        page = '<script id="ng-state" type="application/json">{"1": {"b": {"data": {"slug": "k", "name": "ক খ", "author": [{"name": "গ ঘ"}], "translatorName": [""], "totalPages": 160}}}, "z": 1}</script>'
        b = S.guardian(page, {"url": "https://www.guardianpubs.com/product-details/k"})
        self.assertEqual((b["title"], b["authors"], b["translators"], b["pages"]), ("ক খ", ["গ ঘ"], [], 160))

    def test_tidy(self):
        b = S.tidy({"title": "ফুল - মোকারম হোসেন", "authors": ["মোকারম হোসেন"]})
        self.assertEqual((b["title"], b["authors"]), ("ফুল", ["মোকারম হোসেন"]))
        b = S.tidy({"title": "গল্প - ২", "authors": ["ক খ গ"], "translators": ["ক খ গ"]})
        self.assertEqual((b["title"], b["authors"]), ("গল্প - ২", []))

    def test_values(self):
        self.assertIsNone(S.isbn("978-984"))
        self.assertIsNone(S.year("১২৩৪"))
        self.assertIsNone(S.pages("0"))
        self.assertEqual(S.names("আবদুল হক ও আনিসুজ্জামান"), ["আবদুল হক", "আনিসুজ্জামান"])


class Near(unittest.TestCase):
    def test_one_book(self):
        for a, b in (("মমি উপত্যাকা ও অন্যান্য আলোকিত নগর", "মমি উপত্যকা ও অন্যান্য আলোকিত নগর"), ("হ্যামলেট: ডেনমার্কের যুবরাজ", "হ্যামলেট"),
                     ("বাংলাদেশের ইতিহাস : সেনযুগ (বাংলাদেশ জন-ইতিহাস গ্রন্থমালা #৯)", "বাংলাদেশের ইতিহাস সেনযুগ"),
                     ("আহার বাহার ২য় খণ্ড", "আহার বাহার (দ্বিতীয় খণ্ড)"), ("জেন্ডার ও উন্নয়ন কোষ ২য় খণ্ড", "জেন্ডার ও উন্নয়ন কোষ-২")):
            self.assertEqual(S.near(a, b), 1, (a, b))

    def test_other_volume_or_book(self):
        for a, b in (("ইতিহাস পাঠ-৫", "ইতিহাস পাঠ-৬"), ("কবিতায় এপার ওপার", "কবিতায় এপার ওপার-২"), ("রিবিট ও দুলাল", "রিবিট"), ("মুক্তিযুদ্ধ কোষ ১২শ খণ্ড", "মুক্তিযুদ্ধ কোষ (১২ খণ্ড একত্রে)"),
                     ("ইউক্রেনের রূপকথা", "ইরানের রূপকথা"), ("আহার বাহার প্রথম খণ্ড", "আহার বাহার ২য় খণ্ড"),
                     ("বাংলাদেশের ইতিহাস : সেনযুগ", "বাংলাদেশের ইতিহাস : পালযুগ"), ("হবিগঞ্জের মরমি সাহিত্য", "হবিগঞ্জের মরমি সাধক")):
            self.assertLess(S.near(a, b), 0.85, (a, b))


if __name__ == "__main__":
    unittest.main()
