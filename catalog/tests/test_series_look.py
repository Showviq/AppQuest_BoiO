"""Series and collections named by readers: the `holds` decision, and what a round of series_look makes of its answers."""
import json
import random
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from boio_catalog import curate as C  # noqa: E402
from boio_catalog import series_look as L  # noqa: E402
from boio_catalog.series import held_books  # noqa: E402

W = [f"00000000-0000-0000-0000-0000000000{i:02d}" for i in range(12)]


class Rows(list):
    def fetchall(self):
        return self


class Conn:
    """Answers held_books' two queries: the redirects, then the decisions."""

    def __init__(self, redirects, holds):
        self.redirects, self.holds = redirects, holds

    def execute(self, sql, *_):
        return Rows(self.redirects if "redirect" in sql else self.holds)


class Holds(unittest.TestCase):
    def test_line(self):
        ok = {"action": "holds", "work": W[0], "items": [{"title": "ক", "work": W[1]}, {"title": "খ", "work": None}], "reason": "t", "confidence": "high"}
        self.assertEqual(C.parse_line(ok)["items"], ok["items"])
        for items in ([ok["items"][0]], [{"title": "", "work": W[1]}] * 2, [{"title": "ক", "work": "x"}] * 2, "ক"):
            with self.assertRaises(C.CurateError):
                C.parse_line({**ok, "items": items})

    def test_merges_are_followed(self):
        works = {W[0], W[2], W[3]}
        d = lambda *ids: {"items": [{"title": f"t{i}", "work": w} for i, w in enumerate(ids)]}
        got = held_books(Conn([(W[1], W[2]), (W[4], W[0])],
                              [(W[0], d(W[3], W[3])), (W[4], d(W[1], W[3], W[9], W[4], None))]), works)
        # the newest list wins, said of a record since merged; a book that is gone or became the collection keeps its line, no link
        self.assertEqual(got, {W[0]: [("t0", W[2]), ("t1", W[3]), ("t2", None), ("t3", None), ("t4", None)]})

    def test_merge_circle_ends(self):
        self.assertEqual(held_books(Conn([(W[1], W[2]), (W[2], W[1])], [(W[1], {"items": [{"title": "a", "work": None}]})]), {W[0]}), {})


class Look(unittest.TestCase):
    def cards(self):
        return {n: {"n": n, "id": W[n], "pid": "p", "who": "a", "title": f"book {n}", "kind": "single", "series": None} for n in range(1, 8)}

    def test_spoilt_differs(self):
        p = {"kind": "S", "name": "x", "items": [[1, 1], [2, 2], [3, 3]]}
        for seed in range(20):
            q = L.spoil(p, self.cards(), random.Random(seed))
            self.assertNotEqual(q["items"], p["items"])
            self.assertEqual(p["items"], [[1, 1], [2, 2], [3, 3]])

    def test_decide(self):
        with tempfile.TemporaryDirectory() as t:
            out = Path(t)
            (out / "c1").mkdir()
            cards = self.cards()
            (out / "cards.jsonl").write_text("\n".join(json.dumps({**c, "part": 1}) for c in cards.values()), encoding="utf-8")
            asked = [{"kind": "S", "name": "one", "items": [[1, 1], [2, 2]], "fake": False},
                     {"kind": "S", "name": "two", "items": [[2, 1], [3, 2]], "fake": False},      # book 2 already has a series
                     {"kind": "S", "name": "bad", "items": [[4, 1], [5, 2]], "fake": True},
                     {"kind": "H", "n": 6, "items": [[1, None], [None, "lost book"]], "fake": False}]
            (out / "asked.jsonl").write_text("\n".join(map(json.dumps, asked)), encoding="utf-8")
            (out / "c1" / "cards.txt").write_text("".join(f"{i}\tx\n" for i in range(1, 5)), encoding="utf-8")
            (out / "c1" / "out.tsv").write_text("1\tYES\n2\tYES\n3\tNO\tswapped\n4\tYES\n", encoding="utf-8")
            L.decide(out)
            lines = [json.loads(x) for x in (out / "apply.jsonl").read_text(encoding="utf-8").splitlines()]
            self.assertEqual([(x["title"], x["works"], x["pos"]) for x in lines if x["action"] == "series_new"], [("one", [W[1], W[2]], [1, 2])])
            self.assertEqual([x["items"] for x in lines if x["action"] == "holds"],
                             [[{"title": "book 1", "work": W[1]}, {"title": "lost book", "work": None}]])
            self.assertIn("two proposals", (out / "parked.tsv").read_text(encoding="utf-8"))

            # the writer has the series: only the missing book is added; a book of another series parks the proposal
            L.decide(out, {("p", "one"): "S"}, {W[1]})
            lines = [json.loads(x) for x in (out / "apply.jsonl").read_text(encoding="utf-8").splitlines()]
            self.assertEqual([(x["series"], x["work"], x["pos"]) for x in lines if x["action"] == "series_add"], [("S", W[2], 2)])
            L.decide(out, {}, {W[1]})
            self.assertIn("another series", (out / "parked.tsv").read_text(encoding="utf-8"))

    def test_new_foreign_writers_are_dealt(self):
        book = lambda lang, pop=1, kind="single": (W[0], "t", None, 2000, kind, "p", "a", pop, None, False, lang)
        self.assertTrue(L.dealt_to([book("en")] * 3, set(), 0))
        self.assertFalse(L.dealt_to([book("en")] * 2, set(), 0))
        self.assertFalse(L.dealt_to([book("bn")] * 3, set(), 0))
        self.assertTrue(L.dealt_to([book("bn")] * 3, {W[0]}, 0))


if __name__ == "__main__":
    unittest.main()
