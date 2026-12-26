"""Abouts from the shop's descriptions (boio_catalog/shop_abouts.py): the program's own checks and the round's bookkeeping. No database."""
from __future__ import annotations

import contextlib
import io
import json
import random
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from boio_catalog import shop_abouts as S  # noqa: E402

TEXT = "গ্রামের জেলে হাশেম একদিন সাগরে এক রঙিন মাছ দেখতে পায় এবং তার জীবন বদলে যেতে থাকে ১৯৭১ সালের যুদ্ধে"
SOURCE = S.item("w1", "মাছ", "ক খ", {"category": "Novel", "name": "মাছ: ক খ"}, TEXT)


def draft(**k) -> dict:
    d = {"type": "work", "id": "w1", "bn": "উপন্যাসটি এক জেলের গল্প। সাগরে একটি মাছ দেখে সে বদলে যায়।",
         "en": "This novel is about a fisherman. A fish he sees at sea changes him.",
         "facts": [{"id": "f1"}, {"fact": "a fisherman", "src": "shop", "quote": "গ্রামের জেলে হাশেম একদিন"}]}
    return {**d, **k}


class Problems(unittest.TestCase):
    def has(self, d: dict, word: str):
        self.assertTrue(any(word in p for p in S.problems(d, SOURCE)), S.problems(d, SOURCE))

    def test_a_good_draft(self):
        self.assertEqual(S.problems(draft(), SOURCE), [])

    def test_what_it_sees(self):
        self.has(draft(facts=[{"quote": "এই কথা উৎসে নেই একেবারেই"}]), "quote not in source")
        self.has(draft(facts=[{"id": "f9"}]), "unknown fact")
        self.has(draft(bn="গ্রামের জেলে হাশেম একদিন সাগরে এক রঙিন মাছ দেখে। গল্পটি তার।"), "copied words")
        self.has(draft(en="A famous novel about a fisherman. A fish changes him."), "word: famous")
        self.has(draft(bn="১৯৭১ সালের গল্প এটি। এক জেলে মাছ দেখে।"), "years differ")
        self.has(draft(bn="১৯৭১ সালের গল্প এটি। এক জেলে মাছ দেখে।", en="A story of 1971. A fisherman sees a fish."), "year without a fact")
        self.assertEqual(S.problems(draft(id="other"), None), ["unknown id"])

    def test_an_english_source_copied_into_the_english_text(self):
        src = S.item("w1", "মাছ", "ক খ", {}, "A fisherman sees a coloured fish at sea and his life starts to change")
        got = S.problems(draft(en="A fisherman sees a coloured fish at sea. It is a novel.", facts=[{"id": "f1"}]), src)
        self.assertTrue(any("copied words" in p for p in got), got)


class Plant(unittest.TestCase):
    def test_same_shelf_other_author_no_trace(self):
        page = lambda shelf, text=None: {"category": shelf, "description": text}  # noqa: E731
        empty = [("a", "নদী", "রহিম মিয়া", page("Novel"), 1), ("b", "পাহাড়", None, page("Novel"), 1)]
        texts = [("c", "x", "করিম", page("Novel", "নদী " * 100), 1), ("d", "y", "করিম", page("Poem", "আকাশ " * 100), 1),
                 ("e", "z", "রহিম মিয়া", page("Novel", "আকাশ " * 100), 1), ("f", "q", "করিম", page("Novel", "আকাশ " * 100), 1)]
        got = S.plant(empty, texts, 5, random.Random(1))
        self.assertEqual([(w[0], o[0]) for w, o in got], [("a", "f")])

    def test_a_planted_work_stands_next_to_a_dealt_one(self):
        held = [(f"{i:02}", "t", "a", {"description": "x" if i in (0, 10, 12) else None}, 1) for i in range(20)]
        self.assertEqual([h[0] for h in S.beside(held, {"10", "12"})], ["07", "08", "09", "11", "13", "14", "15"])

    def test_no_writer_holds_a_text_twice(self):
        items = [{"id": str(i)} for i in range(60)]
        pairs = [(str(i), str(i + 30)) for i in range(8)]
        S.spread(items, pairs, 5, random.Random(1))
        folder = {x["id"]: k % 5 for k, x in enumerate(items)}
        self.assertEqual(len(folder), 60)
        self.assertFalse([p for p in pairs if folder[p[0]] == folder[p[1]]])


class Round(unittest.TestCase):
    def test_planted_texts_never_reach_the_checkers(self):
        with tempfile.TemporaryDirectory() as t, contextlib.redirect_stdout(io.StringIO()) as said:
            d = Path(t)
            items = [SOURCE, S.item("w2", "ঘর", "গ ঘ", {}, TEXT)]
            S._write(d / "facts" / "works.json", items)
            S._write(d / "key" / "planted.json", [{"id": "w2", "title": "ঘর", "text_of": "মাছ"}])
            S._write(d / "w1" / "input.json", items)
            S._write(d / "w1" / "drafts.json", [draft(), draft(id="w2")])
            S._write(d / "w1" / "verdicts.json", [{"id": "w1", "kind": "written"}, {"id": "w2", "kind": "written"}])
            self.assertEqual(S.collect(d, 1), {"drafts": 1, "missed": 1})
            self.assertIn("ঘর", said.getvalue())
            self.assertEqual([x["id"] for x in json.loads((d / "c1" / "input.json").read_text("utf-8"))], ["w1"])
            S._write(d / "c1" / "checked.json", [])
            with self.assertRaises(SystemExit):   # a checker that lost a text
                S.checked(d)

    def test_a_missing_verdict_is_a_problem(self):
        with tempfile.TemporaryDirectory() as t, contextlib.redirect_stdout(io.StringIO()):
            d = Path(t)
            S._write(d / "input.json", [SOURCE])
            S._write(d / "drafts.json", [])
            S._write(d / "verdicts.json", [])
            self.assertEqual(S.check(d), 1)


if __name__ == "__main__":
    unittest.main()
