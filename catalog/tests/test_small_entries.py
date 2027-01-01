"""Small entries and library (ALA-LC) spellings (docs/catalog/people.md "Linking people", "Publishers",
"Merging works"): the publisher `small` rule, printers, organisation words, credits that are not
a person, people's small variants and converted ALA-LC names. Examples are from the 2026-12-11
measurement samples. In-memory fixtures, no database:

    .venv/Scripts/python -m unittest tests.test_small_entries
"""
from __future__ import annotations

import os
import sys
import unittest
from collections import Counter

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from boio_catalog import dups  # noqa: E402
from boio_catalog import publishers as P  # noqa: E402
from boio_catalog.alalc import to_bangla  # noqa: E402
from boio_catalog.build import Cand, _fix_credits  # noqa: E402
from boio_catalog.text import credit_kind  # noqa: E402


def cl(names, eds, people=(), books=(), country=None):
    return P.Cluster(names=Counter({n: 3 for n in names}), books=set(books), authors=set(), isbns=set(),
                     country=country, editions=eds, people=set(people))


class SmallPublisher(unittest.TestCase):
    def plan(self, cs):
        return P.plan_merges(cs, lambda x: None)

    def test_merges(self):
        for small, big in (("Agami Prokashani.", "আগামী প্রকাশনী"), ("Biśvabāṇī Prakāśana", "Biśvabāṇī Prakāśanī"),
                           ("Kākalī Prakāśanī", "কাকলী প্রকাশনী"),          # ALA-LC converted = the Bangla name
                           ("Nabajuga Prokashani", "নবযুগ প্রকাশনী"), ("Ashrafi Book Dipo", "আশরাফী বুক ডিপো")):
            cs = {"s": cl([small], 1, people=["p1"]), "b": cl([big], 40, people=["p1", "p2"])}
            u, r, st = self.plan(cs)
            self.assertIn(("s", "b", "small"), u, (small, big, u, st))

    def test_shared_book_is_a_second_signal(self):
        cs = {"s": cl(["Svarabrtta Prakasana"], 2, books=[("t", "a")]), "b": cl(["স্বরবৃত্ত প্রকাশন", "Svarabr̥tta Prakāśana"], 9, books=[("t", "a")])}
        self.assertIn(("s", "b", "small"), self.plan(cs)[0])

    def test_name_only_is_nothing(self):
        cs = {"s": cl(["Agami Prokashani"], 1, people=["x"]), "b": cl(["আগামী প্রকাশনী"], 40, people=["y"])}
        u, r, _ = self.plan(cs)
        self.assertFalse(u or r)

    def test_sizes(self):   # 3+ editions on both sides: not this rule
        cs = {"s": cl(["Agami Prokashani"], 3, people=["p"]), "b": cl(["আগামী প্রকাশনী"], 40, people=["p"])}
        self.assertNotIn("small", [x[2] for x in self.plan(cs)[0]])

    def test_two_bangla_names_go_to_review(self):
        cs = {"s": cl(["সময় প্রকাশনী"], 1, people=["p"]), "b": cl(["সময় প্রকাশন"], 30, people=["p"])}
        u, r, st = self.plan(cs)
        self.assertFalse(u)
        self.assertEqual(st["review: small, two Bangla names"], 1)

    def test_several_candidates_go_to_review(self):
        cs = {"s": cl(["Samay Prakashan"], 1, people=["p"]), "b1": cl(["সময় প্রকাশন"], 30, people=["p"]),
              "b2": cl(["Samay Prakashan (ঢাকা)"], 5, people=["p"])}
        u, r, st = self.plan(cs)
        self.assertFalse([x for x in u if x[0] == "s"])
        self.assertEqual(st["review: small, several candidates"], 1)

    def test_countries_differ(self):
        cs = {"s": cl(["Deep Prakashan"], 1, people=["p"], country="IN"), "b": cl(["দীপ প্রকাশন"], 30, people=["p"], country="BD")}
        self.assertFalse(self.plan(cs)[0])

    def test_personal_name_and_printer(self):
        cs = {"s": cl(["Humayun Ahmed"], 1, people=["p"]), "b": cl(["হুমায়ূন আহমেদ"], 30, people=["p"])}
        self.assertFalse(self.plan(cs)[0])
        cs = {"s": cl(["Adarsha Printers"], 1, people=["p"]), "b": cl(["আদর্শ প্রিন্টার্স"], 30, people=["p"])}
        self.assertFalse(self.plan(cs)[0])


