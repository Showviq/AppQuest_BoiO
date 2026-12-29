import json
import tempfile
import unittest
from pathlib import Path

from boio_catalog import pairs


class Decide(unittest.TestCase):
    def run_(self, a: str, b: str):
        with tempfile.TemporaryDirectory() as d:
            out = Path(d)
            size = [[1, 1], [5, 2]]
            cards = [{"n": n, "part": 1, "task": t, "a": f"a{n}", "b": f"b{n}", "titles": ["x", "y"], "size": size} for n, t in ((1, 11), (2, 12), (3, 13), (4, None))]
            (out / "cards.jsonl").write_text("".join(json.dumps(c) + "\n" for c in cards), encoding="utf-8")
            for r, text in (("a1", a), ("b1", b)):
                (out / r).mkdir()
                (out / r / "out.tsv").write_text(text, encoding="utf-8")
            pairs.decide(out)
            return [json.loads(x) for x in (out / "apply.jsonl").read_text(encoding="utf-8").splitlines()], (out / "open.tsv").read_text(encoding="utf-8")

    def test_only_what_both_say_is_done_and_the_better_known_page_stays(self):
        lines, left = self.run_("1\tONE\tsame\n2\tTWO\tvolumes\n3\tONE\n4\tTWO\n", "1\tONE\n2\tTWO\n3\t?\n4\tTWO\n")
        self.assertEqual([(x["action"], x["task"]) for x in lines], [("merge_work", 11), ("no", 12)])
        self.assertEqual((lines[0]["from"], lines[0]["into"]), ("a1", "b1"))
        self.assertTrue(left.startswith("13\t"))

    def test_a_reader_who_joins_a_planted_pair_or_skips_a_card_is_not_used(self):
        good = "1\tONE\n2\tTWO\n3\tONE\n4\tTWO\n"
        self.assertEqual(self.run_(good, good.replace("4\tTWO", "4\tONE"))[0], [])
        self.assertEqual(self.run_(good, "1\tONE\n4\tTWO\n")[0], [])


if __name__ == "__main__":
    unittest.main()
