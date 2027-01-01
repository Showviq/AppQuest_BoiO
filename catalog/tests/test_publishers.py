"""Publishers (boio_catalog/publishers.py; docs/catalog/publishers.md "Publishers"): name cleanup, strict name
match, merge planning, per-edition self-published status, kind and country.
In-memory fixtures, plain asserts, no database:

    .venv/Scripts/python tests/test_publishers.py      (or: python -m unittest discover -s tests)
"""
from __future__ import annotations

import os
import sys
import unittest
from collections import Counter
from types import SimpleNamespace as NS

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from boio_catalog import publishers as P  # noqa: E402
from boio_catalog.build import RegistrantBlocks  # noqa: E402


class ParseName(unittest.TestCase):
    def test_distributor(self):
        p = P.parse_name("Gaṅgotrī Prakāśanī : paribeśaka De Buka Sṭora")
        assert (p.name, p.distributor) == ("Gaṅgotrī Prakāśanī", "De Buka Sṭora")
        p = P.parse_name("Aperā; paribeśaka Naba Grantha Kuṭira")
        assert (p.name, p.distributor) == ("Aperā", "Naba Grantha Kuṭira")
        p = P.parse_name("Paribeśaka Nātha Brādārsa")          # a distributor alone
        assert (p.name, p.distributor) == (None, "Nātha Brādārsa")
        p = P.parse_name("[Distributors], Rubi Enterprise")
        assert (p.name, p.distributor) == (None, "Rubi Enterprise")

    def test_company_names_are_not_split(self):
        for n in ("CBS Publishers and Distributors (India)", "Paribeśa Adhidaptara", "Navyug Publishers & Distributors"):
            assert P.parse_name(n).distributor is None, n

    def test_tags(self):
        p = P.parse_name("দে’জ পাবলিশিং (ভারত)")
        assert (p.name, p.country) == ("দে’জ পাবলিশিং", "IN")
        p = P.parse_name("Pearson (India)")
        assert (p.name, p.country) == ("Pearson", "IN")
        p = P.parse_name("শব্দশিল্প প্রকাশন (চট্টগ্রাম)")
        assert (p.name, p.city, p.country) == ("শব্দশিল্প প্রকাশন", "Chattogram", "BD")
        # acronyms and disambiguators stay in the name
        assert P.parse_name("দি ইউনিভার্সিটি প্রেস লিমিটেড(ইউ পি এল)").name == "দি ইউনিভার্সিটি প্রেস লিমিটেড(ইউ পি এল)"
        assert P.parse_name("কাঠপেন্সিল (ফকিরাপুল)").name == "কাঠপেন্সিল (ফকিরাপুল)"

    def test_place(self):
        assert P.place("Kalikātā") == ("Kolkata", "IN")
        assert P.place("[Ḍhākā]") == ("Dhaka", "BD")
        assert P.place("Dhaka, Bangladesh") == ("Dhaka", "BD")
        assert P.place("London") == (None, None)
        assert P.country_word("বাংলাদেশ") == "BD" and P.country_word("India") == "IN" and P.country_word("USA") == "other"


class NamesAlike(unittest.TestCase):
    def test_same_house(self):
        for a, b in (("অনন্যা", "Ananya"), ("Darikoma Prokashoni", "দাঁড়িকমা প্রকাশনী"), ("Bidyaprakash", "Bidya Prakash"),
                     ("Isalāmika Phāuṇḍeśana Bāṃlādeśa", "Isalāmika Phāuṇḍeśana Bāṃldeśa"), ("Kakoli", "কাকলী প্রকাশনী"),
                     ("পারিজাত প্রকাশনী", "Parijat")):
            assert P.names_alike(a, b), (a, b)

    def test_different_houses(self):
        for a, b in (("শব্দকোষ প্রকাশনী", "Shabdochash Prokash"), ("অনঘ প্রকাশন", "agamee prakashani"),
                     ("অন্বেষা প্রকাশন", "Ananya"), ("সালমান প্রকাশনী", "Solemania Book House"),
                     ("Bantam Books (India)", "Bantam press (India)"), ("Penguin U.K. (India)", "Penguin Books (India)"),
                     ("W B Saunders Co.", "Saunders Ltd"), ("দীপ প্রকাশন (ভারত)", "Deep Prokashon (Saudi Arabia)")):
            assert not P.names_alike(a, b), (a, b)


