"""Collections, volumes and series (series.py, docs/catalog/series.md "Collections, volumes and series").
Plain asserts:

    .venv/Scripts/python tests/test_series.py      (or: python -m unittest discover -s tests)
"""
from __future__ import annotations

import os
import sys
import unittest
from collections import Counter

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from boio_catalog.series import (WIKI_SERIES, _SERIES_COLL, edition_info, name_fold, pick_anchor, parse_title, numbered_once, own_list, parse_wiki_list, sanskrit_ordinal,  # noqa: E402
                                 series_tag_base, wiki_clean, wikitables)

# title → (kind, marker, series name or base (matching form), position text)
TITLES = [
    # numbers that are not a place in a series
    ("কম্পিউটার বিচিত্রা - আগস্ট ‘ ১২", ("single", None, None, None)),
    ("বাজারজাতকরণ ব্যবস্থাপনা - বিবিএস অনার্স (পার্ট-৪)", ("single", None, None, None)),
    ("জাপান কাহিনি (৮ খণ্ড একত্রে রকমারি কালেকশন)", ("collection", None, None, None)),
    ("Encyclopaedia of Educational Research (Set of 5 Vols.)", ("collection", None, None, None)),
    ("মাসুদ রানা ৩৯২ ও ৩৯৯ : ব্ল্যাকমেইলার ও বিপদে সোহানা", ("collection", "lead", "মাসুদ রানা", "৩৯২, ৩৯৯")),
    ("তিন গোয়েন্দা ভলিউম ১২", ("part", "vol", "তিন গোযেন্দা", "ভলিউম ১২")),   # a collection only once a list says so
    ("তিন গোয়েন্দা ভলিউম - ১৪০/২", ("part", "vol", "তিন গোযেন্দা", "ভলিউম ১৪০/২")),
    ("তিন গোয়েন্দা (ভলিউম ১৪৫)", ("part", "vol", "তিন গোযেন্দা", "ভলিউম ১৪৫")),
    ("শ্রীকান্ত (১ম পর্ব)", ("part", "part", "শ্রীকান্ত", "১ম পর্ব")),
    ("শ্রীকান্ত (চতুর্থ পর্ব)", ("part", "part", "শ্রীকান্ত", "৪র্থ পর্ব")),
    ("রবীন্দ্র রচনাবলী - ২৩তম খণ্ড", ("collection", "part", "রবীন্দ্র রচনাবলী", "২৩তম খণ্ড")),
    ("হিমু সমগ্র ২য় খণ্ড", ("collection", "part", "হিমু সমগ্র", "২য় খণ্ড")),
    ("হিমু সমগ্র (১ম ও ২য় খণ্ড) (রকমারি কালেকশন)", ("collection", "part", "হিমু সমগ্র", "১ম–২য় খণ্ড")),
    ("মাসুদ রানা ৪৫২ : কালো কুয়াশা", ("single", "lead", "মাসুদ রানা", "৪৫২")),
    ("মাসুদ রানা ১০১ ও ১০২: স্বর্গরাজ্য - ১ম ও ২য় খন্ড", ("collection", "lead", "মাসুদ রানা", "১০১–১০২")),
    ("মাসুদ রানা : মায়া মন্দির ৪৫১", ("single", "trail", "মাসুদ রানা", "৪৫১")),
    ("গ্যাংটাকে গন্ডগোল ( ফেলুদা সিরিজ ৫ )", ("single", "series", "ফেলুদা", "৫")),
    ("ছিন্নমস্তার অভিশাপ (ফেলুদা উপন্যাস ১১)", ("single", "series", "ফেলুদা", "১১")),
    ("ফেলুদা সমগ্র-২", ("collection", "trail", "ফেলুদা সমগ্র", "২")),
    ("মিসির আলি অমনিবাস-১", ("collection", "trail", "মিসির আলি অমনিবাস", "১")),
    ("Harry Potter and the Chamber of Secrets (1998) (Series -2)", ("single", "series", "harry potter and the chamber of secrets", "2")),
    ("The Lord of the Rings Part II", ("part", "part", "the lord of the rings", "Part 2")),
    # Sanskrit ordinals; the parenthetical repeat of the number is not part of the name
    ("রবীন্দ্রনাথের স্বরবিতান-ঊনচত্বারিংশ খণ্ড (৩৯তম খণ্ড)", ("part", "part", "রবীন্দ্রনাথের স্বরবিতান", "৩৯তম খণ্ড")),
    ("রবীন্দ্রনাথের স্বরবিতান-একপঞ্চাশত্তম (৫১তম খন্ড)", ("part", "part", "রবীন্দ্রনাথের স্বরবিতান", "৫১তম খণ্ড")),
    ("রবীন্দ্রনাথের স্বরবিতান - চতুর্থ খণ্ড", ("part", "part", "রবীন্দ্রনাথের স্বরবিতান", "৪র্থ খণ্ড")),
    ("তাফসীর ইব্‌ন কাসীর - পঞ্চদশ খণ্ড", ("part", "part", "তাফসীর ইব্ন কাসীর", "১৫তম খণ্ড")),
    ("স্বরবিতান (১-১৯ খণ্ড)", ("collection", "part", "স্বরবিতান", "১ম–১৯তম খণ্ড")),
    ("স্বরবিতান (প্রথম খন্ড) - ১-৫ খন্ড একত্রে", ("collection", "part", "স্বরবিতান", "১ম–৫ম খণ্ড")),
    ("স্বরবিতান(১-৬৬ পর্যন্ত আলাদা খণ্ড একত্রে)", ("collection", "part", "স্বরবিতান", "১ম–৬৬তম খণ্ড")),
    ("তাসের দেশ (স্বরলিপি - সহ) - স্বরবিতান ১২", ("single", "trail", "তাসের দেশ (স্বরলিপি - সহ) - স্বরবিতান", "১২")),
    # volume spellings; a count of volumes; বিভাগ is not ভাগ
    ("তিন গোয়েন্দা ভলিয়ম ১৫১", ("part", "vol", "তিন গোযেন্দা", "ভলিউম ১৫১")),
    ("বঙ্গানুবাদ বেহেশতী জেওর (২ ভলিউম)", ("single", None, None, None)),
    ("সুনানু আবি দাউদ - হাদীস বিভাগ ১ম পত্র (পরীক্ষা ২০২২)", ("single", None, None, None)),
    ("শক্তি চট্টোপাধ্যায়-এর গদ্যসংগ্রহ ১ম খন্ড", ("collection", "part", "শক্তি চট্টোপাধ্যায-এর গদ্যসংগ্রহ", "১ম খণ্ড")),
]
SINGLE = ["পথের পাঁচালী", "সমগ্র বাংলাদেশ", "আলকাউসার ভলিউম ২০১০", "ক্লাস সেভেন ১৯৭১", "হিমু"]
COLLECTION = ["হিমু সমগ্র", "ফেলুদা সমগ্র (১ ও ২ একত্রে)(বক্স সেট)", "রবীন্দ্র রচনাবলী", "Harry Potter 1–3 Box Set",
              "শ্রেষ্ঠ গল্প", "মিসির আলি সিরিজের ১৫টি বই (রকমারি কালেকশন)"]

