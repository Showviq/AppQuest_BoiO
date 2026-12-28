"""What a build does before the gate must leave the live catalog alone, and the quicker copies must answer as the slow ones did."""
import inspect
import re
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from boio_catalog import build as B, dups, series, text  # noqa: E402

LIVE_WRITE = re.compile(r"(?:INSERT INTO|UPDATE|DELETE FROM|_copy\(conn, f?\")\s*catalog\.\w+")


class Stage(unittest.TestCase):
    def test_sets_of_volumes_are_staged(self):
        """The build emptied catalog.set_bundle before the gate had said anything (2026-12-28)."""
        for f in (series.write, B.exclude_unbacked, B.exclude_sets):
            self.assertEqual([m for m in LIVE_WRITE.findall(inspect.getsource(f)) if "set_bundle" in m], [], f.__name__)
        self.assertIn('("set_bundle", ', inspect.getsource(B))

    def test_the_name_of_a_series_does_not_hang_on_the_order_of_rows(self):
        self.assertRegex(inspect.getsource(series.compute), r"WHERE series IS NOT NULL\s+ORDER BY")

    def test_line_endings_are_no_change_of_code(self):
        self.assertIn('replace(b"\\r\\n", b"\\n")', inspect.getsource(B._code))


class GenericTitle(unittest.TestCase):
    def test_same_as_the_slow_one(self):
        words = sorted(text._GENERIC_TITLE_WORDS)
        titles = [None, "", " ", "12", "১২", *words, *(f"{a} {b}" for a, b in zip(words, reversed(words))), *(w.upper() + "!" for w in words),
                  "ছড়া", "ছড়া", "Spoken English 2", "পথের পাঁচালী", "বাংলাদেশের ইতিহাস", "The Alchemist", "গল্প, কবিতা ও গান", "Été"]
        for t in titles:
            self.assertEqual(dups.is_generic_title(t), text.is_generic_title(t), t)
        self.assertIs(B.is_generic_title, dups.is_generic_title)


if __name__ == "__main__":
    unittest.main()
