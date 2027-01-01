"""What an owner or a librarian wrote by hand for a page: the about text and the contents.

    .venv/Scripts/python tests/test_decisions.py      (or: python -m unittest discover -s tests)
"""

import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from boio_catalog.formulas import contents_lines, description_value  # noqa: E402


class OverrideValueTest(unittest.TestCase):
    def test_description(self):
        assert description_value({"text": " Own words ", "source": "author", "url": None}) == ("Own words", "author", None)
        assert description_value({"text": "x", "source": "elsewhere", "url": "javascript:1"}) == ("x", "librarian", None)
        assert description_value({"text": None, "source": None}) is None      # back to the pipeline
        assert description_value(None) is None
        assert description_value("hand-written") == ("hand-written", "librarian", None)

    def test_contents(self):
        assert contents_lines(["  এক ", "", "দুই"]) == ["এক", "দুই"]
        assert contents_lines([]) == [] and contents_lines("x") == []


if __name__ == "__main__":
    unittest.main()
