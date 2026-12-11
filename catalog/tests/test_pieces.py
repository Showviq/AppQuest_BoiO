"""Pure parts of pieces.py (RULES.md "Pieces")."""
import unittest

from boio_catalog.pieces import _kind, piece_id


class PiecesTest(unittest.TestCase):
    def test_kind(self):
        self.assertEqual(_kind(["poem"]), "poem")
        self.assertEqual(_kind(["story", "novella"]), "novella")   # a novella also typed short story
        self.assertIsNone(_kind(["poem", "story"]))                # other mixes are skipped
        self.assertIsNone(_kind([]))

    def test_id_is_stable(self):
        self.assertEqual(piece_id("Q3349436"), piece_id("Q3349436"))
        self.assertNotEqual(piece_id("Q3349436"), piece_id("Q4904228"))


if __name__ == "__main__":
    unittest.main()
