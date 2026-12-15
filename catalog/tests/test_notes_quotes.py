"""Knowledge-notes facts (D-054) pass the quote check only when both blind readers state them."""
import json
import tempfile
import unittest
from pathlib import Path

from boio_catalog.enrich import cmd_quotes


class NotesQuotes(unittest.TestCase):
    def run_quotes(self, fact):
        with tempfile.TemporaryDirectory() as d:
            works = [{"id": "w1", "facts": [{"id": "f1", "fact": "Title: X", "src": "catalog"}],
                      "sources": {"notes_a": "- A science fiction novel for teenagers.\n- Set on Mars.",
                                  "notes_b": "- Science fiction for teenage readers.\n- The story takes place on Mars."}}]
            Path(d, "works.json").write_text(json.dumps(works), encoding="utf-8")
            Path(d, "drafts.json").write_text(json.dumps([{"type": "work", "id": "w1", "bn": "x", "en": "x",
                                                           "facts": [{"id": "f1"}, fact]}]), encoding="utf-8")
            cmd_quotes(str(Path(d, "drafts.json")), d, str(Path(d, "out.json")))
            return json.loads(Path(d, "out.json").read_text(encoding="utf-8"))[0]["facts"]

    def test_both_readers(self):
        kept = self.run_quotes({"fact": "Science fiction for teenagers", "src": "notes",
                                "quote": "A science fiction novel for teenagers", "quote_b": "Science fiction for teenage readers"})
        self.assertEqual(len(kept), 2)

    def test_one_reader_only(self):
        kept = self.run_quotes({"fact": "Set on Mars", "src": "notes", "quote": "A science fiction novel for teenagers",
                                "quote_b": "Set on the planet Venus today"})
        self.assertEqual([f.get("id") for f in kept], ["f1"])

    def test_catalog_facts_always_given(self):
        with tempfile.TemporaryDirectory() as d:
            works = [{"id": "w1", "facts": [{"id": "f1", "fact": "Title: X", "src": "catalog"},
                                            {"id": "f2", "fact": "Main author(s): এ / A", "src": "catalog"},
                                            {"id": "f3", "fact": "Genre: novel", "src": "wikidata P136"}]}]
            Path(d, "works.json").write_text(json.dumps(works), encoding="utf-8")
            Path(d, "drafts.json").write_text(json.dumps([{"type": "work", "id": "w1", "bn": "x", "en": "x",
                                                           "facts": [{"id": "f1"}]}]), encoding="utf-8")
            cmd_quotes(str(Path(d, "drafts.json")), d, str(Path(d, "out.json")))
            kept = json.loads(Path(d, "out.json").read_text(encoding="utf-8"))[0]["facts"]
        self.assertEqual([f["id"] for f in kept], ["f1", "f2"])   # an uncited non-catalog fact stays out

    def test_missing_quote_b(self):
        kept = self.run_quotes({"fact": "Set on Mars", "src": "notes", "quote": "A science fiction novel for teenagers"})
        self.assertEqual(len(kept), 1)


if __name__ == "__main__":
    unittest.main()