def cl(names, books=(), authors=(), isbns=(), country=None):
    return P.Cluster(names=Counter({n: 3 for n in names}), books=set(books), authors=set(authors), isbns=set(isbns), country=country)


class PlanMerges(unittest.TestCase):
    def test_cross_script_needs_a_shared_book_or_two_authors(self):
        cs = {"bn": cl(["কাকলী প্রকাশনী"], books=[("b1", "a1")], authors=["a1"]),
              "en": cl(["Kakoli"], books=[("b1", "a1")], authors=["a1"]),
              "en2": cl(["Kakoli Prokashoni"], books=[("b9", "a9")], authors=["a9"])}
        u, r, st = P.plan_merges(cs, lambda x: None)
        assert {(a, b) for a, b, _ in u} == {("en", "bn")}, u

    def test_two_bangla_names_go_to_review(self):
        cs = {"a": cl(["সময় প্রকাশন"], books=[("b1", "a1")], authors=["a1"]),
              "b": cl(["সময় প্রকাশনী"], books=[("b1", "a1")], authors=["a1"])}
        u, r, st = P.plan_merges(cs, lambda x: None)
        assert not u and len(r) == 1

    def test_countries_differ(self):
        cs = {"a": cl(["অক্ষর প্রকাশনী"], books=[("b1", "a1")], authors=["a1"], country="BD"),
              "b": cl(["Akshara Prakāśanī"], books=[("b1", "a1")], authors=["a1"], country="IN")}
        u, r, st = P.plan_merges(cs, lambda x: None)
        assert not u and st["refused: countries differ"] == 1

    def test_block(self):
        cs = {"big": cl(["দাঁড়িকমা প্রকাশনী"], isbns=["9789849000001"]),
              "small": cl(["Darikoma Prokashoni"], isbns=["9789849000002"])}
        u, r, st = P.plan_merges(cs, lambda x: "big")
        assert u == [("small", "big", "block")]

    def test_several_bangla_candidates(self):
        cs = {"en": cl(["Samay Prakashan"], books=[("b1", "a1")], authors=["a1"]),
              "a": cl(["সময় প্রকাশন"], books=[("b1", "a1")], authors=["a1"]),
              "b": cl(["সময় প্রকাশন (ভারত)"], books=[("b1", "a1")], authors=["a1"])}
        u, r, st = P.plan_merges(cs, lambda x: None)
        assert not [x for x in u if x[0] == "en"]


def rec(source, pub, isbn=None):
    return NS(source=source, publisher=pub, isbns=[isbn] if isbn else [])


class EditionStatus(unittest.TestCase):
    people = ["হাসান আজিজুল হক", "Hasan Azizul Huq"]

    def test_house(self):
        assert P.edition_publisher([rec("rokomari", "অন্যপ্রকাশ")], "অন্যপ্রকাশ", self.people, lambda x: None, None) == ("অন্যপ্রকাশ", {})

    def test_suspect_block(self):
        pub, ex = P.edition_publisher([rec("rokomari", "হাসান আজিজুল হক", "9789849000001")], "হাসান আজিজুল হক",
                                      self.people, lambda x: "Anyaprokash", None)
        assert pub == "Anyaprokash" and ex["publisher_status"] == "suspect_source_error"
        assert ex["publisher_source"] == "হাসান আজিজুল হক"

    def test_suspect_registry(self):
        pub, ex = P.edition_publisher([rec("rokomari", "হাসান আজিজুল হক", "9789849000001"), rec("nanl", "Ittadi", "9789849000001")],
                                      "হাসান আজিজুল হক", self.people, lambda x: None, None)
        assert pub == "Ittadi" and ex["publisher_status"] == "suspect_source_error"

    def test_confirmed(self):
        pub, ex = P.edition_publisher([rec("nanl", "Hasan Azizul Huq", "9789849000001")], "Hasan Azizul Huq",
                                      self.people, lambda x: None, None)
        assert ex["publisher_status"] == "confirmed_self"

    def test_likely_and_unknown(self):
        _, ex = P.edition_publisher([rec("rokomari", "হাসান আজিজুল হক", "9789843500001")], "হাসান আজিজুল হক",
                                    self.people, lambda x: None, None)
        assert ex["publisher_status"] == "likely_self"
        _, ex = P.edition_publisher([rec("ol_edition", "হাসান আজিজুল হক")], "হাসান আজিজুল হক", self.people, lambda x: None, None)
        assert ex["publisher_status"] == "unknown_self"

    def test_organisation_is_not_self_published(self):
        org = "Bangladesh Bureau of Statistics"
        assert P.edition_publisher([rec("nanl", org)], org, [org], lambda x: None, None) == (org, {})
        for org in ("ITN-BUET", "PIU-BARC NATP-2", "Microcredit Regulatory Authority"):
            assert P.edition_publisher([rec("nanl", org)], org, [org], lambda x: None, None) == (org, {})
        assert P.looks_personal("Abdul-Karim Khan")   # a hyphen alone is no acronym

    def test_inferred(self):
        pub, ex = P.edition_publisher([rec("ol_edition", None, "9789849000001")], None, [], lambda x: "UPL", None)
        assert pub == "UPL" and ex["publisher_status"] == "inferred_from_isbn_block"


