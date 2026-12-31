import tempfile
import unittest
from pathlib import Path

from boio_catalog.text import is_publishers_choice
from boio_catalog.verify import dump, settled
from boio_catalog.verify_apply import agreed, groups, label, mixed, names, no_year, remembered, role, title_ok, year


def x(**i):
    return {"issues": [{"prop": p, "should_be": v} for p, v in i.items()]}


class Agreed(unittest.TestCase):
    def test_same_words_only(self):
        self.assertEqual(agreed(x(first_year="1979"), x(first_year="1979 or earlier")), {})
        self.assertEqual(agreed(x(first_year="1984", title="দেবী"), x(first_year=1984, title="দেবি")), {"first_year": 1984, "title": "দেবী"})
        self.assertEqual(agreed(x(role="editor, with Anil Acharya"), x(role="editors")), {"role": "editor"})
        self.assertEqual(agreed(x(author=None), x(author="ক")), {})

    def test_role_names_somebody_else(self):
        self.assertIsNone(role("editor: আফরোজ আক্তার"))
        self.assertIsNone(role("J. D. Anderson as translator"))

    def test_year(self):
        self.assertIsNone(year("1970s, exact year not found"))
        self.assertIsNone(year(None))

    def test_a_wrong_year_without_a_right_one(self):
        self.assertTrue(no_year(x(first_year="")) and no_year(x(first_year="not found")))
        self.assertFalse(no_year(x(first_year="1955")) or no_year(x(title="")) or no_year({}))

    def test_titles_that_wait(self):
        self.assertIsNotNone(title_ok("Bau", "বউ", False))
        self.assertIsNone(title_ok("Bau", "বউ", True))
        self.assertIsNotNone(title_ok("বঙ্কিম রচনাবলি - ১০ খণ্ড", "বঙ্কিম রচনাবলি", True))
        self.assertIsNone(title_ok("অন্ধোকারে বেতোফেন", "অন্ধকারে বেতোফেন", False))

    def test_same_as_is_followed(self):
        g = groups([{"id": "1", "same_as": ["2"]}, {"id": "2"}, {"id": "3", "same_as": ["2"]}, {"id": "4"}])
        self.assertEqual(g["1"], {"1", "2", "3"})
        self.assertEqual(g["4"], {"4"})

    def test_third_reader_makes_two_against_one(self):
        ok = {"id": "1", "whose": "this", "verdict": "ok", "same_as": ["9"]}
        bad = {"id": "1", "whose": "this", "verdict": "wrong", **x(role="editor")}
        a, c, o = settled(ok, bad, {**bad, "why": "p"}, False)
        self.assertEqual((a, o, c["same_as"]), (bad, "fix", ["9"]))
        self.assertEqual(settled(ok, bad, {"id": "1", "whose": "this", "verdict": "ok"}, False)[2], "checked_one_source")
        self.assertEqual(settled(ok, bad, {"id": "1", "whose": "unclear", "verdict": "unknown"}, False)[2], "look_closer")

    def test_an_instruction_is_no_name(self):
        self.assertEqual(names("রবীন্দ্রনাথ ঠাকুর; no editor: remove Bose"), ["রবীন্দ্রনাথ ঠাকুর"])
        self.assertEqual(names("Kabir Das and Tagore"), ["Kabir Das", "Tagore"])

    def test_memory_is_no_page(self):
        self.assertTrue(remembered({"why": "Rollins 1999, from memory"}))
        self.assertFalse(remembered({"why": "Wikipedia: well-known novel of 1957", "proof": ["wikimedia"]}))

    def test_labels_differ(self):
        used = {}
        a, b = label("poet at Nagree", used), label("another poet at Nagree", used)
        self.assertNotEqual(a, b)
        self.assertRegex(b, r"^[a-z0-9][a-z0-9-]{0,23}$")
        c = label("teacher (b. 1960)", used, "accounting"), label("teacher (b. 1960)", used, "computers")
        self.assertNotEqual(*c)


class PublishersChoice(unittest.TestCase):
    def test_selections(self):
        for t in ("শ্রেষ্ঠ গল্প", "উপন্যাসসমগ্র-১", "হিমু সমগ্র- ২য় খণ্ড", "মহাদেব সাহার শ্রেষ্ঠ কবিতা", "রচনাবলী", "Selected Poems", "সেরা কিশোর গল্প"):
            self.assertTrue(is_publishers_choice(t), t)

    def test_books(self):
        for t in ("পথের পাঁচালী", "ছোটদের রামায়ণ", "শ্রেষ্ঠ মানুষ", "The Complete Works of William Shakespeare", "গল্পগুচ্ছ", None):
            self.assertFalse(is_publishers_choice(t), t)


class Mixed(unittest.TestCase):
    def test_one_reader_is_enough_to_wait(self):
        with tempfile.TemporaryDirectory() as d:
            dump(Path(d) / "a1" / "w.answers.jsonl", [{"id": "b1", "issues": [{"prop": "mixed"}]}, {"id": "b2", "issues": [{"prop": "title"}]}])
            dump(Path(d) / "b1" / "w.answers.jsonl", [{"id": "b1"}, {"id": "b2"}])
            self.assertEqual(mixed(Path(d)), {"b1"})


if __name__ == "__main__":
    unittest.main()
