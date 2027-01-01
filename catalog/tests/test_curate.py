"""Curation tooling (boio_catalog/curate.py): line validation, the confidence policy, evidence
helpers, and (with the DB) apply → idempotent re-apply → revoke, each inside a transaction that is
rolled back, so nothing is left behind. Plain asserts.

    .venv/Scripts/python tests/test_curate.py      (or: python -m unittest discover -s tests)
"""
from __future__ import annotations

import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import psycopg  # noqa: E402

from boio_catalog import curate as C, desk  # noqa: E402
from boio_catalog.db import has_core  # noqa: E402

U = "00000000-0000-0000-0000-00000000000"


def line(**kw):
    return {"reason": "test", "confidence": "high", **kw}


class Pure(unittest.TestCase):
    def test_parse_line(self):
        o = C.parse_line(line(action="decide", ref="review:12", verdict="reject"))
        assert o["ref"] == "review:12"
        o = C.parse_line(line(action="hide", id=U + "1"))
        assert (o["action"], o["field"], o["value"], o["entity_type"]) == ("set", "visibility", "hidden", "work")
        o = C.parse_line(line(action="unlist", id=U + "1"))
        assert o["value"] == "unlisted"
        for bad in (line(action="decide", ref="review:x", verdict="approve"),           # bad ref
                    line(action="decide", ref="review:1", verdict="maybe"),             # bad verdict
                    line(action="merge_work", **{"from": U + "1"}),                     # missing into
                    line(action="merge_work", **{"from": "x", "into": U + "2"}),        # not a uuid
                    line(action="work_wikidata", work=U + "1", qid="X1"),               # bad QID
                    line(action="not_work_wikidata", work=U + "1", qid="X1"),           # bad QID
                    line(action="not_work_wikidata", work=U + "1"),                     # no QID
                    line(action="explode"),                                             # unknown action
                    {"action": "note", "confidence": "high"},                           # no reason
                    line(action="note", reason="two\nlines"),                           # not one line
                    line(action="note", confidence="sure"),                             # bad confidence
                    line(action="patch", source="rokomari", source_id="1", op="set", field="title"),   # no value
                    line(action="patch", source="rokomari", source_id="1", op="move", field="title", value=1)):  # bad op
            with self.assertRaises(C.CurateError):
                C.parse_line(bad)

    def test_policy(self):
        C.check_policy("high", ["merge_work", "hide", "same_person"])
        C.check_policy("medium", ["keep_apart", "not_same_person", "reject", "unlist", "audited_ok"])
        C.check_policy("low", ["leave_open", "skip", "note"])
        for conf, eff in (("medium", "merge_work"), ("medium", "hide"), ("medium", "isbn_same_edition"),
                          ("medium", "translator_credit"), ("low", "reject"), ("low", "keep_apart"), ("low", "audited_ok")):
            with self.assertRaises(C.CurateError):
                C.check_policy(conf, [eff])

    def test_keys(self):
        assert C.pair_keys("person_link:n:a b|n:c|d") == ["n:a b", "n:c|d"]
        assert C.pair_keys("person_wikidata:n:x") == ["n:x"]
        assert C.isbn_dedupe("isbn:9789848946756:rokomari:20161") == ("9789848946756", "rokomari", "20161")
        assert C.isbn_dedupe("isbn:?:ol_edition:/books/OL1M:x") == ("?", "ol_edition", "/books/OL1M:x")

    def test_title_numbers(self):
        assert C.title_numbers("শ্রীকান্ত ২য় পর্ব") == {"2"}
        assert C.title_numbers("শ্রীকান্ত দ্বিতীয় পর্ব") == {"2"}
        assert C.title_numbers("শেষের কবিতা (১৯২৯ - ২০১১)") == set()          # years are not volumes
        assert C.title_numbers("Vol. 03") == {"3"}

    def test_classify(self):
        assert C.classify({"same_title_key": True, "shared_author": ["x"]}) == "likely_duplicate"
        assert C.classify({"phonetic_title": True, "compatible_author": ["x ~ y"]}) == "likely_duplicate"
        assert C.classify({"same_title_key": True, "shared_author": ["x"], "different_numbers": [["1"], ["2"]]}) == "related"
        assert C.classify({"same_title_key": True}) == "same_title_other_author"
        assert C.classify({"romanized_close": True, "title_similarity": 0.41}) == "weak"   # দেশের কবিতা ≠ শেষের কবিতা
        assert C.classify({"title_similarity": 0.6, "shared_author": ["x"]}) == "similar_title_same_author"

    def test_raw_summary(self):
        r = C.raw_summary("nanl", {"ISBN": "978-984-1", "Author": "A", "Book Name (BN)": "বই", "Translator": None})
        assert r == {"title": "বই", "author": "A", "isbn": "978-984-1"}
        r = C.raw_summary("rokomari", {"name": "বই (হার্ডকভার)", "spec": {"ISBN": "1", "Number of Pages": "16"}})
        assert r == {"title": "বই (হার্ডকভার)", "isbn": "1", "pages": "16"}

    def test_coerce(self):
        assert C.coerce("first_year", "১৯৯৮") == 1998
        assert C.coerce("visibility", "hidden") == "hidden"
        assert C.coerce("title", "  x  ") == "x"
        assert C.coerce("title", "") is None
        assert C.coerce("contents", "a\n\n b ") == ["a", "b"]
        for f, v in (("visibility", "gone"), ("kind", "box"), ("first_year", "3000"), ("wikidata_qid", "12")):
            with self.assertRaises(C.CurateError):
                C.coerce(f, v)


