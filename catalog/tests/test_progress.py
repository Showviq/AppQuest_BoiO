import json
import tempfile
import unittest
from datetime import date
from pathlib import Path

import psycopg

from boio_catalog import progress as p
from boio_catalog.db import connect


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
    def test_compared_with_the_last_two_weeks(self):
        h = [{"day": "2026-11-01", "left": 9000}, {"day": "2026-12-20", "left": 1000}]
        self.assertEqual(p.pace(h, 500, date(2026, 12, 25)), "500 fewer unread than on 2026-12-20")

    def test_no_history(self):
        self.assertIn("no earlier count", p.pace([], 5, date(2026, 12, 25)))


class Line(unittest.TestCase):
    def test_a_card_is_one_line_with_five_fields(self):
        c = {"n": 3, "title": "এ ক্লকওয়ার্ক অরেঞ্জ", "orig": "A Clockwork Orange", "people": [], "prints": [], "src": ["shop"]}
        self.assertEqual(p.line(c), "3\tএ ক্লকওয়ার্ক অরেঞ্জ [A Clockwork Orange]\t-\t-\tshop")


class Table(unittest.TestCase):
    def test_numbers_right_words_left_and_columns_line_up(self):
        t = p.table(["Level", "Books"], [("verified", 30773), ("read", 5)])
        self.assertEqual(t, ["| Level    |  Books |", "|----------|-------:|", "| verified | 30,773 |", "| read     |      5 |"])


class Levels(unittest.TestCase):
    """On the catalog itself; every row made here is rolled back."""

    def setUp(self):
        try:
            self.c = connect()
        except psycopg.OperationalError as e:
            self.skipTest(str(e))
        self.addCleanup(self.c.close)
        self.addCleanup(self.c.rollback)
        if not self.c.execute("SELECT to_regclass('desk.change_set')").fetchone()[0]:
            self.skipTest("no core here")
        self.w = self.c.execute("""SELECT w.id::text FROM catalog.work w JOIN serving.book_search b ON b.work_id = w.id WHERE w.visibility = 'listed'
            AND NOT EXISTS (SELECT 1 FROM ref.work_round r WHERE r.work_id = w.id) AND NOT EXISTS (SELECT 1 FROM ref.book_verified v WHERE v.work_id = w.id) ORDER BY w.id LIMIT 1""").fetchone()[0]

    def say(self, verdict, tag, at):
        self.c.execute("INSERT INTO ref.book_check (work_id, reader, seen, verdict, issues, tag, checked_at) VALUES (%s, %s, 'test', %s, '[]', %s, %s)", (self.w, f"ai:{tag}", verdict, tag, at))

    def level(self):
        self.c.execute("DROP TABLE IF EXISTS said, mended, lvl")
        self.c.execute(p.LEVELS)
        return self.c.execute("SELECT level FROM lvl WHERE id = %s", (self.w,)).fetchone()[0]

    def test_the_latest_word_counts_and_a_mended_fault_is_not_a_fault(self):
        self.say("ok", "wide:test-1", "2036-01-01")
        self.assertIn(self.level(), ("read", "checked"))
        self.say("wrong", "second:test-2", "2036-01-02")
        self.assertEqual(self.level(), "wrong")
        s = self.c.execute("INSERT INTO desk.change_set (action, who, why, at) VALUES ('set', 'test', 'test', '2036-01-03') RETURNING id").fetchone()[0]
        self.c.execute("INSERT INTO desk.change (set_id, tbl, after) VALUES (%s, 'fixed_value', jsonb_build_object('thing_id', %s::text))", (s, self.w))
        self.assertEqual(self.level(), "corrected")
        self.c.execute("INSERT INTO desk.change_set (action, who, why, undoes, at) VALUES ('undo', 'test', 'test', %s, '2036-01-04')", (s,))
        self.assertEqual(self.level(), "wrong", "an undone correction mends nothing")

    def test_every_listed_book_stands_once_in_every_report(self):
        self.c.execute(p.LEVELS)
        self.c.execute(p.KIND)
        n = self.c.execute("SELECT count(*) FROM catalog.work WHERE visibility = 'listed'").fetchone()[0]
        self.assertEqual(self.c.execute("SELECT (SELECT count(*) FROM lvl), (SELECT count(DISTINCT id) FROM lvl), (SELECT count(*) FROM kind)").fetchone(), (n, n, n))
        for f in (p.priority, p.sources, p.covers):
            self.assertGreater(len(f(self.c)), 8)


if __name__ == "__main__":
    unittest.main()