TG = """{| class="wikitable"
|-
! ভলিউম নং !! বইয়ের শিরোনাম !! লেখক !! সাব সিরিজ!! প্রথম প্রকাশ
|-
| rowspan="3" |১/১
|তিন গোয়েন্দা
| rowspan="3" |রকিব হাসান
|তিন গোয়েন্দা ০০১
|১৯৮৫
|-
|কঙ্কাল দ্বীপ
|তিন গোয়েন্দা ০০২
|১৯৮৫
|-
|রূপালী মাকড়সা
|তিন গোয়েন্দা ০০৩
|১৯৮৫
|-
| rowspan="2" |৮০
|মুখোশ পরা মানুষ
|শামসুদ্দীন নওয়াব
|তিন গোয়েন্দা ১৮৭
|
|-
|অদৃশ্য রশ্মি
|রকিব হাসান
|গোয়েন্দা রাজু ১৩
|
|-
| rowspan="2" |৯৪
|হিমপিশাচের কবলে
|শামসুদ্দীন নওয়াব
|তিন গোয়েন্দা ২১৩.১
|
|-
|গোপন ডায়েরি
|শামসুদ্দীন নওয়াব
|তিন গোয়েন্দা ২১৩.২
|
|}"""

MR = """=== বইয়ের তালিকা ===
# ধ্বংস-পাহাড় (মৌলিক রচনা): এক প্রতিভাবান বিজ্ঞানী
# সাগর সঙ্গম (প্রথম খণ্ড) (জেমস বন্ড সিরিজের "মুনরেকার" এর ছায়া অবলম্বনে)। কাহিনী সংক্ষেপঃ তাসের টেবিলে
## বিপদে সোহানা কাহিনী সংক্ষেপ: নড়বড়ে
# সাগর সঙ্গম (দ্বিতীয় খণ্ড)। কাহিনী সংক্ষেপঃ ঐ
"""

