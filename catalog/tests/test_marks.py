"""Where a book with a person's mark shows (docs/catalog/types.md "Controversial and offensive")."""
import unittest
from types import SimpleNamespace

from boio_catalog.formulas import listing


class Marks(unittest.TestCase):
    def test_the_mark_decides_where_it_shows(self):
        eds = [({"title": "একটি বই", "lang": "bn"}, [SimpleNamespace(source="nanl", subjects=[])], ["9789840000000"])]
        at = lambda *said: listing("একটি বই", eds, [None], set(), said)
        self.assertEqual(at(None), ("listed", None))
        self.assertEqual(at("controversial"), ("unlisted", "controversial"))
        self.assertEqual(at("offensive"), ("hidden", "offensive"))


if __name__ == "__main__":
    unittest.main()
