"""ol_local.index on a dump of a few lines: merged works, readers, editions that name their work."""
import gzip
import json
import sqlite3
import tempfile
import unittest
from pathlib import Path

from boio_catalog import ol_local


class Index(unittest.TestCase):
    def test_small_dump(self):
        def rec(kind, key, **d):
            return "\t".join((f"/type/{kind}", key, "1", "2026-01-01", json.dumps({"key": key, **d})))
        files = {
            "reading-log": ["/works/OL1W\t\\N\tWant to Read\t2026-01-01"] * 3 + ["/works/OL2W\t\\N\tAlready Read\t2026-01-01"] * 3
                           + ["/works/OL3W\t\\N\tWant to Read\t2026-01-01"],
            "redirects": [rec("redirect", "/works/OL2W", location="/works/OL1W")],
            "works": [rec("work", "/works/OL1W", title="One", authors=[{"author": {"key": "/authors/OL9A"}}], covers=[-1, 77]),
                      rec("work", "/works/OL3W", title="Few readers")],
            "editions": [rec("edition", "/books/OL1M", title="One", works=[{"key": "/works/OL1W"}], isbn_13=["978-0-14-044913-6"],
                             languages=[{"key": "/languages/eng"}], lccn=["1"]),
                         rec("edition", "/books/OL2M", title="Uno", works=[{"key": "/works/OL2W"}]),
                         rec("edition", "/books/OL3M", title="Few", works=[{"key": "/works/OL3W"}])],
            "authors": [rec("author", "/authors/OL9A", name="Somebody", remote_ids={"wikidata": "Q1"}), rec("author", "/authors/OL8A", name="Else")],
        }
        with tempfile.TemporaryDirectory() as t:
            d = Path(t)
            for k, v in files.items():
                with gzip.open(d / f"ol_dump_{k}_2026-01-01.txt.gz", "wt", encoding="utf-8") as fh:
                    fh.write("\n".join(v) + "\n")
            ol_local.index(d)
            db = sqlite3.connect(d / "ol.sqlite")
            self.assertEqual(db.execute("SELECT ol, readers, title, authors, cover FROM work").fetchall(), [("OL1W", 6, "One", '["OL9A"]', 77)])
            self.assertEqual(db.execute("SELECT ol, work, isbn, library FROM edition ORDER BY ol").fetchall(),
                             [("OL1M", "OL1W", '["9780140449136"]', 1), ("OL2M", "OL1W", "[]", 0)])
            self.assertEqual(db.execute("SELECT ol, name, wikidata FROM author").fetchall(), [("OL9A", "Somebody", "Q1")])
            db.close()


if __name__ == "__main__":
    unittest.main()
