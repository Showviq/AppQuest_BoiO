"""Author profiles (boio_catalog/enrich.py, sources/wikiprofile.py): award list parsing, photo
licences and thumbnails, living-person rule, the facts box. Pure (no DB, no network).

    .venv/Scripts/python tests/test_enrich.py      (or: python -m unittest discover -s tests)
"""
from __future__ import annotations

import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from boio_catalog import enrich as E  # noqa: E402
from boio_catalog.sources.wikiprofile import parse_award_page  # noqa: E402


class Awards(unittest.TestCase):
    def test_headings_lists_tables(self):
        text = """intro mentioning 1958 and [[ABP Group]]
== 1980 ==
# [[Dilwar Khan]] (poetry)
# {{ill|Humayun Kadir|bn|হুমায়ুন কাদির}} (short story)
==1985==
None
*1971 – [[Satyajit Ray]], [[Santosh Kumar Ghosh]]<ref>{{cite web|title=[[Not A Winner]]}}</ref>
*.......[[Samaresh Basu]] (memorial)
{| class="wikitable"
|-
|rowspan="2"|1950
|[[Satinath Bhaduri]]
|''[[Jagari]]'' (Novel)
|-
|[[Niharranjan Ray]]
|-
| 1955
| [[File:X.jpg|90px]]
| [[Rajsekhar Bose|Parashuram]]
|}"""
        got = parse_award_page(text)
        assert (1980, "Dilwar Khan") in got
        assert not any(t == "Humayun Kadir" for _, t in got)          # unlinked: never matched by name
        assert (1971, "Satyajit Ray") in got and (1971, "Santosh Kumar Ghosh") in got
        assert (1971, "Samaresh Basu") in got
        assert not any(t == "Not A Winner" for _, t in got)            # inside a <ref>
        assert (1950, "Satinath Bhaduri") in got and (1950, "Niharranjan Ray") in got
        assert (1955, "Rajsekhar Bose") in got
        assert not any(t.startswith("File:") for _, t in got)
        assert not any(t == "ABP Group" for _, t in got)               # before any year


class Photos(unittest.TestCase):
    def test_licences(self):
        pd = {"images": [{"url": "https://upload.wikimedia.org/wikipedia/commons/a/ab/X.jpg", "license": "Public domain",
                          "free": True}]}
        by = {"images": [{"url": "https://upload.wikimedia.org/wikipedia/commons/a/ab/X.jpg", "license": "CC BY-SA 4.0",
                          "free": True}]}
        nf = {"images": [{"url": "https://upload.wikimedia.org/wikipedia/commons/a/ab/X.jpg", "license": "Fair use",
                          "free": False}]}
        assert E.photo_of(pd)[0] == 2
        assert E.photo_of(by)[0] == 3
        assert E.photo_of(nf) is None
        assert E.photo_of(pd)[1]["url"].endswith("/thumb/a/ab/X.jpg/330px-X.jpg")

    def test_thumb_other_types(self):
        u = "https://upload.wikimedia.org/wikipedia/commons/a/ab/X.svg"
        assert E.thumb(u) == u
        t = "https://upload.wikimedia.org/wikipedia/commons/a/ab/X.tif"
        assert E.thumb(t).endswith("/thumb/a/ab/X.tif/lossy-page1-330px-X.tif.jpg")   # no browser shows a TIFF


