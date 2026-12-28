import json
import tempfile
import unittest
from datetime import date
from pathlib import Path

from boio_catalog import progress as p


def folder(d: str, out: str) -> Path:
    root = Path(d) / "w9"
    (root / "r1").mkdir(parents=True)
    cards = [{"n": 1, "part": 1, "id": "a", "title": "ঝরা পালক", "people": ["জীবনানন্দ দাশ"]},
             {"n": 2, "part": 1, "id": "b", "title": "গীতাঞ্জলি", "people": ["কেউ"], "plant": "রবীন্দ্রনাথ ঠাকুর"}]
    (root / "cards.jsonl").write_text("".join(json.dumps(c, ensure_ascii=False) + "\n" for c in cards), encoding="utf-8")
    (root / "r1" / "out.tsv").write_text(out, encoding="utf-8")
    return root


class Answers(unittest.TestCase):
    def test_exceptions_are_read_and_the_rest_is_silence(self):
        with tempfile.TemporaryDirectory() as d:
            _, said, bad = p.answers(folder(d, "2\tW\tরবীন্দ্রনাথ\nEND\n"))
            self.assertEqual((bad, said[2], said[1]), ([], [("W", "রবীন্দ্রনাথ")], []))

    def test_an_unfinished_file_is_a_problem_not_an_all_clear(self):
        with tempfile.TemporaryDirectory() as d:
            self.assertTrue(p.answers(folder(d, "2\tW\tরবীন্দ্রনাথ\n"))[2])

    def test_unknown_codes_and_numbers_are_problems(self):
        with tempfile.TemporaryDirectory() as d:
            self.assertEqual(len(p.answers(folder(d, "1\tQ\tx\n7\tW\tx\n1\tW\nEND\n"))[2]), 3)


class Pace(unittest.TestCase):
    def test_days_left_from_the_last_two_weeks(self):
        h = [{"day": "2026-11-01", "left": 9000}, {"day": "2026-12-20", "left": 1000}]
        self.assertEqual(p.pace(h, 500, date(2026, 12, 25)), "100 a day since 2026-12-20: all read by 2026-12-30")

    def test_no_history_and_no_progress(self):
        self.assertIn("no pace", p.pace([], 5, date(2026, 12, 25)))
        self.assertIn("no progress", p.pace([{"day": "2026-12-20", "left": 5}], 5, date(2026, 12, 25)))


class Line(unittest.TestCase):
    def test_a_card_is_one_line_with_five_fields(self):
        c = {"n": 3, "title": "এ ক্লকওয়ার্ক অরেঞ্জ", "orig": "A Clockwork Orange", "people": [], "prints": [], "src": ["shop"]}
        self.assertEqual(p.line(c), "3\tএ ক্লকওয়ার্ক অরেঞ্জ [A Clockwork Orange]\t-\t-\tshop")


if __name__ == "__main__":
    unittest.main()