class Blocks(unittest.TestCase):
    def test_never_below_the_registrant_element(self):
        # 978-984-55x: three-digit registrants. Only 559 is in the registry; 558 is someone else's.
        cands = [NS(source="nanl", publisher="Adee", flags=0, isbns=[f"978984559{k:04d}"]) for k in range(5)]
        b = RegistrantBlocks(cands, lambda s: s.lower() if s else None)
        assert b.owner("9789845590077") == "Adee"
        assert b.owner("9789845580113") is None

    def test_single_registrations_and_credited_houses(self):
        low = lambda s: s.lower() if s else None   # noqa: E731
        # 978-984-35: the agency's one-ISBN-per-applicant range has no owner
        b = RegistrantBlocks([NS(source="nanl", publisher="Parole", flags=0, isbns=[f"97898435655{k}{k}"]) for k in range(5)], low)
        assert b.owner("9789843565599") is None
        # a publisher moved out of an author credit (flag 4) is not the registry's own field
        b = RegistrantBlocks([NS(source="nanl", publisher="Parole", flags=4, isbns=[f"978984559{k:04d}"]) for k in range(5)], low)
        assert b.owner("9789845590077") is None


class Profile(unittest.TestCase):
    def test_country(self):
        assert P.country_of(Counter(), Counter({"IN": 3}), 0, 0, 0, 0)[0] == "IN"
        assert P.country_of(Counter({"IN": 1}), Counter(), 2, 0, 0, 0)[0] == "BD"   # in the registry
        assert P.country_of(Counter({"BD": 9, "IN": 1}), Counter(), 0, 0, 0, 0)[0] == "BD"
        assert P.country_of(Counter({"BD": 5, "IN": 5}), Counter(), 0, 0, 0, 0)[0] is None

    def test_kind(self):
        assert P.kind_of("বাংলা একাডেমি", "BD", 100, 0, 0, 0, 50, False)[0] == "institution"
        assert P.kind_of("The University Press Limited", "BD", 100, 0, 0, 0.9, 50, True)[0] == "trade"
        assert P.kind_of("পাঞ্জেরী পাবলিকেশন্স", "BD", 100, 0.8, 0, 0, 50, True)[0] == "academic"
        assert P.kind_of("Pearson", "IN", 100, 0.1, 0, 0.99, 0, False)[0] == "foreign"
        assert P.kind_of("হাসান আজিজুল হক", "BD", 2, 0, 1.0, 0, 0, False)[0] == "self_published"
        assert P.kind_of("অনন্যা", "BD", 100, 0, 0, 0, 50, False)[0] == "trade"

    def test_names(self):
        bn, en = P.pick_names(Counter({"আনন্দ পাবলিশার্স (ভারত)": 50, "Ānanda Pābaliśārsa": 900, "Ananda Publishers": 3}),
                              {"Ananda Publishers": "rokomari"})
        assert bn == "আনন্দ পাবলিশার্স" and en == "Ananda Publishers"


if __name__ == "__main__":
    unittest.main()