class Living(unittest.TestCase):
    def test_living(self):
        assert E.is_living({"born": {"year": 1948}})
        assert not E.is_living({"born": {"year": 1948}, "died": {"year": 2012}})
        assert not E.is_living({"born": {"year": 1861}})
        assert E.is_living({})
        assert not E.is_living({}, died_elsewhere=True)   # Plato: BCE dates dropped from the profile
        assert not E.is_living({"born": {"year": 1964}}, died_elsewhere=True)

    def test_intro_death_year(self):
        # recent deaths Wikidata lacks (আমীরুল ইসলাম, রতনতনু ঘোষ, খন্দকার মাহমুদুল হাসান)
        assert E.intro_death_year("আমীরুল ইসলাম (জন্ম ৭ এপ্রিল ১৯৬৪,ঢাকা — ১১ সেপ্টেম্বর ২০২৬) বাংলাদেশের একজন শিশুসাহিত্যিক।") == 2026
        assert E.intro_death_year("রতনতনু ঘোষ (৩১ ডিসেম্বর ১৯৬৪ - ৩ সেপ্টেম্বর, ২০১৬) ছিলেন একজন কবি।") == 2016
        assert E.intro_death_year("টম ক্ল্যানসি (ইংরেজি: Tom Clancy, Jr.) (এপ্রিল ১২ ১৯৪৭- ১ অক্টোবর ২০১৩) ছিলেন লেখক।") == 2013
        assert E.intro_death_year("Richard C. Dorf (December 27, 1933, in the Bronx – October 22, 2020) was a professor.") == 2020
        # the bracket closed before the death (আবু ইসহাক's bn lead)
        abu = ("আবু ইসহাক (জন্ম: ১ নভেম্বর, ১৯২৬ ইংরেজি; ১৫ কার্তিক, ১৩৩৩ বাংলা) তৎকালীন মাদারীপুর গ্রামে, "
               "মৃত্যু: ১৬ ফেব্রুয়ারি, ২০০৩, ঢাকায়); তিনি একজন বাংলাদেশী গ্রন্থকার।")
        assert E.intro_death_year(abu) == 2003
        assert not E.intro_says_living(abu)
        # no death: birth only, a term of office, someone else's death, a hyphenated award year
        assert E.intro_death_year("মোহিত কামাল (জন্ম ২ জানুয়ারি ১৯৬০) বাংলাদেশের একজন কথাসাহিত্যিক।") is None
        assert E.intro_death_year("Muhammad Nurul Huda is a Bangladeshi police officer who served during 2000–2001.") is None
        assert E.intro_death_year("এ পি জে আবদুল কালাম একজন ভারতীয় পরমাণু বিজ্ঞানী ছিলেন যিনি ভারতীয় প্রজাতন্ত্রের একাদশ রাষ্ট্রপতি (২০০২ - ২০০৭) ছিলেন।") is None
        assert E.intro_death_year("X (born 1950) is a writer. His father died in 1971.") is None
        assert E.intro_death_year("ক (জন্ম ১৯৬০; পুরস্কার-১৯৯০) একজন লেখক।") is None

    def test_death_elsewhere(self):
        assert E.death_elsewhere({"died": 347}, [])   # Plato: the author record keeps the unsigned year
        assert E.death_elsewhere(None, ["খন্দকার মাহমুদুল হাসান (২৫ আগস্ট ১৯৫৯ - ২৮ জানুয়ারি ২০২১) একজন শিশুসাহিত্যিক।"]).startswith("2021")
        assert E.death_elsewhere({"died": None}, ["মোহিত কামাল (জন্ম ২ জানুয়ারি ১৯৬০) একজন লেখক।", None]) is None

    def test_cross_check_disputed_death(self):
        born_only = {"bn": "মোহিত কামাল (জন্ম ২ জানুয়ারি ১৯৬০) বাংলাদেশের একজন কথাসাহিত্যিক।"}
        box = {"living": False, "born": {"year": 1960, "date": "1960-01-02"}, "died": {"year": 2020}}
        E.cross_check(box, born_only)
        assert box["living"] and box["living_uncertain"] and box["died"] is None
        # a death known only elsewhere (no 'died' in the box) is disputed the same way
        box = {"living": False, "born": {"year": 1960, "date": "1960-01-02"}}
        E.cross_check(box, born_only)
        assert box["living"] and box["living_uncertain"]
        # one intro's bracket closed early, the other gives the span: not disputed (আবু ইসহাক)
        box = {"living": False, "born": {"year": 1926}, "died": {"year": 2003}}
        E.cross_check(box, {"bn": "আবু ইসহাক (জন্ম: ১ নভেম্বর, ১৯২৬ ইংরেজি; ১৫ কার্তিক) গ্রামে, মৃত্যু: ১৬ ফেব্রুয়ারি, ২০০৩); তিনি লেখক।",
                            "en": "Abu Ishaque (1 November 1926 – 16 February 2003) was a Bangladeshi novelist."})
        assert box["living"] is False and box["died"] == {"year": 2003}


class RowShown(unittest.TestCase):
    def test_a_lost_wikidata_link_hides_what_rested_on_it(self):
        self.assertTrue(E.row_shown("a", "facts", {"a"}, set()))
        for field in ("facts", "photo", "bio"):
            self.assertFalse(E.row_shown("a", field, set(), set()))

    def test_a_bio_from_the_publishers_page_needs_no_link(self):
        self.assertTrue(E.row_shown("a", "bio", set(), {"a"}))
        for field in ("facts", "photo"):
            self.assertFalse(E.row_shown("a", field, set(), {"a"}))


if __name__ == "__main__":
    unittest.main()
