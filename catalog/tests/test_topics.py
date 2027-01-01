import json
import re
import unittest
from pathlib import Path

from boio_catalog.topics import MARK, RULES, found, rows_of

ROOT = Path(__file__).resolve().parents[2]


class Topics(unittest.TestCase):
    def test_a_title_or_a_subject_finds_a_book(self):
        self.assertEqual(found(["দেশভাগের গল্প"], [], "partition"), "title")
        self.assertEqual(found(["পিঞ্জর"], ["India, partition, 1947, fiction"], "partition"), "subject")
        self.assertIsNone(found(["পথের পাঁচালী"], ["Classic Novel"], "partition"))

    def test_both_spellings_of_a_nukta_letter(self):
        self.assertEqual(found(["ঢাকা ও বুড\u09bcিগঙ্গা"], [], "dhaka"), "title")

    def test_a_shelf_for_two_things_says_neither(self):
        self.assertIsNone(found(["আমার কবিতা"], ["Poems on Political, Liberation war, Language Movement"], "language-movement"))
        self.assertEqual(found(["স্মৃতি"], ["History: Language Movement"], "language-movement"), "subject")

    def test_covered_is_not_the_city(self):
        self.assertIsNone(found(["মেঘে ঢাকা তারা"], [], "dhaka"))

    def test_a_word_inside_another_is_another_word(self):
        self.assertIsNone(found(["শচীন দেববর্মন"], [], "china"))
        self.assertIsNone(found(["গণতান্ত্রিক আন্দোলন"], [], "witches-magic"))
        self.assertIsNone(found(["হাতিয়ার"], [], "wildlife"))
        self.assertEqual(found(["চীনের পুতুল"], [], "china"), "title")

    def test_a_persons_own_books_are_not_about_them(self):
        self.assertIsNone(found(["রবীন্দ্র-নাট্যসংগ্রহ"], [], "rabindranath", "রবীন্দ্রনাথ ঠাকুর"))
        self.assertEqual(found(["রবীন্দ্রজীবনী"], [], "rabindranath", "প্রভাতকুমার মুখোপাধ্যায়"), "title")

    def test_our_own_marks_find_nothing(self):
        self.assertIsNone(found(["x"], [MARK + "partition", "Boi-O genre: partition of india"], "partition"))

    def test_reading_takes_out_and_adds(self):
        books = {"dhaka": [("a", "title"), ("b", "title")]}
        rows = rows_of(books, [{"topic": "dhaka", "drop": ["b"], "add": ["c", "a"], "why": "set there"}], "ai:topics-9")
        self.assertEqual([(r[0], r[2], r[3], r[5]) for r in rows], [("a", MARK + "dhaka", "title", None), ("c", MARK + "dhaka", "checked", "set there")])

    def test_dropping_what_was_not_found_is_a_mistake(self):
        with self.assertRaises(SystemExit):
            rows_of({"dhaka": []}, [{"topic": "dhaka", "drop": ["z"]}], "ai:topics-9")

    def test_the_app_has_the_same_topics(self):
        app = set(re.findall(r'^  \["([^"]+)", "', (ROOT / "src" / "lib" / "topics.ts").read_text(encoding="utf-8"), re.M))
        self.assertEqual(app, set(RULES))

    def test_the_reading_names_known_topics(self):
        for file in (ROOT / "catalog" / "briefs").glob("topics-*.jsonl"):
            for line in file.read_text(encoding="utf-8").splitlines():
                self.assertIn(json.loads(line)["topic"], RULES)


if __name__ == "__main__":
    unittest.main()
