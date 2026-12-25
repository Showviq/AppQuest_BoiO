import unittest

from boio_catalog import purok
from boio_catalog.build import Cand, own_items
from boio_catalog.series import parse_title


class Keys:
    """Stands in for Normalizer: lower case, nukta and punctuation dropped."""
    def __call__(self, t):
        return " ".join("".join(ch if ch.isalnum() or "ঀ" <= ch <= "৿" else " " for ch in t.lower().replace("়", "")).split())

    def prime(self, ts):
        pass


def c(source, sid, title, authors=(), publisher=None):
    return Cand(source, sid, title=title, authors=list(authors), publisher=publisher)


class Records(unittest.TestCase):
    def test_needs_evidence(self):
        ok = {"kind": "volume", "basis": "gap", "title": "ক ২", "authors": ["খ"]}
        self.assertEqual(purok.problems(ok), [])
        self.assertTrue(purok.problems({**ok, "basis": "source"}))          # no url
        self.assertTrue(purok.problems({**ok, "authors": []}))              # nobody named
        self.assertTrue(purok.problems({**ok, "basis": "guess"}))

    def test_retired_is_no_candidate(self):
        d = {"title": "ক ২", "authors": ["খ"]}
        self.assertEqual(purok.cand("x", d).lang, "bn")
        self.assertIsNone(purok.cand("x", {**d, "retired": "wrong"}))

    def test_wikidata_item_ties_its_edition(self):
        cands = [purok.cand("wd:Q1", {"title": "Submission", "authors": ["A"], "wikidata": "Q1"}),
                 purok.cand("wd:Q2", {"title": "Gone", "authors": ["B"], "wikidata": "Q2"}), c("nanl", "9", "ক")]
        wd = {"works": {"Q1": {"langs": ["fr"]}}, "by_ed": {}}
        self.assertEqual(own_items(wd, [[0], [1], [2]], cands, ["e1", "e2", "e3"]), 1)   # Q2 is not loaded
        self.assertEqual(wd["by_ed"], {"e1": [("Q1", "high", "Submission")]})
        self.assertEqual(wd["works"]["Q1"]["works"], [{"confidence": "high", "edition_ids": ["e1"]}])

    def test_titles_read_back(self):
        for base, pos, n, parts, want in (("সময়ের স্বর", "২য় খণ্ড", 1, True, "সময়ের স্বর - ১ম খণ্ড"),
                                          ("পাণ্ডব গোয়েন্দা", "৩", 14, False, "পাণ্ডব গোয়েন্দা ১৪"),
                                          ("তিন গোয়েন্দা", "ভলিউম ৩", 7, True, "তিন গোয়েন্দা ভলিউম ৭"),
                                          ("সাহিত্য সম্ভার", "৩য় ভাগ", 2, True, "সাহিত্য সম্ভার - ২য় ভাগ")):
            t = purok.gap_title(base, pos, n, parts)
            self.assertEqual(t, want)
            self.assertEqual(parse_title(t).vol_key, str(n))


class Attach(unittest.TestCase):
    def join(self, cands):
        groups = [[i] for i in range(len(cands))]
        n = purok.attach(groups, cands, Keys(), Keys())
        return n, sorted(sorted(g) for g in groups)

    def test_joins_the_real_record(self):
        n, g = self.join([c("rokomari", "1", "সময়ের স্বর (১ম খণ্ড)", ["মনোয়ারুল হক"]),
                          c("purok", "a", "সময়ের স্বর - ১ম খণ্ড", ["মনোয়ারুল হক"])])
        self.assertEqual((n, g), (1, [[0, 1]]))

    def test_listed_book_under_its_own_title(self):
        n, _ = self.join([c("nanl", "1", "রত্নদ্বীপ", ["কাজী আনোয়ার হোসেন"]),
                          c("purok", "a", "মাসুদ রানা ১২ : রত্নদ্বীপ", ["কাজী আনোয়ার হোসেন"])])
        self.assertEqual(n, 1)

    def test_series_named_without_a_number(self):
        n, _ = self.join([c("rokomari", "1", "মাসুদ রানা : গুপ্তসংঘ", ["কাজী আনোয়ার হোসেন"]),
                          c("purok", "a", "মাসুদ রানা ৩৪৭ : গুপ্তসংঘ", ["কাজী আনোয়ার হোসেন"])])
        self.assertEqual(n, 1)

    def test_other_volume_or_other_people_stay_apart(self):
        n, _ = self.join([c("rokomari", "1", "সময়ের স্বর (২য় খণ্ড)", ["মনোয়ারুল হক"]),
                          c("rokomari", "2", "সময়ের স্বর (১ম খণ্ড)", ["অন্য কেউ"]),
                          c("purok", "a", "সময়ের স্বর - ১ম খণ্ড", ["মনোয়ারুল হক"])])
        self.assertEqual(n, 0)


    def test_other_translator_is_another_edition(self):
        shop, mine = c("rokomari", "1", "অলিভার টুইস্ট", ["চার্লস ডিকেন্স"]), c("purok", "wl:1", "অলিভার টুইস্ট", ["চার্লস ডিকেন্স"])
        mine.translators = ["দীনেশ গঙ্গোপাধ্যায়"]
        for named, want in (([], 1), (["আসিফ মাহতাব"], 0), (["দীনেশ গঙ্গোপাধ্যায়"], 1), (["Dinesh Gangopadhyay"], 1)):
            shop.translators = named
            self.assertEqual(self.join([shop, mine])[0], want, named)

    def test_an_old_printing_is_not_a_late_registration(self):
        reg, mine = c("nanl", "1", "রুবাইয়াত", ["ওমর খৈয়াম"]), c("purok", "wl:1", "রুবাইয়াত", ["ওমর খৈয়াম"])
        reg.year = 2026
        for year, want in ((1942, 0), (2024, 1), (None, 1)):
            mine.year = year
            self.assertEqual(self.join([reg, mine])[0], want, year)