def db():
    try:
        c = C.connect()
        c.autocommit = True
        c.execute("SELECT 1 FROM catalog.curation_action LIMIT 1")
        return c
    except Exception:
        return None


CONN = db()


@unittest.skipUnless(CONN, "catalog DB not reachable")
class Live(unittest.TestCase):
    """Everything inside one transaction per test, rolled back at the end."""

    def run_in_tx(self, fn):
        with CONN.transaction() as tx:
            fn(CONN)
            raise psycopg.Rollback(tx)

    def test_isbn_conflict_roundtrip(self):
        def t(conn):
            run = C.run_start(conn, "queue")["run_id"]
            r = C.q1(conn, """SELECT id, dedupe_key, note FROM catalog.review_queue WHERE kind = 'isbn_conflict' AND status = 'open'
                              AND dedupe_key NOT LIKE 'isbn:?:%%' ORDER BY id LIMIT 1""")
            if r is None:
                self.skipTest("the queue has no open item of this kind")
            ref = f"review:{r['id']}"
            res = C.apply_line(conn, line(action="decide", ref=ref, verdict="reject", reason="same book", pattern="p"), run)
            assert res["ok"] and res["effects"] == ["isbn_same_edition"], res
            d = C.q1(conn, "SELECT * FROM catalog.decision WHERE id = %s", (res["decisions"][0],))
            isbn, source, sid = C.isbn_dedupe(r["dedupe_key"])
            # the admin UI's row (review.ts decideReview, isbn_conflict reject)
            assert (d["kind"], d["subject_type"], d["source"], d["decided_by"], d["note"]) == \
                   ("isbn_same_edition", "edition", ref, "ai-curator", "same book")
            assert d["data"] == {"isbn": isbn, "source": source, "source_id": sid}
            kept = C.q1(conn, "SELECT id FROM catalog.edition WHERE isbn13 = %s", (isbn,))
            if not kept:   # no registry record: another edition may hold it as claimed
                split_ed = C.key_ids(conn, "edition", [f"src:{source}:{sid}"]).get(f"src:{source}:{sid}")
                kept = C.q1(conn, """SELECT entity_id id FROM catalog.identifier WHERE entity_type = 'edition' AND scheme = 'isbn_claimed'
                                     AND value = %s AND entity_id IS DISTINCT FROM %s::uuid ORDER BY entity_id LIMIT 1""", (isbn, split_ed))
            assert (kept and d["subject_id"] == kept["id"]) or (not kept and d["subject_id"] is None)
            q = C.q1(conn, "SELECT status, decided_by, note FROM catalog.review_queue WHERE id = %s", (r["id"],))
            assert (q["status"], q["decided_by"], q["note"]) == ("rejected", "ai-curator", "same book")
            a = C.q1(conn, "SELECT * FROM catalog.curation_action WHERE id = %s", (res["action_id"],))
            assert (a["action"], a["queue_id"], a["decision_id"], a["pattern"], a["run_id"]) == \
                   ("isbn_same_edition", r["id"], d["id"], "p", run)
            assert C.q1(conn, "SELECT action FROM catalog.edit_log WHERE ref = %s ORDER BY id DESC LIMIT 1", (ref,))["action"] == "reject"
            # idempotent
            again = C.apply_line(conn, line(action="decide", ref=ref, verdict="reject"), run)
            assert again.get("noop"), again
            # revoke = the UI's Undo
            out = C.cmd_revoke(conn, None, res["action_id"])
            assert out["revoked"] == 1, out
            assert C.q1(conn, "SELECT revoked_at FROM catalog.decision WHERE id = %s", (d["id"],))["revoked_at"]
            q = C.q1(conn, "SELECT status, decided_by, note FROM catalog.review_queue WHERE id = %s", (r["id"],))
            assert (q["status"], q["decided_by"], q["note"]) == ("open", None, r["note"])
            s = C.run_finish(conn, run, "journal/test.md")["summary"]
            assert s["actions"] == 0 and s["revoked"] == 1
        self.run_in_tx(t)

    def test_unresolved_isbn_payload(self):
        """Payload ISBN "?" (build lost it): the real ISBN is resolved from the split record."""
        def t(conn):
            r = C.q1(conn, "SELECT id FROM catalog.review_queue WHERE kind = 'isbn_conflict' AND status = 'open' AND dedupe_key LIKE 'isbn:?:%%' LIMIT 1")
            if not r:
                return
            res = C.apply_line(conn, line(action="decide", ref=f"review:{r['id']}", verdict="reject"), None)
            d = C.q1(conn, "SELECT data FROM catalog.decision WHERE id = %s", (res["decisions"][0],))
            assert d["data"]["isbn"] not in ("?", None) and len(d["data"]["isbn"]) == 13, d
        self.run_in_tx(t)

    def test_policy_blocks_medium_merge_and_direct_merge_revokes(self):
        def t(conn):
            run = C.run_start(conn, "probe")["run_id"]
            w = C.q(conn, "SELECT work_id::text id FROM serving.book_search ORDER BY popularity DESC NULLS LAST LIMIT 2")
            with self.assertRaises(C.CurateError):
                C.apply_line(conn, line(action="merge_work", confidence="medium", **{"from": w[1]["id"], "into": w[0]["id"]}), run)
            assert not C.q1(conn, "SELECT 1 x FROM catalog.curation_action WHERE run_id = %s", (run,))   # rolled back
            res = C.apply_line(conn, line(action="merge_work", **{"from": w[1]["id"], "into": w[0]["id"]}), run)
            d = C.q1(conn, "SELECT * FROM catalog.decision WHERE id = %s", (res["decisions"][0],))
            assert (d["kind"], str(d["subject_id"]), str(d["object_id"]), d["source"]) == \
                   ("merge_work", w[1]["id"], w[0]["id"], f"curation:{res['action_id']}")
            assert C.q1(conn, "SELECT result FROM catalog.curation_audit WHERE entity_type = 'work' AND entity_id = %s", (w[0]["id"],))["result"] == "fixed"
            assert C.apply_line(conn, line(action="merge_work", **{"from": w[1]["id"], "into": w[0]["id"]}), run).get("noop")
            with self.assertRaises(C.CurateError):   # contradicting decision
                C.apply_line(conn, line(action="not_same_work", a=w[0]["id"], b=w[1]["id"]), run)
            C.cmd_revoke(conn, run, None)
            assert C.q1(conn, "SELECT revoked_at FROM catalog.decision WHERE id = %s", (d["id"],))["revoked_at"]
            assert not C.q1(conn, "SELECT 1 x FROM catalog.curation_audit WHERE run_id = %s", (run,))
        self.run_in_tx(t)

    def test_hide_override_and_revert(self):
        def t(conn):
            w = C.q1(conn, "SELECT id::text, visibility FROM catalog.work WHERE visibility = 'listed' LIMIT 1")
            res = C.apply_line(conn, line(action="hide", id=w["id"]), None)
            o = C.q1(conn, "SELECT * FROM catalog.override WHERE id = %s", (res["overrides"][0],))
            assert (o["field"], o["value"], o["old_value"], o["source"], o["editor"]) == \
                   ("visibility", "hidden", "listed", f"curation:{res['action_id']}", "ai-curator")
            assert C.q1(conn, "SELECT visibility FROM catalog.work WHERE id = %s", (w["id"],))["visibility"] == "hidden"
            C.cmd_revoke(conn, None, res["action_id"])
            assert C.q1(conn, "SELECT visibility FROM catalog.work WHERE id = %s", (w["id"],))["visibility"] == "listed"
            assert not C.q1(conn, "SELECT 1 x FROM catalog.override WHERE id = %s", (o["id"],))
        self.run_in_tx(t)

    def test_staff_note_duplicate(self):
        def t(conn):
            # any title held by two works (a fixed one, শেষের কবিতা, was merged by curation)
            w = C.q(conn, """SELECT work_id::text id FROM serving.book_search WHERE title = (
                                SELECT title FROM serving.book_search WHERE visibility = 'listed'
                                GROUP BY title HAVING count(*) = 2 ORDER BY max(edition_count) DESC LIMIT 1)
                             ORDER BY edition_count DESC LIMIT 2""")
            s = C.q1(conn, """INSERT INTO catalog.suggestion (entity_type, entity_id, reason, target_id, note, is_staff)
                              VALUES ('work', %s, 'duplicate', %s, 'same Tagore novel', true) RETURNING id""", (w[1]["id"], w[0]["id"]))
            notes = C.cmd_notes(conn, 5, False)
            it = next(i for i in notes["items"] if i["ref"] == f"suggestion:{s['id']}")
            assert it["kind"] == "staff_note" and it["entity"]["work"]["id"] == w[1]["id"] and it["target"]["id"] == w[0]["id"]
            ref = f"suggestion:{s['id']}"
            res = C.apply_line(conn, line(action="decide", ref=ref, verdict="approve", pattern="misspelled-original-author"), None)
            d = C.q1(conn, "SELECT * FROM catalog.decision WHERE id = %s", (res["decisions"][0],))
            assert (d["kind"], str(d["subject_id"]), str(d["object_id"]), d["source"]) == ("merge_work", w[1]["id"], w[0]["id"], ref)
            g = C.q1(conn, "SELECT status, decided_by, pattern FROM catalog.suggestion WHERE id = %s", (s["id"],))
            assert (g["status"], g["decided_by"], g["pattern"]) == ("accepted", "ai-curator", "misspelled-original-author")
            C.cmd_revoke(conn, None, res["action_id"])
            assert C.q1(conn, "SELECT status FROM catalog.suggestion WHERE id = %s", (s["id"],))["status"] == "open"
        self.run_in_tx(t)

    def test_leave_open_is_not_served_again(self):
        def t(conn):
            b = C.cmd_queue(conn, "part_of", 1, None, False, ["open"])
            if not b["items"]:   # data-dependent: every open part_of item already left open by a run
                self.skipTest("no unserved open part_of item in the database")
            ref = b["items"][0]["ref"]
            res = C.apply_line(conn, line(action="decide", ref=ref, verdict="open", confidence="low", reason="unsure"), None)
            assert res["effects"] == ["leave_open"]
            assert C.q1(conn, "SELECT note FROM catalog.review_queue WHERE id = %s", (int(ref.split(":")[1]),))["note"].startswith("[ai-curator, low]")
            again = C.cmd_queue(conn, "part_of", 50, None, False, ["open"])
            assert ref not in [i["ref"] for i in again["items"]]
            with self.assertRaises(C.CurateError):   # low confidence cannot decide
                C.apply_line(conn, line(action="decide", ref=ref, verdict="reject", confidence="low"), None)
        self.run_in_tx(t)

    def test_translator_author_needs_people(self):
        """review.ts: only the ticked credited people become translators (data.person_ids)."""
        def t(conn):
            r = C.q1(conn, """SELECT q.id, e.work_id::text sw FROM catalog.review_queue q JOIN catalog.edition e ON e.id = (q.payload->>'edition')::uuid
                              WHERE q.kind = 'translator_author' AND q.status = 'open' ORDER BY q.id LIMIT 1""")
            if r is None:
                self.skipTest("the queue has no open item of this kind")
            target = C.q1(conn, "SELECT work_id::text id FROM serving.book_search WHERE work_id <> %s ORDER BY popularity DESC NULLS LAST LIMIT 1", (r["sw"],))["id"]
            ref = f"review:{r['id']}"
            with self.assertRaises(C.CurateError):
                C.apply_line(conn, line(action="decide", ref=ref, verdict="approve", choice=target), None)
            with self.assertRaises(C.CurateError):
                C.apply_line(conn, line(action="decide", ref=ref, verdict="approve", choice=target, people=[U + "9"]), None)
            res = C.apply_line(conn, line(action="decide", ref=ref, verdict="approve", choice=target, people="all"), None)
            d = C.q1(conn, "SELECT * FROM catalog.decision WHERE id = %s", (res["decisions"][0],))
            credited = {x["id"] for x in C.q(conn, """SELECT DISTINCT c.person_id::text id FROM catalog.edition e JOIN catalog.contribution c
                                                     ON c.edition_id = e.id WHERE e.work_id = %s AND c.role = 'author'""", (r["sw"],))}
            assert (d["kind"], str(d["subject_id"]), str(d["object_id"])) == ("translator_credit", r["sw"], target)
            assert set(d["data"]["person_ids"]) == credited and d["data"]["edition_id"]
        self.run_in_tx(t)

    def test_series_staff_note_and_direct_ref(self):
        def t(conn):
            ser = C.q1(conn, "SELECT id::text FROM catalog.series LIMIT 1")
            s = C.q1(conn, """INSERT INTO catalog.suggestion (entity_type, entity_id, reason, note, is_staff)
                              VALUES ('series', %s, 'staff_note', 'volume 3 is missing', true) RETURNING id""", (ser["id"],))
            it = next(i for i in C.cmd_notes(conn, 5, False)["items"] if i["ref"] == f"suggestion:{s['id']}")
            assert it["kind"] == "staff_note" and it["entity"]["id"] == ser["id"] and "entries" in it["entity"]
            w = C.q1(conn, "SELECT id::text FROM catalog.work WHERE visibility = 'listed' LIMIT 1")
            d = C.apply_line(conn, line(action="unlist", id=w["id"], ref=f"suggestion:{s['id']}", confidence="medium"), None)
            a = C.q1(conn, "SELECT suggestion_id, reason FROM catalog.curation_action WHERE id = %s", (d["action_id"],))
            assert a["suggestion_id"] is None and a["reason"].endswith(f"(re suggestion:{s['id']})")
            res = C.apply_line(conn, line(action="decide", ref=f"suggestion:{s['id']}", verdict="approve"), None)
            assert res["effects"] == ["note_resolved"]
            assert C.q1(conn, "SELECT status FROM catalog.suggestion WHERE id = %s", (s["id"],))["status"] == "accepted"
        self.run_in_tx(t)


    # ── clean.patch (docs/catalog/overview.md "Source records") ──
    def _patches(self, conn, tag):
        return C.q(conn, "SELECT * FROM clean.patch WHERE tag = %s ORDER BY id", (tag,))

    def test_split_edition(self):
        def t(conn):
            r = C.q1(conn, """SELECT e.work_id::text w, min(i.value) sid, count(DISTINCT e.id) n FROM catalog.edition e
                                   JOIN catalog.identifier i ON i.entity_type = 'edition' AND i.entity_id = e.id AND i.scheme = 'rokomari_id'
                                   WHERE NOT EXISTS (SELECT 1 FROM catalog.decision d WHERE d.kind = 'split_edition' AND d.object_id = e.work_id)
                                   GROUP BY 1 HAVING count(DISTINCT e.id) BETWEEN 2 AND 5 LIMIT 1""", ())
            if not r:
                self.skipTest("no work with two editions")
            o = line(action="split_edition", work=r["w"], editions=["rokomari:" + r["sid"]])
            res = C.apply_line(conn, o, None)
            d = C.q1(conn, "SELECT kind, object_id::text w FROM catalog.decision WHERE id = %s", (res["decisions"][0],))
            assert d == {"kind": "split_edition", "w": r["w"]}
            every = [x["e"] for x in C.q(conn, "SELECT id::text e FROM catalog.edition WHERE work_id = %s", (r["w"],))]
            for bad in ({"editions": every}, {"editions": ["rokomari:0"]}, {"editions": []}, {"into": r["w"]}):
                with self.assertRaises(C.CurateError):
                    C.apply_line(conn, {**o, "reason": "bad", **bad}, None)
        self.run_in_tx(t)

    def test_patch_line_and_revoke(self):
        def t(conn):
            r = C.q1(conn, "SELECT source, source_id FROM clean.record WHERE source = 'rokomari' LIMIT 1")
            if not r:
                self.skipTest("no clean records")
            res = C.apply_line(conn, line(action="patch", op="set", field="subtitle", value="x", **r), None)
            tag = f"curation:{res['action_id']}"
            ps = self._patches(conn, tag)
            assert [(p["op"], p["field"], p["value"], p["revoked_at"]) for p in ps] == [("set", "subtitle", "x", None)]
            assert C.apply_line(conn, line(action="patch", op="set", field="subtitle", value="x", **r), None)["noop"]
            with self.assertRaises(C.CurateError):
                C.apply_line(conn, line(action="patch", op="set", field="no_such", value=1, **r), None)
            C.cmd_revoke(conn, None, res["action_id"])
            assert all(p["revoked_at"] for p in self._patches(conn, tag))
        self.run_in_tx(t)

    def test_cover_block_writes_patches(self):
        def t(conn):
            w = C.q1(conn, """SELECT e.work_id::text AS work, cv.url FROM catalog.cover cv JOIN catalog.edition e ON e.id = cv.edition_id
                              JOIN catalog.identifier i ON i.entity_type = 'edition' AND i.entity_id = e.id AND i.scheme = 'ol_edition'
                              JOIN clean.record r ON r.source = 'ol_edition' AND r.source_id = i.value AND r.data->>'cover' = cv.url
                              LIMIT 1""")
            if not w:
                self.skipTest("no traced cover")
            res = C.apply_line(conn, line(action="cover_block", **w), None)
            assert res["patches"] and not res["decisions"]
            ps = self._patches(conn, f"curation:{res['action_id']}")
            assert {(p["op"], p["field"], p["value"]) for p in ps} == {("set", "cover", None)}
            assert not C.q1(conn, "SELECT 1 x FROM catalog.cover WHERE url = %s", (w["url"],))
            C.cmd_revoke(conn, None, res["action_id"])
            assert all(p["revoked_at"] for p in self._patches(conn, f"curation:{res['action_id']}"))
        self.run_in_tx(t)

    def test_drop_credit_writes_what_the_pages_read(self):
        def t(conn):
            cs = C.q1(conn, """SELECT e.work_id::text AS work, cs.person_id::text AS person FROM catalog.credit_source cs
                               JOIN catalog.edition e ON e.id = cs.edition_id WHERE cs.role = 'author' LIMIT 1""")
            if not cs:
                self.skipTest("catalog.credit_source empty (filled by build)")
            res = C.apply_line(conn, line(action="drop_credit", **cs), None)
            if has_core(conn):      # pages take credits from the core: the desk takes the decision in, and the name is off the book
                assert res["decisions"] and not res["patches"]
                desk.intake(conn)
                assert not C.q1(conn, """SELECT 1 x FROM core.credit c JOIN core.record_link l USING (source, source_id) JOIN core.edition e ON e.id = l.edition_id
                                         WHERE e.work_id = %s AND c.person_id = %s AND c.role = 'author'""", (cs["work"], cs["person"]))
                return
            assert res["patches"] and not res["decisions"]
            ps = self._patches(conn, f"curation:{res['action_id']}")
            assert {(p["op"], p["field"]) for p in ps} == {("drop", "authors")}
            # a person no record credits on this work: the old decision
            other = C.q1(conn, """SELECT id::text FROM catalog.person p WHERE NOT EXISTS (SELECT 1 FROM catalog.credit_source c
                                  JOIN catalog.edition e ON e.id = c.edition_id WHERE c.person_id = p.id AND e.work_id = %s) LIMIT 1""",
                         (cs["work"],))
            res2 = C.apply_line(conn, line(action="drop_credit", work=cs["work"], person=other["id"]), None)
            assert res2["decisions"] and not res2["patches"]
        self.run_in_tx(t)


if __name__ == "__main__":
    unittest.main(verbosity=2)
