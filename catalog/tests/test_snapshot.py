"""Snapshot tooling (boio_catalog/snapshot.py, docs/operations/release-catalog.md): the 3-way merge rules and the
DDL rewriting. No database needed; the end-to-end run is described in docs/operations/release-catalog.md.

    .venv/Scripts/python -m unittest tests.test_snapshot
"""
from __future__ import annotations

import os
import re
import sys
import unittest
from pathlib import Path

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from boio_catalog import snapshot
from boio_catalog.snapshot import (OPTIONAL, READ, column_sql, pk_of, pull_action, push_action, retarget_function,  # noqa: E402
                                   retarget_index, row_hash, staging, suggestion_action)

COLS = ["id", "status", "note"]
A = {"id": 1, "status": "open", "note": None}
B = {"id": 1, "status": "accepted", "note": "ok"}
C = {"id": 1, "status": "rejected", "note": "no"}
h = lambda r: row_hash(r, COLS)  # noqa: E731


class Extra(unittest.TestCase):
    """What the app reads from work.extra and edition.extra has to be in the file: the live site had no volumes until 2027-01."""

    def test_every_key_the_app_reads_is_shipped(self):
        src = Path(__file__).resolve().parents[2] / "src"
        read = {k for f in src.rglob("*.ts") for k in re.findall(r"""\bextra\s*(?:->>?|\?)\s*'(\w+)'""", f.read_text(encoding="utf-8"))}
        self.assertIn("one_book", read)
        self.assertEqual(read, {k for keys in snapshot.EXTRA.values() for k in keys})


class Hash(unittest.TestCase):
    def test_only_listed_columns_and_key_order(self):
        self.assertEqual(row_hash({"note": None, "status": "open", "id": 1, "extra_prod_col": 5}, COLS), h(A))
        self.assertNotEqual(h(A), h(B))
        self.assertIsNone(row_hash(None, COLS))

    def test_nested_json_is_canonical(self):
        cols = ["id", "payload"]
        self.assertEqual(row_hash({"id": 1, "payload": {"a": 1, "b": [1, 2]}}, cols),
                         row_hash({"id": 1, "payload": {"b": [1, 2], "a": 1}}, cols))

    def test_pk(self):
        self.assertEqual(pk_of({"entity_type": "person", "entity_id": "x", "user_id": "u", "z": 1},
                               ["entity_type", "entity_id", "user_id"]), '["person", "x", "u"]')


class PullSuggestions(unittest.TestCase):
    """suggestion_action(prod, local, base, cols)."""

    def test_new_and_unchanged(self):
        self.assertEqual(suggestion_action(A, None, None, COLS), "take_prod")
        self.assertEqual(suggestion_action(A, A, None, COLS), "same")

    def test_decided_here_is_not_reopened(self):
        self.assertEqual(suggestion_action(A, B, None, COLS), "keep_local")    # no merge base yet
        self.assertEqual(suggestion_action(A, B, A, COLS), "keep_local")

    def test_note_on_open_report_is_kept(self):
        self.assertEqual(suggestion_action(A, {**A, "note": "curator's note"}, None, COLS), "keep_local")

    def test_decided_in_prod(self):
        self.assertEqual(suggestion_action(B, A, None, COLS), "take_prod")
        self.assertEqual(suggestion_action(B, C, A, COLS), "take_prod")        # both decided: prod wins


class OutOfDate(unittest.TestCase):
    """An older state of our own row never comes back over the newer one."""

    def test_older_rows_stay_away(self):
        old = snapshot.out_of_date
        open_, done = {"id": 5, "decided_at": None}, {"id": 5, "decided_at": "2026-12-22T01:25:45+00:00"}
        self.assertTrue(old(open_, done, None))                         # answered here, still open there
        self.assertTrue(old({"id": 5}, None, None))                     # made here, gone here
        self.assertFalse(old(done, open_, None))                        # answered there
        self.assertFalse(old({"id": snapshot.PROD_ID_BASE + 1}, None, None))     # made there
        self.assertFalse(old({**done, "revoked_at": "2026-12-23T01:00:00+00:00"}, done, None))   # undone there later
        self.assertFalse(old(None, done, done))                         # deleted there


class Pull(unittest.TestCase):
    """pull_action(prod, local, base)."""

    def test_unchanged(self):
        self.assertEqual(pull_action(h(A), h(A), h(A)), "same")
        self.assertEqual(pull_action(None, None, h(A)), "same")          # deleted on both sides

    def test_prod_changed(self):
        self.assertEqual(pull_action(h(B), h(A), h(A)), "take_prod")     # staff decided in prod
        self.assertEqual(pull_action(h(B), None, None), "take_prod")     # new prod row (id ≥ PROD_ID_BASE)
        self.assertEqual(pull_action(None, h(A), h(A)), "take_prod")     # deleted in prod (undo)

    def test_local_changed(self):
        self.assertEqual(pull_action(h(A), h(B), h(A)), "keep_local")    # AI curator decided locally
        self.assertEqual(pull_action(None, h(B), None), "keep_local")    # new local row, not pushed yet
        self.assertEqual(pull_action(h(A), None, h(A)), "keep_local")    # deleted locally

    def test_both_changed(self):
        self.assertEqual(pull_action(h(B), h(B), h(A)), "same")          # same change: no conflict
        self.assertEqual(pull_action(h(B), h(C), h(A)), "conflict")      # prod wins
        self.assertEqual(pull_action(h(B), h(C), None), "conflict")      # same new key on both sides


