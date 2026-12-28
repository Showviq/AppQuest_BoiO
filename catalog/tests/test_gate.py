import unittest

from boio_catalog.gate import keys, list_hash, moves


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


if __name__ == "__main__":
    unittest.main()