class SiteRecords(unittest.TestCase):
    """A publisher's own page: matched with a record we hold, or the same printing by title."""

    def run_attach(self, *cs):
        groups = [[i] for i in range(len(cs))]
        k = Keys()
        return purok.attach(groups, list(cs), k, k), sorted(sorted(cs[i].source_id for i in g) for g in groups)

    def site(self, sid, title, joins=None, isbn=None, year=None):
        return purok.cand(sid, {"kind": "work", "basis": "source", "title": title, "authors": ["খ"], "publisher": "গ",
                                "isbn": isbn, "year": year, "cover": "https://x/y.jpg", "joins": joins})

    def test_joins_what_it_was_matched_with(self):
        real = c("rokomari", "7", "অন্য বানান", ["খ"], "গ")
        self.assertEqual(self.run_attach(real, self.site("s", "অন্য বানাণ", "rokomari:7")), (1, [["7", "s"]]))
        self.assertEqual(self.run_attach(real, self.site("s", "অন্য বানাণ")), (0, [["7"], ["s"]]))

    def test_a_reprint_is_another_edition(self):
        old = c("ol_edition", "o", "কবিতা", ["খ"], "গ")
        old.year = 1966
        new = self.site("s", "কবিতা", "ol_edition:o", "9789840761388", 2012)
        self.assertEqual(self.run_attach(old, new)[0], 0)
        old.year = None
        self.assertEqual(self.run_attach(old, new)[0], 1)
        old.isbns = ["9789845063579"]
        self.assertEqual(self.run_attach(old, new)[0], 0)

    def test_two_people_one_title_one_house(self):
        other = c("rokomari", "7", "নির্বাচিত কবিতা", ["শামসুর রাহমান"], "গ")
        mine = self.site("site:x:1", "নির্বাচিত কবিতা")
        mine.authors = ["নির্মলেন্দু গুণ"]
        self.assertEqual(self.run_attach(other, mine)[0], 0)

    def test_translator_given_as_author_is_set_right(self):
        shop = c("rokomari", "7", "রুমির কবিতা", ["আনোয়ার হোসেইন মঞ্জু"], "গ")
        mine = self.site("site:x:1", "রুমির কবিতা")
        mine.authors, mine.translators, mine.joins = ["জালালুদ্দীন রুমি"], ["আনোয়ার হোসাইন মঞ্জু"], "rokomari:7"
        self.assertEqual(self.run_attach(shop, mine)[0], 1)
        self.assertEqual((shop.authors, shop.translators), ([], ["আনোয়ার হোসেইন মঞ্জু"]))

    def test_checked_credits_replace_ours(self):
        shop = c("rokomari", "7", "সাহসী মানুষের গল্প", ["জোহরা বেগম"], "গ")
        mine = self.site("site:x:1", "সাহসী মানুষের গল্প")
        mine.authors, mine.joins, mine.credits = ["আতা সরকার"], "rokomari:7", "publisher"
        self.assertEqual(self.run_attach(shop, mine)[0], 1)
        self.assertEqual(shop.authors, ["আতা সরকার"])

    def test_not_another_house(self):
        other = c("rokomari", "7", "কবিতা", ["খ"], "ঘ")
        self.assertEqual(self.run_attach(other, self.site("site:x:1", "কবিতা"))[0], 0)
        self.assertEqual(self.run_attach(c("rokomari", "7", "কবিতা", ["খ"], "গ"), self.site("site:x:1", "কবিতা"))[0], 1)

    def test_cover_only_from_the_publisher(self):
        d = {"kind": "work", "basis": "list", "url": "https://x", "title": "ক", "authors": ["খ"], "cover": "https://x/y.jpg"}
        self.assertTrue(purok.problems(d))
        self.assertEqual(purok.problems({**d, "basis": "source"}), [])