class Push(unittest.TestCase):
    """push_action(prod now, local, base) at load time."""

    def test_apply_when_prod_untouched(self):
        self.assertEqual(push_action(h(A), h(B), h(A)), "apply")
        self.assertEqual(push_action(None, h(B), None), "apply")         # first deploy / new local row
        self.assertEqual(push_action(h(A), None, h(A)), "apply")         # local delete

    def test_idempotent(self):
        self.assertEqual(push_action(h(B), h(B), h(A)), "same")          # loaded twice
        self.assertEqual(push_action(None, None, h(A)), "same")

    def test_prod_changed_since_pull_wins(self):
        self.assertEqual(push_action(h(C), h(B), h(A)), "conflict")
        self.assertEqual(push_action(h(C), h(B), None), "conflict")
        self.assertEqual(push_action(None, h(B), h(A)), "conflict")      # deleted in prod meanwhile


class TestAccounts(unittest.TestCase):
    def test_their_rows_stay_local(self):
        self.assertTrue(snapshot.by_test_user({"entity_id": "p", "user_id": "t1"}, {"t1"}))
        self.assertTrue(snapshot.by_test_user({"reporter_id": "t1"}, {"t1"}))
        self.assertFalse(snapshot.by_test_user({"entity_id": "p", "user_id": "u"}, {"t1"}))
        self.assertFalse(snapshot.by_test_user({"id": 1}, {"t1"}))


class Shipped(unittest.TestCase):
    """Pieces and trivia reach production: live rows only, texts only while public domain."""

    def test_pieces_and_trivia(self):
        where = {t: w or "" for _, t, w, _ in READ}
        for t in ("piece", "piece_in", "piece_text", "piece_audio", "trivia"):
            self.assertIn("revoked_at IS NULL", where[t], t)
            self.assertIn(t, OPTIONAL)
        for t in ("piece_text", "piece_audio"):
            self.assertIn("public_domain", where[t], t)


class Ddl(unittest.TestCase):
    T = {"catalog": "catalog__snap_x", "serving": "serving__snap_x"}

    def test_index(self):
        self.assertEqual(retarget_index("CREATE INDEX series_title_trgm ON catalog.series USING gin (norm(title) gin_trgm_ops)", self.T),
                         "CREATE INDEX series_title_trgm ON catalog__snap_x.series USING gin (norm(title) gin_trgm_ops)")
        self.assertEqual(retarget_index("CREATE UNIQUE INDEX book_search_pk ON serving.book_search USING btree (work_id)", self.T),
                         "CREATE UNIQUE INDEX book_search_pk ON serving__snap_x.book_search USING btree (work_id)")
        # only the table reference moves, a predicate mentioning catalog. stays
        self.assertIn("WHERE (x = 'catalog.y'::text)",
                      retarget_index("CREATE INDEX i ON catalog.t USING btree (x) WHERE (x = 'catalog.y'::text)", self.T))

    def test_function(self):
        d = "CREATE OR REPLACE FUNCTION catalog.norm(t text)\n AS $f$ SELECT catalog.unaccent_imm(lower(t)) $f$"
        self.assertEqual(retarget_function(d, "catalog__s"),
                         "CREATE OR REPLACE FUNCTION catalog__s.norm(t text)\n AS $f$ SELECT catalog__s.unaccent_imm(lower(t)) $f$")
        self.assertEqual(retarget_function("CREATE FUNCTION serving.daily_cover() AS $$ SELECT serving.daily_pick(catalog.norm(x)) $$", "catalog__s", "serving__s"),
                         "CREATE FUNCTION serving__s.daily_cover() AS $$ SELECT serving__s.daily_pick(catalog__s.norm(x)) $$")
        self.assertIn("public.unaccent('public.unaccent'", retarget_function("SELECT public.unaccent('public.unaccent'::regdictionary, t)", "x"))

    def test_columns(self):
        self.assertEqual(column_sql({"name": "position", "type": "integer", "notnull": True, "default": "0"}),
                         '"position" integer DEFAULT 0 NOT NULL')
        self.assertEqual(column_sql({"name": "id", "type": "bigint", "notnull": True,
                                     "default": "nextval('suggestion_id_seq'::regclass)"}), '"id" bigint NOT NULL')

    def test_staging_names_fit(self):
        cs, ss = staging("snap_20261210_092040")
        self.assertEqual((cs, ss), ("catalog__snap_20261210_092040", "serving__snap_20261210_092040"))
        self.assertLessEqual(len(staging("x" * 41)[0]), 63)


if __name__ == "__main__":
    unittest.main()
