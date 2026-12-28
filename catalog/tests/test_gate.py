import unittest

from types import SimpleNamespace as Record

from boio_catalog.gate import describe_people, find_people, keys, list_hash, moves


class Gate(unittest.TestCase):
    def test_same_groups_under_new_ids_are_no_move(self):
        self.assertEqual(moves([("a", "x", 5), ("b", "y", 2)]), [])

    def test_a_split_and_a_join(self):
        m = moves([("a", "a", 50), ("a", "b", 55), ("c", "b", 100)])
        self.assertEqual([(x["what"], x["id"], x["moved"]) for x in m], [("join", "b", {"a": 55}), ("split", "a", {"a": 50})])

    def test_asked_for(self):
        pairs = [("a", "a", 5), ("a", "b", 1)]
        self.assertEqual(moves(pairs, touched={("a", "b")}), [])
        self.assertEqual(moves(pairs, decided={"a"}), [])
        self.assertEqual(moves(pairs, decided={"b"}), [])
        self.assertEqual(len(moves(pairs, touched={("a", "a")})), 1)      # a patch on what stayed explains nothing

    def test_equal_halves(self):
        # the changed half is the one that moved, whatever id the build made for it
        for other in ("0", "z"):
            pairs = [("m", "m", 1), ("m", other, 1)]
            self.assertEqual(moves(pairs, touched={("m", other)}), [])
            self.assertEqual(moves(pairs, touched={("m", "m")}), [])
            self.assertEqual([x["moved"] for x in moves(pairs)], [{other: 1}])

    def test_accepting_is_for_one_list(self):
        one = {"person": moves([("a", "x1", 5), ("a", "x2", 1)])}
        again = {"person": moves([("a", "y1", 5), ("a", "y2", 1)])}       # the next build makes other new ids
        more = {"person": moves([("a", "x1", 5), ("a", "x2", 1), ("b", "x3", 5), ("b", "x4", 1)])}
        self.assertEqual(list_hash(one), list_hash(again))
        self.assertNotEqual(list_hash(one), list_hash(more))
        self.assertLess(set(keys(again)), set(keys(more)))                 # one move mended: the rest was read

    def test_people_before_anything_is_staged(self):
        class Conn:
            answers = {"crawl_state": [("2026-12-28",)], "clean.patch": [("nanl", "9")], "catalog.decision": [],
                       "credit_source": [("nanl", "1", "A", "old"), ("nanl", "2", "A", "old"), ("nanl", "3", "B", "old"), ("nanl", "9", "C", "old"),
                                         ("nanl", "4", "gone", "old")]}

            def execute(self, sql, *_):
                rows = next((r for k, r in self.answers.items() if k in sql), [])
                return type("R", (), {"fetchone": lambda _s: rows[0], "fetchall": lambda _s: rows, "__iter__": lambda _s: iter(rows)})()
        cands = [Record(source="nanl", source_id=i, authors=[n], translators=[], editors=[], narrators=[]) for i, n in
                 (("1", "A"), ("2", "A"), ("3", "B"), ("9", "C"), ("4", "other"))]
        found = find_people(Conn(), lambda name, _c: {"A": "old", "B": "b", "C": "c"}.get(name), cands)
        self.assertEqual([(m["what"], m["id"], m["moved"]) for m in found], [("split", "old", {"b": 1})])     # C was patched
        self.assertIn("without: b (1)", describe_people(found, {}))


if __name__ == "__main__":
    unittest.main()
