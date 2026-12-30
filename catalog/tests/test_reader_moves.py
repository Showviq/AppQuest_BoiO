"""Readers' rows follow a merge and go back when it is undone (db/migrations/0027). Runs on a database with readers and a core in it
(the catalog; or a copy, CORE_TRIAL_DB), inside a transaction that is rolled back; skipped without one."""
import os
import random
import unittest
from pathlib import Path

import psycopg

from boio_catalog import desk
from boio_catalog.core_fill import copy_of
from boio_catalog.db import connect

NAME = os.environ.get("CORE_TRIAL_DB")
open_db = lambda: copy_of(NAME) if NAME else connect()
SQL = Path(__file__).parents[2] / "db" / "migrations" / "0027_moves_that_undo.sql"
SKIP = {"updated_at", "feed_at"}


class ReaderMoves(unittest.TestCase):
    def setUp(self):
        try:
            self.cm = open_db()
            self.c = self.cm.__enter__()
        except (psycopg.OperationalError, SystemExit) as e:
            self.skipTest(f"no such database: {e}")
        self.addCleanup(self.c.close)
        self.addCleanup(self.c.rollback)
        if not self.c.execute("SELECT to_regclass('desk.change_set')").fetchone()[0]:
            self.skipTest("no core here")
        if not self.c.execute("SELECT to_regclass('ops.id_move')").fetchone()[0]:
            self.c.execute(SQL.read_text(encoding="utf-8"))
        self.c.execute("SELECT ops.reconcile_catalog_ids()")
        self.tables = [t for (t,) in self.c.execute("SELECT DISTINCT tbl FROM ops.id_ref ORDER BY 1")] + ["library.work_stats"]

    def state(self):
        out = {}
        for t in self.tables:
            rows = self.c.execute(f"SELECT to_jsonb(t) FROM {t} t").fetchall()
            out[t] = sorted(str(sorted((k, v) for k, v in r.items() if k not in SKIP)) for (r,) in rows)
        return out

    def same(self, a, b):
        for t in self.tables:
            if a[t] != b[t]:
                self.fail(f"{t}: {len(set(a[t]) - set(b[t]))} rows lost, {len(set(b[t]) - set(a[t]))} new, e.g.\n{sorted(set(a[t]) - set(b[t]))[:2]}\n{sorted(set(b[t]) - set(a[t]))[:2]}")

    def join(self, kind, old, new):
        self.c.execute("UPDATE catalog.redirect SET new_id = %s WHERE new_id = %s", (new, old))
        self.c.execute("INSERT INTO catalog.redirect (entity_type, old_id, new_id) VALUES (%s, %s, %s)", (kind, old, new))

    def go(self):
        return self.c.execute("SELECT ops.reconcile_catalog_ids()").fetchone()[0]

    def test_there_and_back(self):
        rnd, moved = random.Random(7), 0
        held = {
            "work": "SELECT DISTINCT e.work_id::text FROM library.entry e JOIN catalog.work w ON w.id = e.work_id",
            "series": "SELECT DISTINCT series_id::text FROM (SELECT series_id FROM library.series_heart UNION SELECT series_id FROM library.series_review) x JOIN catalog.series s ON s.id = x.series_id",
            "person": "SELECT DISTINCT entity_id::text FROM social.entity_follow f JOIN catalog.person s ON s.id = f.entity_id WHERE entity_type = 'person'",
            "publisher": "SELECT DISTINCT entity_id::text FROM social.entity_follow f JOIN catalog.publisher s ON s.id = f.entity_id WHERE entity_type = 'publisher'"}
        ids = {k: sorted(x for (x,) in self.c.execute(q)) for k, q in held.items()}
        # books that one reader has both of: where rows are dropped
        both = self.c.execute("""SELECT a.work_id::text, b.work_id::text FROM library.entry a JOIN library.entry b ON b.user_id = a.user_id AND b.work_id > a.work_id
                                 JOIN catalog.work x ON x.id = a.work_id JOIN catalog.work y ON y.id = b.work_id ORDER BY 1, 2""").fetchall()
        # addresses that led to them before the test: they go along, and come back with their book
        led = dict(self.c.execute("SELECT old_id::text, new_id::text FROM catalog.redirect WHERE new_id = ANY(%s::uuid[])", (sorted({x for v in ids.values() for x in v}),)).fetchall())
        start = self.state()
        for _ in range(12):
            joined = []
            into = {}
            for _ in range(30):
                kind = rnd.choice(("work", "work", "work", "series", "person", "publisher"))
                pair = rnd.choice(both) if kind == "work" else rnd.sample(ids[kind], 2) if len(ids[kind]) > 1 else None
                if not pair:
                    continue
                old, new = rnd.sample(list(pair), 2)
                if old in into or new in into:
                    continue
                self.join(kind, old, new)
                into[old] = new
                joined.append((kind, old))
                if rnd.random() < .5:
                    moved += self.go()
            moved += self.go()
            self.assertEqual(self.go(), 0, "running it again moves nothing")
            rnd.shuffle(joined)
            for _, old in joined:
                # taken apart: what leads through it leads to it again
                below = [old]
                for x in below:
                    below += [y for y in into if into[y] == x] + [y for y in led if led[y] == x]
                del into[old]
                self.c.execute("DELETE FROM catalog.redirect WHERE old_id = %s", (old,))
                self.c.execute("UPDATE catalog.redirect SET new_id = %s WHERE old_id = ANY(%s::uuid[])", (old, below[1:]))
                if rnd.random() < .5:
                    self.go()
            self.go()
            self.same(start, self.state())
        self.assertGreater(moved, 300)

    def test_what_a_reader_did_since_stays(self):
        a, b, u = self.c.execute("""SELECT x.work_id::text, y.work_id::text, x.user_id FROM library.entry x JOIN library.entry y ON y.user_id = x.user_id AND y.work_id <> x.work_id
            JOIN catalog.work p ON p.id = x.work_id JOIN catalog.work q ON q.id = y.work_id WHERE x.updated_at > y.updated_at LIMIT 1""").fetchone()
        self.join("work", a, b)
        self.go()
        self.assertEqual(self.c.execute("SELECT count(*) FROM library.entry WHERE user_id = %s AND work_id IN (%s, %s)", (u, a, b)).fetchone()[0], 1)
        self.c.execute("UPDATE library.entry SET rating = 3 WHERE user_id = %s AND work_id = %s", (u, b))
        self.c.execute("DELETE FROM catalog.redirect WHERE old_id = %s", (a,))
        self.go()
        self.assertEqual(self.c.execute("SELECT rating FROM library.entry WHERE user_id = %s AND work_id = %s", (u, a)).fetchone()[0], 3, "the new rating stays with their book")
        self.assertEqual(self.c.execute("SELECT count(*) FROM library.entry WHERE user_id = %s AND work_id = %s", (u, b)).fetchone()[0], 1, "the dropped one is back")

    def test_a_dry_run_keeps_nothing(self):
        n = lambda c: c.execute("SELECT count(*) FROM desk.change_set").fetchone()[0]
        with open_db() as c:        # fresh: nothing has opened a transaction yet
            w = c.execute("SELECT id::text FROM catalog.work LIMIT 1").fetchone()[0]
            before = n(c)
            c.rollback()
            sets, _ = desk.apply(c, [{"action": "set", "entity_type": "work", "id": w, "field": "first_year", "value": 1950}], "test")
            c.rollback()
            self.assertEqual((len(sets), n(c)), (1, before))
            c.rollback()

    def test_the_old_build_is_refused(self):
        if not self.c.execute("SELECT to_regprocedure('core.keep_shown()')").fetchone()[0]:
            self.skipTest("no guard here yet")
        self.c.execute("SET LOCAL session_replication_role = replica")      # as the build does
        with self.assertRaisesRegex(psycopg.errors.RaiseException, "written from the core"):
            self.c.execute("DELETE FROM catalog.contribution")

    def test_the_desk_end_to_end(self):
        """A line is applied, pages and shelves follow; an edit in the app is taken in; undone, everything is back; the same edit taken back too."""
        if not self.c.execute("SELECT to_regclass('desk.intake')").fetchone()[0]:
            self.skipTest("the copy has no core")
        one = lambda q, *a: self.c.execute(q, a).fetchone()
        desk.finish(self.c, [])
        a, b, u = one("""SELECT x.work_id::text, y.work_id::text, x.user_id FROM library.entry x JOIN catalog.work p ON p.id = x.work_id
            CROSS JOIN LATERAL (SELECT e.work_id FROM library.entry e JOIN catalog.work w ON w.id = e.work_id WHERE e.work_id <> x.work_id AND NOT EXISTS
              (SELECT 1 FROM desk.pair d WHERE d.a IN (e.work_id, x.work_id) AND d.b IN (e.work_id, x.work_id))
              AND (SELECT count(*) FROM core.external_id i WHERE i.scheme = 'wikidata' AND i.thing_id IN (e.work_id, x.work_id)) < 2 ORDER BY e.work_id LIMIT 1) y
            ORDER BY x.work_id LIMIT 1""")
        start = self.state()
        title = one("SELECT title FROM catalog.work WHERE id = %s", a)[0]
        sets, no = desk.apply(self.c, [{"action": "merge_work", "from": a, "into": b, "reason": "test"}], "test")
        self.assertEqual(no, [])
        desk.finish(self.c, sets)
        self.assertIsNone(one("SELECT 1 FROM catalog.work WHERE id = %s", a), "the page is gone")
        self.assertEqual(one("SELECT new_id::text FROM catalog.redirect WHERE old_id = %s", a)[0], b, "its address leads on")
        self.assertEqual(one("SELECT count(*) FROM library.entry WHERE work_id = %s", a)[0], 0, "no shelf holds the old id")
        self.assertIsNotNone(one("SELECT 1 FROM library.entry WHERE work_id = %s AND user_id = %s", b, u), "the reader has the book")
        # an edit in the app, before anybody ran intake
        self.c.execute("INSERT INTO catalog.override (entity_type, entity_id, field, value, editor) VALUES ('work', %s, 'title', '\"পরীক্ষার নাম\"', 'test')", (b,))
        old = one("SELECT title FROM catalog.work WHERE id = %s", b)[0]
        desk.finish(self.c, [])
        self.assertEqual(one("SELECT title FROM catalog.work WHERE id = %s", b)[0], "পরীক্ষার নাম")
        self.c.execute("DELETE FROM catalog.override WHERE editor = 'test' AND entity_id = %s", (b,))
        desk.finish(self.c, [])
        self.assertEqual(one("SELECT title FROM catalog.work WHERE id = %s", b)[0], old, "taken back in the app")
        desk.finish(self.c, [desk.undo(self.c, sets[0], "test", "test")])
        self.assertEqual(one("SELECT title FROM catalog.work WHERE id = %s", a)[0], title, "the page is back")
        self.same(start, self.state())


    def test_a_question_and_its_answer(self):
        """Two pages that may be one: asked once, and an answer closes the question. "No" leaves both pages alone."""
        from boio_catalog.core_import import ask_pairs
        a, b = (w for (w,) in self.c.execute("SELECT id::text FROM core.thing WHERE kind = 'work' AND status = 'live' ORDER BY id LIMIT 2"))
        self.c.execute("DELETE FROM desk.task WHERE key = %s", (f"one book {a} {b}",))
        self.assertEqual([ask_pairs(self.c, [{"a": a, "b": b}]) for _ in range(2)], [1, 0])
        t = self.c.execute("SELECT id FROM desk.task WHERE key = %s", (f"one book {a} {b}",)).fetchone()[0]
        _, no = desk.apply(self.c, [{"action": "no", "task": t, "reason": "test"}, {"action": "no", "task": t, "reason": "test"}], "test")
        self.assertEqual([i for i, _ in no], [2], "answered once")
        sets, no = desk.apply(self.c, [{"action": "unlist", "id": a, "reason": "test"}], "test")
        self.assertEqual(no, [])
        desk.finish(self.c, sets)
        self.assertEqual(self.c.execute("SELECT visibility FROM catalog.work WHERE id = %s", (a,)).fetchone()[0], "unlisted")


if __name__ == "__main__":
    unittest.main()