class Blanks(unittest.TestCase):
    def two(self, ours, shop):
        a, b = c("nanl", "1", "পেদ্রো পারামো"), c("purok", "site:mowla:1", "পেদ্রো পারামো")
        for k, v in ours.items():
            setattr(a, k, v)
        for k, v in shop.items():
            setattr(b, k, v)
        purok.set_credits_right([a, b])
        return a, b

    def test_a_shop_never_changes_who_did_what(self):
        _, b = self.two({"authors": ["Juan Rulfo"]}, {"authors": ["লায়লা ফারজানা"]})
        self.assertEqual(b.authors, [])
        a, b = self.two({"editors": ["মতিউর রহমান"]}, {"authors": ["মতিউর রহমান"]})
        self.assertEqual((b.authors, a.editors), ([], ["মতিউর রহমান"]))
        _, b = self.two({"translators": ["জিয়া হাশান"]}, {"authors": ["হারুকি মুরাকামি"]})
        self.assertEqual(b.authors, ["হারুকি মুরাকামি"])

    def test_editions_joined_by_isbn_before_get_the_same_care(self):
        a, b = c("nanl", "1", "পেদ্রো পারামো"), c("purok", "site:mowla:1", "পেদ্রো পারামো")
        a.authors, a.translators, b.authors = ["হুয়ান রুলফো"], ["লায়লা ফারজানা"], ["লায়লা ফারজানা"]
        purok.attach([[0, 1]], [a, b], None, None)
        self.assertEqual((a.authors, a.translators, b.authors), (["হুয়ান রুলফো"], ["লায়লা ফারজানা"], []))

    def test_the_same_person_in_the_other_script_stays(self):
        for ours, shop in (("Manish Roy", "মণীশ রায়"), ("Sadek Sarwar", "সাদেক সরওয়ার"), ("Ashique Mustafa", "আশিক মুস্তাফা"),
                           ("Omar Suleiman", "ওমর সুলেইমান")):
            _, b = self.two({"authors": [ours]}, {"authors": [shop]})
            self.assertEqual(b.authors, [shop], ours)
        _, b = self.two({"translators": ["Badiuddin Nazir"]}, {"authors": ["বদিউদ্দিন নাজির"]})
        self.assertEqual(b.authors, [])

    def test_a_page_that_names_both_still_corrects_ours(self):
        a, b = self.two({"authors": ["আবুল বাসার"]}, {"authors": ["কার্লো রোভেল্লি"], "translators": ["আবুল বাসার"]})
        self.assertEqual((a.authors, a.translators, b.authors), ([], ["আবুল বাসার"], ["কার্লো রোভেল্লি"]))


class Names(unittest.TestCase):
    def test_a_shop_page_is_no_evidence_that_two_names_are_one(self):
        from boio_catalog.build import DSU, link_alike, one_name_edges, shop_edges
        self.assertEqual(one_name_edges([("nanl", "n:marquez"), ("purok", "n:কবীর চৌধুরী")]), [])
        self.assertEqual(shop_edges([("nanl", "n:marquez"), ("purok", "n:কবীর চৌধুরী")]), {("n:marquez", "n:কবীর চৌধুরী")})
        d = DSU()
        link_alike(d, {("n:marquez", "n:কবীর"), ("n:kabir", "n:কবীর")}, lambda a, b: a == "n:kabir", {"n:কবীর"})
        self.assertEqual((d.find("n:kabir") == d.find("n:কবীর"), d.find("n:marquez") == d.find("n:কবীর")), (True, False))
        d = DSU()
        link_alike(d, {("n:a", "n:b"), ("n:a", "n:shop"), ("n:b", "n:shop")}, lambda a, b: True, {"n:a", "n:b"})
        self.assertNotEqual(d.find("n:a"), d.find("n:b"))
        self.assertIn(d.find("n:shop"), (d.find("n:a"), d.find("n:b")))
        self.assertEqual(one_name_edges([("nanl", "n:kabir"), ("rokomari", "n:কবীর"), ("rokomari", "n:x")]), [("n:kabir", "n:কবীর")])


if __name__ == "__main__":
    unittest.main()
