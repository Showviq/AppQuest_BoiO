"""Two blind readers on the original language: what counts as agreement."""
import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path

from boio_catalog.formulas import with_said
from boio_catalog.originals import LOAN, SAYS, collect, collect_authors


def write(path: Path, rows: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows), encoding="utf-8")


def run(fn, key: dict, cards: list[dict], a: list[dict], b: list[dict]) -> tuple[list[dict], str]:
    with tempfile.TemporaryDirectory() as t:
        d = Path(t)
        (d / "key.json").write_text(json.dumps(key), encoding="utf-8")
        for g, answers in (("a1", a), ("b1", b)):
            write(d / g / "cards.jsonl", cards)
            write(d / g / "answers.jsonl", answers)
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            fn(d)
        return [json.loads(x) for x in (d / "result.jsonl").read_text(encoding="utf-8").splitlines()], out.getvalue()


class Books(unittest.TestCase):
    def outcome(self, a: dict, b: dict) -> str:
        rows, _ = run(collect, {"1": {"work": "w"}}, [{"n": 1}], [{"n": 1, **a}], [{"n": 1, **b}])
        return rows[0]["outcome"]

    def test_an_article_does_not_make_two_titles(self):
        self.assertEqual(self.outcome({"v": "translation", "lang": "en", "title": "The Fallen"},
                                      {"v": "translation", "lang": "en", "title": "Fallen"}), "translation")

    def test_another_language_or_verdict_differs(self):
        self.assertEqual(self.outcome({"v": "translation", "lang": "en", "title": "X"},
                                      {"v": "translation", "lang": "fr", "title": "X"}), "differ")
        self.assertEqual(self.outcome({"v": "bangla"}, {"v": "translation", "lang": "en"}), "differ")

    def test_planted_cards_are_scored_not_decided(self):
        rows, out = run(collect, {"1": {"planted": "bangla"}}, [{"n": 1}], [{"n": 1, "v": "bangla"}], [{"n": 1, "v": "unsure"}])
        self.assertEqual(rows, [])
        self.assertIn("bangla → unsure", out)


class Writers(unittest.TestCase):
    def outcomes(self, a: dict, b: dict) -> list[tuple]:
        card = {"n": 1, "name": "N", "books": [[1, "one"], [2, "two"]]}
        rows, _ = run(collect_authors, {"1": {"person": "p", "works": ["w1", "w2"]}}, [card], [{"n": 1, **a}], [{"n": 1, **b}])
        return [(r["work"], r["outcome"], r["lang"]) for r in rows]

    def test_a_single_book_wins_over_the_writer(self):
        a = {"lang": "ur", "sure": "high", "except": {"2": "ar"}}
        self.assertEqual(self.outcomes(a, a), [("w1", "agreed", "ur"), ("w2", "agreed", "ar")])
        self.assertEqual(self.outcomes(a, {"lang": "ur", "sure": "high"})[1], ("w2", "differ", None))

    def test_a_book_left_open_stays_open(self):
        a = {"lang": "en", "sure": "high", "except": {"2": None}}
        self.assertEqual(self.outcomes(a, {"lang": "en", "sure": "high"})[1], ("w2", "one reader only", None))

    def test_unsure_is_no_agreement(self):
        self.assertEqual(self.outcomes({"lang": "en", "sure": "low"}, {"lang": "en", "sure": "high"})[0], ("w1", "low", None))


class SaidByOurLine(unittest.TestCase):
    def test_an_english_edition_is_not_the_original_of_a_translation(self):
        self.assertEqual(with_said(("Silk", "en"), "Silk", [("Seta", "it")]), ("Seta", "it"))
        self.assertEqual(with_said(("Silk", "en"), "Silk", [(None, "it")]), (None, "it"))

    def test_nothing_said_or_two_languages_change_nothing(self):
        self.assertEqual(with_said(("Silk", "en"), "Silk", []), ("Silk", "en"))
        self.assertEqual(with_said((None, None), "Silk", [(None, "it"), (None, "fr")]), (None, None))

    def test_a_bangla_title_is_never_the_english_original(self):
        self.assertEqual(with_said((None, None), "সিল্ক", [(None, "en")]), (None, "en"))


class Signals(unittest.TestCase):
    def test_what_a_description_says(self):
        self.assertTrue(SAYS.search("মূল: জর্জ অরওয়েল"))
        self.assertFalse(SAYS.search("তিনি কবিতা লেখেন ও অনুবাদ করেন"))

    def test_english_words_in_bangla_letters(self):
        self.assertTrue(LOAN.search("দ্য ফলেন"))
        self.assertFalse(LOAN.search("দিনের শেষে"))


if __name__ == "__main__":
    unittest.main()
