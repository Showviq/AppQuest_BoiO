"""The name scorer (name_score.py): names, contradictions, guards, groups. No database.

    .venv/Scripts/python -m unittest tests.test_name_score
"""
from __future__ import annotations

import os
import sys
import unittest

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from boio_catalog.name_score import (FEATURES, Names, Person, bangla_edits, blockers, compare, features, fit, groups, route,  # noqa: E402
                                     shared_book, sigmoid)
from boio_catalog.name_score_queue import NOT_ONE, may_join, tier, verdicts  # noqa: E402
from boio_catalog.name_score_run import _unescape, near_pairs  # noqa: E402
from boio_catalog.name_score_test import at_most, family, folds  # noqa: E402
from boio_catalog.text import name_keys  # noqa: E402


def person(i, *names, **kw):
    p = Person(i, list(names))
    for k, v in kw.items():
        setattr(p, k, v)
    return p


FACTS = {"shared": "book", "other_role": False, "same_qid": False, "life": False, "holders": 2}


class NamesTest(unittest.TestCase):
    def test_spelling_freedom_is_not_a_difference(self):
        for a, b in [("Rahman", "Rohman"), ("মোঃ আজিজুল হক", "Azizul Haque"), ("Bibhuti Bhushan", "Bibhutibhushan")]:
            m = compare(a, b)
            self.assertGreaterEqual(m.whole, 0.7, (a, b))
            self.assertEqual(m.extra, 0, (a, b))

    def test_another_given_name_shows_in_the_worst_word(self):
        self.assertLess(compare("সমরেশ মজুমদার", "অমলেশ মজুমদার").worst, 0.8)
        self.assertGreater(compare("সমরেশ মজুমদার", "Samaresh Majumdar").worst, 0.85)

    def test_initials(self):
        self.assertEqual(compare("G R Kulkarni", "M L Kulkarni").initials, "clash")
        self.assertEqual(compare("এ. কে. এম. রফিকুল ইসলাম", "A K M Rafiqul Islam").initials, "same")
        self.assertEqual(compare("Rafiqul Islam", "A K M Rafiqul Islam").initials, "open")

    def test_titles_are_not_letters_of_the_name(self):
        self.assertEqual(bangla_edits(person("a", "আসাদ আফরোজ"), person("b", "মাওলানা আসাদ আফরোজ")), 0)
        self.assertIsNone(bangla_edits(person("a", "আসাদ আফরোজ"), person("b", "Asad Afroz")))

    def test_near_pairs(self):
        ps = [person("a", "রফিকুল ইসলাম"), person("b", "Rafiqul Islam"), person("c", "শফিকুল ইসলাম"), person("d", "হুমায়ূন আহমেদ")]
        got = near_pairs(Names(ps))
        self.assertIn(("a", "b"), got)
        self.assertIn(("a", "c"), got)      # one letter apart: a candidate, for the score to refuse
        self.assertFalse(any("d" in p for p in got))


class GuardsTest(unittest.TestCase):
    def test_contradictions(self):
        a = person("a", "x", born=1928, qid="Q1", records={("nanl", "1", "bn")}, years=[1960])
        self.assertTrue(blockers(a, person("b", "x", born=1937)))
        self.assertTrue(blockers(a, person("b", "x", qid="Q2")))
        self.assertTrue(blockers(a, person("b", "x", records={("nanl", "1", "bn")})))
        self.assertTrue(blockers(a, person("b", "x", years=[1901, 1920])))
        self.assertFalse(blockers(a, person("b", "x", records={("nanl", "1", "latin")})))   # one author in both scripts
        self.assertFalse(blockers(a, person("b", "x", born=1929, years=[2020])))   # a reprint, a year off

    def test_name_alone_never_joins(self):
        self.assertEqual(route(0.9999, FACTS | {"shared": None}, [], False, 0.99, 0.1)[0], "read")

    def test_shared_book_in_another_role_is_not_evidence(self):
        a = person("a", "x", works={"w": {"author"}})
        b = person("b", "x", works={"w": {"translator"}})
        self.assertEqual(shared_book(a, b), ("book", 1, True))
        self.assertEqual(route(0.9999, FACTS | {"other_role": True}, [], False, 0.99, 0.1)[0], "read")

    def test_three_holders_never_join(self):
        self.assertEqual(route(0.9999, FACTS, [], False, 0.99, 0.1)[0], "join")
        self.assertEqual(route(0.9999, FACTS | {"holders": 3}, [], False, 0.99, 0.1)[0], "read")

    def test_decisions_and_contradictions_beat_any_score(self):
        self.assertEqual(route(1.0, FACTS, [], True, 0.99, 0.1)[0], "blocked")
        self.assertEqual(route(1.0, FACTS, ["born 1928 / 1937"], False, 0.99, 0.1)[0], "blocked")

    def test_group_with_one_pair_that_does_not_fit(self):
        clean, broken = groups([("a", "b"), ("b", "c"), ("x", "y")], lambda i, j: {i, j} == {"a", "c"})
        self.assertEqual(clean, [["x", "y"]])
        self.assertEqual(broken, [(["a", "b", "c"], ("a", "c"))])