FELUDA = """{| class="wikitable"
|-
!গল্প/উপন্যাস
! প্রথম প্রকাশ
! গ্রন্থভুক্তি
|-
| ''[[ফেলুদার গোয়েন্দাগিরি]]'' (গল্প)
| ''[[সন্দেশ (বাংলা পত্রিকা)|সন্দেশ]]'', ১৯৬৫-৬৬
| ''[[এক ডজন গপ্‌পো]]'', ১৯৭০<br />''পাহাড়ে ফেলুদা'', ১৯৯৬<ref name="A">{{বই উদ্ধৃতি|শিরোনাম=পাহাড়ে ফেলুদা}}</ref>
|-
| ''[[বাদশাহী আংটি (বই)|বাদশাহী আংটি]]'' (উপন্যাস)
| সন্দেশ, ১৯৬৬-৬৭
| ''বাদশাহী আংটি'', ১৯৬৯<br />''পাহাড়ে ফেলুদা'', ১৯৯৬
|}"""


class Anchor(unittest.TestCase):
    """The person or publisher in a title series' id (t:<title>|<anchor>)."""

    def test_the_one_that_named_it_before_stays(self):
        self.assertEqual(pick_anchor(Counter({"b": 5, "a": 1}), {"a": 1}.get), "a")
        self.assertEqual(pick_anchor(Counter({"b": 5, "a": 1}), {"a": 2, "b": 1}.get), "b")   # the oldest id

    def test_a_new_series_takes_the_commonest_then_the_text(self):
        self.assertEqual(pick_anchor(Counter({"b": 2, "a": 1}), {}.get), "b")
        self.assertEqual(pick_anchor(Counter({"b": 1, "a": 1}), {}.get), "a")


