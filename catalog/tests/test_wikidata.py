"""Wikidata enrichment: original language/title from a work record, author-name matching across
scripts, Commons licence check, ambiguity handling. Plain asserts, no network:

    .venv/Scripts/python tests/test_wikidata.py      (or: python -m unittest discover -s tests)
"""
from __future__ import annotations

import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from boio_catalog.build import WdNames, first_year, wd_names, wd_original  # noqa: E402
from boio_catalog.sources.wikidata import WorkMatcher, claim_ids, is_free, year_of  # noqa: E402


def tkey(s):  # stand-in for catalog.title_key: enough for these cases (spaces, ী/ি folded)
    return s.replace(" ", "").replace("ী", "ি").replace(".", "") if s else None


ALCHEMIST = {"labels": {"bn": "দি আলকেমিস্ট", "en": "The Alchemist", "pt": "O Alquimista"},
             "langs": ["pt"], "title": [{"text": "O Alquimista", "lang": "pt"}]}


class OriginalTest(unittest.TestCase):
    def test_p407_and_p1476(self):
        assert wd_original(ALCHEMIST, "দ্য আলকেমিস্ট") == ("O Alquimista", "pt")

    def test_label_when_no_p1476(self):
        d = {"labels": {"ru": "Преступление и наказание", "en": "Crime and Punishment"}, "langs": ["ru"]}
        assert wd_original(d, "ক্রাইম এন্ড পানিশমেন্ট") == ("Преступление и наказание", "ru")

    def test_bangla_work_keeps_display_title(self):
        d = {"labels": {"en": "Padma Nadir Majhi"}, "langs": ["bn"]}
        assert wd_original(d, "পদ্মানদীর মাঝি") == ("পদ্মানদীর মাঝি", "bn")

    def test_only_p1476(self):
        d = {"labels": {}, "langs": [], "title": [{"text": "Les Misérables", "lang": "fr"}]}
        assert wd_original(d, "লা মিজারেবল") == ("Les Misérables", "fr")

    def test_unknown_or_several(self):
        assert wd_original({"labels": {"en": "X"}}, "এক্স") is None
        assert wd_original({"langs": ["en", "fr"]}, "এক্স") is None


class NamesTest(unittest.TestCase):
    HEMINGWAY = {"labels": {"en": "Ernest Hemingway", "bn": "আর্নেস্ট হেমিংওয়ে"},
                 "aliases": {"en": ["Ernest Miller Hemingway"]}}
    DOSTOEVSKY = {"labels": {"en": "Fyodor Dostoevsky", "bn": "ফিওদোর দস্তয়েভস্কি", "ru": "Фёдор Достоевский"},
                  "native": ["Фёдор Миха́йлович Достое́вский"]}
    COELHO = {"labels": {"en": "Paulo Coelho", "bn": "পাওলো কোয়েলহো"}}

    def test_spellings(self):
        h = WdNames(wd_names(self.HEMINGWAY), tkey)
        for n in ("Ernest Hemingway", "ERNEST HEMINGWAY", "আর্নেস্ট হেমিংওয়ে", "অর্নেস্ট হেমিংওয়ে", "Earnest Hemingway"):
            assert h.match(n, tkey), n
        for n in ("Collins Hemingway", "আর্নেস্ট রাদারফোর্ড", "হুমায়ূন আহমেদ"):
            assert not h.match(n, tkey), n
        d = WdNames(wd_names(self.DOSTOEVSKY), tkey)
        for n in ("Fyodor Dostoyevsky", "ফিওদর দস্তয়েভস্কি", "ফিওদোর দস্তয়েভস্কি"):
            assert d.match(n, tkey), n
        c = WdNames(wd_names(self.COELHO), tkey)
        assert c.match("পাওলো কোয়েলহো", tkey) and c.match("Paulo Coelho", tkey)
        assert not c.match("পাওলো কোয়েলো", tkey)   # phonetic key too short to trust alone
        assert not c.match("পাওলো ফ্রেইরি", tkey)

    def test_wd_names(self):
        assert "Фёдор Миха́йлович Достое́вский" in wd_names(self.DOSTOEVSKY)
        assert "Ernest Miller Hemingway" in wd_names(self.HEMINGWAY)


class SourceTest(unittest.TestCase):
    def test_free(self):
        assert is_free("Public domain") and is_free("CC BY-SA 4.0") and is_free("CC0") and is_free("PD-US")
        assert is_free(None, "False")
        assert not is_free("Fair use") and not is_free(None)

    def test_year(self):
        assert year_of("+1988-00-00T00:00:00Z") == 1988 and year_of("+1866-01-01T00:00:00Z") == 1866
        assert year_of(None) is None

    def test_claims(self):
        e = {"claims": {"P629": [{"mainsnak": {"snaktype": "value", "datavalue": {"value": {"id": "Q1"}}}},
                                 {"mainsnak": {"snaktype": "somevalue"}},
                                 {"rank": "deprecated", "mainsnak": {"snaktype": "value",
                                                                     "datavalue": {"value": {"id": "Q2"}}}}]}}
        assert claim_ids(e, "P629") == ["Q1"] and claim_ids(e, "P50") == []

    def test_pick(self):
        m = WorkMatcher.__new__(WorkMatcher)
        hi = lambda q: {"qid": q, "confidence": "high", "reason": "r", "via": None}  # noqa: E731
        med = {"qid": "Q9", "confidence": "medium", "reason": "r", "via": None}
        assert m.pick([]) is None
        assert m.pick([hi("Q1"), med])["qid"] == "Q1"
        assert m.pick([hi("Q1"), hi("Q1")])["qid"] == "Q1"
        amb = m.pick([hi("Q1"), hi("Q2")])
        assert amb["qid"] is None and amb["ambiguous"] == ["Q1", "Q2"]


class FirstYearTest(unittest.TestCase):
    Y = {"year": 1917, "precision": 9, "calendar": "gregorian"}

    def test_earlier_wikidata_wins(self):
        from collections import Counter
        st: Counter = Counter()
        assert first_year([1992, 2005], self.Y, st) == 1917   # Devdas: the 1992 edition is not the first
        assert first_year([], self.Y) == 1917
        assert st["first year from wikidata"] == 1

    def test_editions_kept(self):
        from collections import Counter
        st: Counter = Counter()
        later = {"year": 1974, "precision": 9, "calendar": "gregorian"}
        assert first_year([1970, 2009], later, st) == 1970   # হাজার চুরাশির মা: later on Wikidata, left alone
        assert st["first year: wikidata later than an edition (kept)"] == 1
        assert first_year([1992], {"year": 1900, "precision": 7, "calendar": "gregorian"}) == 1992   # century only
        assert first_year([1992], {"year": 1600, "precision": 9, "calendar": "julian"}) == 1992
        assert first_year([1992], None) == 1992 and first_year([], None) is None


if __name__ == "__main__":
    for cls in (OriginalTest, NamesTest, SourceTest, FirstYearTest):
        t = cls()
        for name in dir(t):
            if name.startswith("test_"):
                getattr(t, name)()
    print("ok")