class ModelTest(unittest.TestCase):
    def test_signals_and_names_line_up(self):
        ps = [person("a", "রফিকুল ইসলাম"), person("b", "Rafiqul Islam")]
        x, f = features(*ps, Names(ps), {})
        self.assertEqual(len(x), len(FEATURES))
        self.assertEqual(f["holders"], 2)
        self.assertEqual(features(*ps, Names(ps), {}, held=9)[1]["holders"], 9)

    def test_fit_learns_a_signal(self):
        rng = np.random.default_rng(1)
        x = np.column_stack([np.ones(600), rng.integers(0, 2, 600)])
        y = (rng.random(600) < np.where(x[:, 1] == 1, 0.9, 0.2)).astype(float)
        b = fit(x, y, np.ones(600), l2=0.1)
        self.assertAlmostEqual(float(sigmoid(b[0])), 0.2, delta=0.06)
        self.assertAlmostEqual(float(sigmoid(b[0] + b[1])), 0.9, delta=0.06)

    def test_dump_text(self):
        self.assertEqual(_unescape(r"a\tb\\n"), "a\tb\\n")
        self.assertIsNone(_unescape(r"\N"))


class MeasureTest(unittest.TestCase):
    def test_error_bound(self):
        self.assertAlmostEqual(at_most(0, 600), 0.005, delta=0.0002)     # 1 in 200 needs 600 clean pairs
        self.assertGreater(at_most(1, 60), 0.05)
        self.assertEqual(at_most(0, 0), 1.0)

    def test_a_person_or_a_name_is_never_in_two_folds(self):
        rows = [{"ids": ("a", "b"), "keys": ["k1"]}, {"ids": ("b", "c"), "keys": ["k2"]}, {"ids": ("d", "e"), "keys": ["k2"]}] + [
            {"ids": (f"x{i}", f"y{i}"), "keys": [f"z{i}"]} for i in range(20)]
        f = folds(rows)
        self.assertEqual(len({f[0], f[1], f[2]}), 1)
        self.assertEqual(len(set(f)), 5)

    def test_namesake_families_are_known(self):
        self.assertEqual(family(name_keys("Rafiqul Islam")), "Rafiqul Islam")
        self.assertIsNone(family(name_keys("হুমায়ূন আহমেদ")))


class QueueTest(unittest.TestCase):
    def test_what_is_not_named_is_two_people(self):
        v = verdicts(4, {"n": 1, "same": [[1, 2]], "unsure": [[2, 3]]})
        self.assertEqual((v[1, 2], v[2, 3], v[1, 3], v[3, 4]), ("same", "unclear", "different", "different"))

    def test_what_stands_behind_a_pair(self):
        f = {"shared": None, "other_role": False, "same_qid": False, "life": False, "pubs": 0, "co": 0}
        self.assertEqual(tier(f), "name only")
        self.assertEqual(tier(f | {"pubs": 1}), "house or colleague")
        self.assertEqual(tier(f | {"shared": "title"}), "evidence")
        self.assertEqual(tier(f | {"shared": "book", "other_role": True}), "house or colleague")

    def test_what_a_third_reader_must_find(self):
        self.assertTrue(may_join("subject", 2, None, "history of Sylhet on both sides"))
        self.assertFalse(may_join("none", 2, 20, "a rare name"))                       # a name alone never joins
        self.assertFalse(may_join("known", 6, None, "the known novelist"))             # known, but which of the six?
        self.assertTrue(may_join("house", 2, 40, "same small Islamic house"))
        self.assertFalse(may_join("house", 2, 900, "same house"))
        self.assertFalse(may_join("book", 2, None, "same book, but record a looks mixed"))

    def test_yearly_events_are_not_writers(self):
        self.assertTrue(NOT_ONE.search("Nabīna Śilpī Cārukalā Pradarśanī"))
        self.assertFalse(NOT_ONE.search("কামরুল হাসান"))

    def test_an_answer_about_a_record_that_is_not_there_is_refused(self):
        with self.assertRaises(ValueError):
            verdicts(2, {"n": 1, "same": [[1, 3]]})


if __name__ == "__main__":
    unittest.main()