class SeriesTest(unittest.TestCase):
    def test_titles(self):
        for title, (kind, marker, name, pos) in TITLES:
            i = parse_title(title)
            self.assertEqual((i.kind, i.marker, i.series or i.base, i.position), (kind, marker, name, pos), title)

    def test_number_from_an_edition(self):
        key = lambda t: t.lower().replace("the ", "")
        none = parse_title("রত্ন দ্বীপ")
        i, src = edition_info("রত্ন দ্বীপ", none, ["সাইমুম সিরিজ ৫৮ : রত্ন দ্বীপ"], key)
        self.assertEqual((i.series, i.vol_key), ("সাইমুম সিরিজ", "58"))
        self.assertEqual(src, "সাইমুম সিরিজ ৫৮ : রত্ন দ্বীপ")
        for ts in (["The 1-Page Marketing Plan"], ["সাইমুম সিরিজ ৫৮ : রত্ন দ্বীপ", "সাইমুম সিরিজ ৫৯ : রত্ন দ্বীপ"], ["সাইমুম সিরিজ ৫৮ : অন্য বই"]):
            self.assertIs(edition_info("রত্ন দ্বীপ", none, ts, key)[0], none)
        self.assertEqual(parse_title("সাইমুম সিরিজ-১২: কর্ডোভার অশ্রু").vol_key, "12")

    def test_single_and_collection(self):
        for t in SINGLE:
            self.assertEqual(parse_title(t).kind, "single", t)
        for t in COLLECTION:
            self.assertEqual(parse_title(t).kind, "collection", t)

    def test_never_contents_from_title(self):
        # a title listing books does not make contents: parse_title has no contents at all
        i = parse_title("তিন গোয়েন্দা ভলিউম - ৬৩ (ড্রাকুলার রক্ত, সরাইখানায় ষড়যন্ত্র, হানাবাড়িতে তিন গোয়েন্দা)")
        self.assertFalse(hasattr(i, "contents"))
        self.assertEqual(i.vol_key, "63")

    def test_wikitable_rowspan(self):
        rows = wikitables(TG)[0]
        self.assertEqual(len(rows), 7)
        self.assertEqual([wiki_clean(c) for c in rows[1][:3]], ["১/১", "কঙ্কাল দ্বীপ", "রকিব হাসান"])
        self.assertEqual(wiki_clean(rows[4][0]), "৮০")

    def test_every_series_list_has_the_same_shape(self):
        page = parse_wiki_list("tin_goyenda", TG)
        for key, cfg in WIKI_SERIES.items():
            if cfg.get("books"):
                pl = own_list(cfg)
                self.assertEqual(set(pl), set(page), key)
                numbers = numbered_once(pl)   # a list without numbers gives none
                self.assertEqual(bool(numbers), not cfg.get("unnumbered"), key)

    def test_tin_goyenda_list(self):
        pl = parse_wiki_list("tin_goyenda", TG)
        self.assertEqual([t for t, _ in pl["volumes"]["1/1"]], ["তিন গোয়েন্দা", "কঙ্কাল দ্বীপ", "রূপালী মাকড়সা"])
        self.assertEqual(pl["volumes"]["80"][1], ("অদৃশ্য রশ্মি", "রকিব হাসান"))
        # books of the তিন গোয়েন্দা sub-series only (not গোয়েন্দা রাজু)
        self.assertEqual([(m[1], m[2]) for m in pl["members"]],
                         [(1.0, "তিন গোয়েন্দা"), (2.0, "কঙ্কাল দ্বীপ"), (3.0, "রূপালী মাকড়সা"), (187.0, "মুখোশ পরা মানুষ")])
        # "২১৩.১" and "২১৩.২": one book of two stories
        self.assertEqual(pl["doubles"], {213: [("হিমপিশাচের কবলে", "শামসুদ্দীন নওয়াব"), ("গোপন ডায়েরি", "শামসুদ্দীন নওয়াব")]})
        i = parse_title("তিন গোয়েন্দা ২১৩ : হিমপিশাচের কবলে, গোপন ডায়েরি")
        self.assertEqual((i.kind, i.vol_key, i.multi), ("single", "213", False))

    def test_masud_rana_list(self):
        pl = parse_wiki_list("masud_rana", MR)
        self.assertEqual([(m[0], m[2]) for m in pl["members"]],
                         [("১", "ধ্বংস-পাহাড়"), ("২", "সাগর সঙ্গম (প্রথম খণ্ড)"), ("৩", "সাগর সঙ্গম (দ্বিতীয় খণ্ড)")])

    def test_feluda_list(self):
        pl = parse_wiki_list("feluda", FELUDA)
        self.assertEqual([m[2] for m in pl["members"]], ["ফেলুদার গোয়েন্দাগিরি", "বাদশাহী আংটি"])
        self.assertEqual([t for t, _ in pl["collections"]["পাহাড়ে ফেলুদা"]], ["ফেলুদার গোয়েন্দাগিরি", "বাদশাহী আংটি"])

    def test_sanskrit_ordinals(self):
        cases = {"একাদশ": 11, "ত্রয়োদশ": 13, "ষোড়শ": 16, "অষ্টাদশ": 18, "ঊনবিংশ": 19, "বিংশ": 20, "একবিংশ": 21,
                 "ষড়বিংশ": 26, "অষ্টাবিংশ": 28, "দ্বাত্রিংশ": 32, "ষট্‌ত্রিংশ": 36, "ঊনচত্বারিংশ": 39,
                 "চত্বারিংশ": 40, "ত্রয়শ্চত্বারিংশ": 43, "চতুশ্চত্বারিংশ": 44, "ষটচত্বারিংশ": 46,
                 "একপঞ্চাশত্তম": 51, "অষ্টপঞ্চাশত্তম": 58, "ঊনষষ্টিতম": 59, "ষষ্টিতম": 60, "ত্রিষষ্টিতম": 63}
        for w, n in cases.items():
            self.assertEqual(sanskrit_ordinal(w), n, w)
        for w in ("দশ", "বাংলাদেশ", "শতাব্দী", "সংশ"):
            self.assertIsNone(sanskrit_ordinal(w), w)
        # "একবিংশ শতাব্দী" (21st century) is not a volume
        self.assertEqual(parse_title("একবিংশ শতাব্দীর বাংলাদেশ").marker, None)

    def test_series_collections(self):
        # "<series> সমগ্র / অমনিবাস" names its base series
        for t, core, cw in [("মিসির আলি অমনিবাস", "মিসির আলি", "অমনিবাস"), ("হিমু সমগ্র", "হিমু", "সমগ্র"),
                            ("শার্লক হোমস সমগ্র (সটীক সংস্করণ)", "শার্লক হোমস", "সমগ্র"),
                            ("শার্লকহোমস্ রচনা সমগ্র", "শার্লকহোমস্", "রচনা সমগ্র")]:
            m = _SERIES_COLL.match(t)
            self.assertEqual((m.group("core"), m.group("cw")), (core, cw), t)

    def test_series_tag_base(self):
        self.assertEqual(series_tag_base("গ্যাংটকে গন্ডগোল ( ফেলুদা সিরিজ ৫ )"), "গ্যাংটকে গন্ডগোল")
        self.assertEqual(series_tag_base("মাসুদ রানা ৪৫২ : কালো কুয়াশা"), "কালো কুযাশা")
        for t in ("Harry Potter and the Chamber of Secrets (1998) (Series -2)", "মাসুদ রানা ১০১ ও ১০২: স্বর্গরাজ্য",
                  "Goosebumps 3: Monster Blood", "হিমু সমগ্র", "শ্রীকান্ত (১ম পর্ব)"):
            self.assertIsNone(series_tag_base(t), t)

    def test_name_fold(self):
        self.assertEqual(name_fold("শামসুদ্দিন নওয়াব"), name_fold("শামসুদ্দীন নওয়াব"))
        self.assertNotEqual(name_fold("রকিব হাসান"), name_fold("শামসুদ্দীন নওয়াব"))
        self.assertEqual(name_fold("Satyajit  Ray"), name_fold("satyajit ray"))


class KeysBefore(unittest.TestCase):
    """A series keeps its links when the person who names it is merged into another."""

    def test_old_person(self):
        from boio_catalog.series import keys_before
        ids = {"t:x|a": 1, "t:x|c": 2, "t:y|a": 3, "t:z|c": 4, "t:z|b": 4, "wiki:q": 5}
        merged = [("a", "b"), ("b", "c")]
        self.assertEqual(keys_before(["t:x|c", "t:z|c"], ids, merged), {"t:x|c": ["t:x|a"], "t:z|c": ["t:z|b"]})
        # the old id still belongs to another live series: left alone
        self.assertEqual(keys_before(["t:x|c", "t:w|d"], {**ids, "t:w|d": 1}, merged), {})
        # the series is new under this name: it takes its old id back
        self.assertEqual(keys_before(["t:y|c"], ids, merged), {"t:y|c": ["t:y|a"]})


if __name__ == "__main__":
    unittest.main()
