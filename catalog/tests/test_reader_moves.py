"""Readers' rows follow a merge and go back when it is undone (db/migrations/0027). Runs on a copy with readers in it,
CORE_TRIAL_DB (default boio_core_trial), inside a transaction that is rolled back; skipped without one."""
import os
import random
import unittest
from pathlib import Path

import psycopg

from boio_catalog.core_fill import copy_of

NAME = os.environ.get("CORE_TRIAL_DB", "boio_core_trial")
SQL = Path(__file__).parents[2] / "db" / "migrations" / "0027_moves_that_undo.sql"
SKIP = {"updated_at", "feed_at"}


class ReaderMoves(unittest.TestCase):
    def setUp(self):
        try:
            self.cm = copy_of(NAME)
            self.c = self.cm.__enter__()
        except (psycopg.OperationalError, SystemExit) as e:
            self.skipTest(f"no copy {NAME}: {e}")
        self.addCleanup(self.c.close)
        self.addCleanup(self.c.rollback)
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
                    below += [y for y in into if into[y] == x]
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


if __name__ == "__main__":
    unittest.main()
