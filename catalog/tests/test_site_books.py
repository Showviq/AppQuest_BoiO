"""Publishers' shop pages read into facts (sources/site_books.py). The pages here are made up."""
import json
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

    def test_ittadi_list(self):
        book = {"_id": "a1", "bookId": "b", "title": {"en": "", "bn": "মাটির ঘর", "subtitle": {"bn": "গল্প"}}, "authors": [{"name": "ক খান / K Khan"}],
                "translators": [{"name": ""}], "publisher": "ভূমিকা", "language": "বাংলা / Bangla", "cover": {"url": "https://x/1.jpg"}}
        data = json.dumps("[" + json.dumps(book, ensure_ascii=False, separators=(",", ":")) + "]", ensure_ascii=False)[1:-1]
        r = list(S._ittadi_list(lambda u: f'<script>self.__next_f.push([1,"{data}"])</script>'))
        self.assertEqual([(b["title"], b["authors"], b["translators"], b["publisher"], b["language"]) for b in r], [("মাটির ঘর : গল্প", ["ক খান"], [], "ভূমিকা", None)])

    def test_annesha(self):
        card = ('<div class="card book-card"><a href="https://annesha.com.bd/book-details/x"><img src="a.jpg"><b class="book_name"> মাটির ঘর</b><br>'
                '<span class="text-success">ক খান</span><span class="text-secondary"><small>অন্বেষা প্রকাশন </small></span></a></div>')
        r = list(S._annesha_list(lambda u: card))   # the same page again is the end
        self.assertEqual([(b["title"], b["authors"], b["publisher"]) for b in r], [("মাটির ঘর", ["ক খান"], "অন্বেষা প্রকাশন")])
        b = S.annesha('<img src="https://annesha.com.bd/assets/images/book/1.jpg" class="img-fluid p-1 book-detail" alt=""><h6>Pages : 280</h6>'
                      '<h6>ISBN : 9789844350182</h6><h6>Published Year/Edition : 2019</h6><h6>Cover : Hardcover</h6>', {})
        self.assertEqual((b["isbn"], b["year"], b["pages"], b["cover"][-6:]), ("9789844350182", 2019, 280, "/1.jpg"))

    def test_jhingephul(self):
        card = ('<div data-product-card="true"><a href="/products/i-1"><img alt="মাটির ঘর" src="/uploads/s/1.jpg"/></a>'
                '<a href="/products/i-1">মাটির ঘর</a><a href="/authors/2">ক খান</a></div>')
        r = list(S._jhingephul_list(lambda u: card))
        self.assertEqual([(b["title"], b.get("cover")) for b in r], [("মাটির ঘর", None)])   # its pictures are Rokomari's
        b = S.jhingephul("<a>লেখক</a><a>নতুন বই</a><p>লেখক:</p><p>ক খান</p><p>বিষয়:</p><p>গল্প</p><p>পৃষ্ঠা</p><p>১৩২</p><p>আইএসবিএন</p><p>9789849896944</p>"
                         "<p>বইটি সম্পর্কে</p><p>সম্পাদক:</p><p>গ ঘোষ</p>", {})
        self.assertEqual((b["authors"], b["editors"], b["pages"], b["isbn"]), (["ক খান"], [], 132, "9789849896944"))

    def test_woo_attributes(self):
        book = {"id": 1, "permalink": "https://x/1", "name": "মাটির ঘর", "images": [{"src": "https://x/woocommerce-placeholder.png"}, {"src": "https://x/1.jpg"}],
                "attributes": [{"name": "Author", "terms": [{"name": "ক খান"}]}, {"name": "Translator Name", "terms": [{"name": "গ ঘোষ"}]},
                               {"name": "ISBN", "terms": [{"name": "978-984-3981-41-7"}]}, {"name": "Release Date", "terms": [{"name": "April, 2026"}]}]}
        b = next(S._afsar_list(lambda u: json.dumps([book])))
        self.assertEqual((b["authors"], b["translators"], b["isbn"], b["year"], b["cover"]), (["ক খান"], ["গ ঘোষ"], "9789843981417", 2026, "https://x/1.jpg"))

    def test_studentways_abosar_appl(self):
        b = S.studentways("<h1>সে বসন্তে</h1><p>লেখক : ক খান</p><p>প্রকাশনী : স্টুডেন্ট ওয়েজ</p>", {})
        self.assertEqual((b["authors"], b["publisher"]), (["ক খান"], "স্টুডেন্ট ওয়েজ"))
        self.assertEqual(S.studentways("<b>লেখক :</b><i>ক খান</i><b>পৃষ্ঠা :</b><i>240, কভার</i>", {})["authors"], ["ক খান"])
        b = S.abosar('<img src="https://abosar.com/uploads/book/small/A B.jpg"/><br/>Book Name : ক<br/> Author Name : ক খান<br/> Price : Tk.1<br/> '
                     'ISBN Code : 978-984-8797-80-8 <br/>Book Details : <p>Author Name : গ ঘোষ</p>', {})
        self.assertEqual((b["authors"], b["isbn"], b["cover"]), (["ক খান"], "9789848797808", "https://abosar.com/uploads/book/small/A%20B.jpg"))
        b = S.appl("<li> <span>ISBN:</span> ৯৭৮-৯৮৪-৯৯২১০-৬-৬ </li><li> <span>Year of Publication:</span> ফেব্রুয়ারী ২০২৫ </li>", {})
        self.assertEqual((b["isbn"], b["year"]), ("9789849921066", 2025))

    def test_patrabharati(self):
        page = '<script type="application/ld+json">{"@type":"Product","name":"Matir Ghar","isbn":"9789394913387","image":"https://x/1.jpg"}</script>'
        b = S.patrabharati(page, {})
        self.assertEqual((b["title"], b["isbn"], b["cover"]), ("Matir Ghar", "9789394913387", "https://x/1.jpg"))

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

    def test_a_script_page_is_told_apart_by_its_query(self):
        self.assertEqual(S.ident_of("https://applbooks.com/book-details.php?id=12"), "book-details-12")
        self.assertEqual(S.ident_of("https://annesha.com.bd/book-details/x"), "x")
        self.assertEqual(S.ident_of("https://adarsha.bd/16csf4/boi"), "16csf4-boi")

    def test_roles_typed_into_names(self):
        r = S.tidy({"title": "মাটির ঘর (রঙিন)", "authors": ["ক খান সম্পাদিত", "অনু:গ ঘোষ", "undefined", "ভূমিকা : চ দাস", "মুল: ট রায়", "(ঠ সেন অনূদিত)"]})
        self.assertEqual((r["title"], r["authors"], r["translators"], r["editors"]), ("মাটির ঘর", ["ট রায়"], ["গ ঘোষ", "ঠ সেন"], ["ক খান"]))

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