class Printers(unittest.TestCase):
    def test_names(self):
        for n in ("Adarsha Printers", "Bryāka Prinṭārsa", "আদর্শ প্রিন্টার্স", "কালার ভিশন প্রিন্টিং", "Nīpaśrī Mudraṇī",
                  "Sigmā Prinṭing Pres", "College Gate Binding & Printing"):
            self.assertTrue(P.is_printer_name(n), n)
        for n in ("Hīrā Prinṭārsa eṇḍa Pābaliśārsa", "মুক্তিযুদ্ধ প্রিন্টিং এন্ড পাবলিকেশন", "Bāṃlādeśa Sarakārī Mudraṇālaẏa",
                  "Bangladesh Government Press", "ছাপাখানার ভূত", "দে বুক স্টোর", "Metropolitan Printing & Pub. House"):
            self.assertFalse(P.is_printer_name(n), n)

    def test_kind_and_self(self):
        self.assertEqual(P.kind_of("Adarsha Printers", "BD", 10, 0, 1.0, 0, 1, False)[0], "printer")
        self.assertFalse(P.looks_personal("Rahman Printers"))
        self.assertIn("printer", P.KINDS)


class OrganisationWords(unittest.TestCase):
    def test_not_personal(self):
        for n in ("Jātīẏa Śikshānīti Praṇaẏana Kamiṭi", "Bangladesh Nari Progati Sangha", "Ain o Salish Kendra",
                  "নারী প্রগতি সংঘ", "Bāṃlādeśa Betāra", "Bāṃlādeśa Sosiolaji Esosiẏeśana", "Udichi Shilpigoshthi Trust",
                  "Bangladesh Betar Radio", "গ্রাম উন্নয়ন সমিতি"):
            self.assertFalse(P.looks_personal(n), n)

    def test_names_stay_personal(self):
        for n in ("সংঘমিত্রা চক্রবর্তী", "Saṅghamitrā Caudhurī", "Humayun Ahmed"):
            self.assertTrue(P.looks_personal(n), n)


class CreditKind(unittest.TestCase):
    def test_junk(self):
        for n in ("T. I. M. E.", "M.H.", "A. A.", "P H", "বাংলা", "ঢাকা", "বই", "Not Applicable", "অনুবাদ", "BP"):
            self.assertEqual(credit_kind(n), "junk", n)

    def test_organisation(self):
        for n in ("Bangladesh Bureau of Statistics", "বাংলা একাডেমি", "Jātīẏa Śikshānīti Praṇaẏana Kamiṭi",
                  "Ain o Salish Kendra (ASK)", "Bāṃlādeśa Ḍāka Bibhāga", "Kr̥shi Mantraṇālaẏa",
                  "International Conference on Water and Flood Management (2007 Dhaka, Bangladesh)",
                  "Itihāsa Sammelana (12th 1979 Bogra, Bangladesh)", "Unnayan Onneshan (Organization : Bangladesh)",
                  "বাংলাদেশ শিশু একাডেমী", "গবেষণা বিভাগ"):
            self.assertEqual(credit_kind(n), "organisation", n)

    def test_people(self):
        for n in ("সুকুমার রায়", "সরকার", "মোহাম্মদ সরকার", "ABUL KALAM", "Mo Yan", "Yu Hua", "অপু", "ভাস",
                  "সংঘমিত্রা চক্রবর্তী", "Saṅghamitrā Caudhurī", "প্রকল্প ভট্টাচার্য", "মামুন রশীদ (ব্যাংকার)",
                  "Maya Banks", "Kendra Elliot", "Henry A. Boardman", "David L Trustman", "Islam, Md. Rafiqul (Of Dhaka University)"):
            self.assertIsNone(credit_kind(n), n)

    def test_fix_credits(self):
        c = Cand("ol_edition", "1", title="X", authors=["Jātīẏa Śikshānīti Praṇaẏana Kamiṭi"])   # sole author: stays
        _fix_credits(c, Counter())
        self.assertEqual(c.authors, ["Jātīẏa Śikshānīti Praṇaẏana Kamiṭi"])
        self.assertIsNone(c.publisher)   # a committee is no publishing house
        c = Cand("ol_edition", "2", title="X", authors=["Anisuzzaman", "Bāṃlādeśa Ḍāka Bibhāga"], editors=["বাংলা একাডেমি"])
        _fix_credits(c, Counter())
        self.assertEqual((c.authors, c.editors), (["Anisuzzaman"], []))
        c = Cand("rokomari", "3", title="X", authors=["T. I. M. E.", "সুকুমার রায়"], translators=["বই"])
        _fix_credits(c, Counter())
        self.assertEqual((c.authors, c.translators), (["সুকুমার রায়"], []))


def ed(title, pub, authors, others=()):
    return (frozenset({title} if title else ()), frozenset({pub} if pub else ()), tuple(authors), tuple(others))


class PersonVariants(unittest.TestCase):
    def run_(self, eds, names):
        is_bn = {c: any("ঀ" <= ch <= "৿" for n in ns for ch in n) for c, ns in names.items()}
        return dups.person_variants(eds, names, is_bn)

    def test_converted_name(self):
        names = {"rom": ["Śahīda Kādarī"], "bn": ["শহীদ কাদরী"]}
        eds = [ed("t1", "p1", ["rom"]), ed("t2", "p1", ["bn"])]
        links, reviews = self.run_(eds, names)
        self.assertEqual([(a, b) for a, b, _ in links], [("rom", "bn")])
        self.assertEqual(links[0][2]["names"], "converted")

    def test_converted_needs_a_signal_and_one_candidate(self):
        names = {"rom": ["Śahīda Kādarī"], "bn": ["শহীদ কাদরী"]}
        self.assertEqual(self.run_([ed("t1", "p1", ["rom"]), ed("t2", "p2", ["bn"])], names), ([], []))
        names["bn2"] = ["শহীদ কাদরী"]
        links, reviews = self.run_([ed("t1", "p1", ["rom"]), ed("t2", "p1", ["bn"]), ed("t3", "p1", ["bn2"])], names)
        self.assertFalse(links)

    def test_converted_key_only_is_review(self):
        names = {"rom": ["Mājahārula Isalāma"], "bn": ["মযহারুল ইসলাম"]}   # মাজহারুল ≠ মযহারুল: same key only
        links, reviews = self.run_([ed("t1", "p1", ["rom"]), ed("t2", "p1", ["bn"])], names)
        self.assertFalse(links)
        self.assertEqual([r[0] for r in reviews], ["person_link"])

    def big(self, c, n=4, pub="p1"):
        return [ed(f"bigtitle{c}{i}", pub, [c]) for i in range(n)]

    def test_small_variant_shared_publisher(self):
        names = {"s": ["Sabbir Uddin Ahmed"], "b": ["সাব্বির উদ্দিন আহমেদ"]}
        links, _ = self.run_(self.big("b") + [ed("smalltitle", "p1", ["s"])], names)
        self.assertEqual([(a, b, e["rule"]) for a, b, e in links], [("s", "b", "small variant, shared publisher")])

    def test_small_variant_same_title(self):
        names = {"s": ["Aditya Kumar Ohdedar"], "b": ["আদিত্য ওহদেদার"]}   # a middle name missing
        links, _ = self.run_(self.big("b", pub="p9") + [ed("bigtitleb0", "p2", ["s"])], names)
        self.assertEqual([(a, b, e["names"]) for a, b, e in links], [("s", "b", "middle")])

    def test_vetoes(self):
        # two Bangla-named people
        names = {"s": ["সাব্বির উদ্দীন আহমেদ"], "b": ["সাব্বির উদ্দিন আহমেদ"]}
        self.assertFalse(self.run_(self.big("b") + [ed("x", "p1", ["s"])], names)[0])
        # credited together on one edition: two people
        names = {"s": ["Sabbir Uddin Ahmed"], "b": ["সাব্বির উদ্দিন আহমেদ"]}
        self.assertFalse(self.run_(self.big("b") + [ed("x", "p1", ["s"]), ed("y", "p3", ["b"], ["s"])], names)[0])
        # a common name: its key carried by 3 Bangla-named people
        names = {"s": ["Abdur Rahim"], "b": ["আবদুর রহিম"], "c1": ["আবদুর রহীম"], "c2": ["আব্দুর রহিম"]}
        eds = self.big("b") + [ed("x", "p1", ["s"]), ed("y", "p7", ["c1"]), ed("z", "p8", ["c2"])]
        self.assertFalse(self.run_(eds, names)[0])
        # compatible one-word names, shared publisher only: not enough
        names = {"s": ["Asif"], "b": ["আসিফ."]}
        self.assertFalse(self.run_(self.big("b") + [ed("x", "p1", ["s"])], names)[0])

    def test_coauthor_only_is_review(self):
        names = {"s": ["Sabbir Uddin Ahmed"], "b": ["সাব্বির উদ্দিন আহমেদ"], "k": ["Karim"]}
        eds = [ed(f"t{i}", "p1", ["b", "k"]) for i in range(4)] + [ed("x", "p5", ["s", "k"])]
        links, reviews = self.run_(eds, names)
        self.assertFalse(links)
        self.assertEqual([(r[0], r[1], r[2]) for r in reviews], [("person_dup", "s", "b")])

    def test_initials_differ(self):
        self.assertTrue(dups.initials_differ("Rakib Hasan", "Sakib Hasan"))
        self.assertFalse(dups.initials_differ("Fahim Morshed", "ফাহিম মোরশেদ"))


class ConvertedTitles(unittest.TestCase):
    def test_samples(self):
        for rom, bn in (("Acenā mānusha.", "অচেনা মানুষ"), ("Haluda raṅera sūrya", "হলুদ রঙের সূর্য"),
                        ("Smr̥tira paṭa.", "স্মৃতির পট"), ("Bodhodaẏa.", "বোধোদয়")):
            self.assertEqual(to_bangla(rom), bn)


if __name__ == "__main__":
    unittest.main()
