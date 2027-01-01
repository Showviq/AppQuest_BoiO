"""A new book that one shop alone knows gets no page; one that something else vouches for does (core_import.one_shop, hold_back).
On the catalog (or a copy, CORE_TRIAL_DB), in a transaction that is rolled back; skipped without one."""
import json
import os
import unittest

import psycopg

from boio_catalog import desk
from boio_catalog.core_import import NO_PAGE, ONE_SHOP, hold_back, one_shop
from boio_catalog.db import connect, copy_of

NAME = os.environ.get("CORE_TRIAL_DB")


class OneShop(unittest.TestCase):
    def setUp(self):
        try:
            self.cm = copy_of(NAME) if NAME else connect()
            self.c = self.cm.__enter__()
        except (psycopg.OperationalError, SystemExit) as e:
            self.skipTest(f"no such database: {e}")
        self.addCleanup(self.c.close)
        self.addCleanup(self.c.rollback)
        if not self.c.execute("SELECT to_regclass('desk.intake')").fetchone()[0]:
            self.skipTest("no core here")
        self.c.execute("SET max_parallel_workers_per_gather = 0")
        desk.finish(self.c, [])

    def book(self, n: int, source: str, writer: str | None) -> tuple[str, str]:
        """(book, writer): a new book as `put` writes it, by this person or by a new one, from a new publisher."""
        new = lambda kind: str(self.c.execute("INSERT INTO core.thing (kind) VALUES (%s) RETURNING id", (kind,)).fetchone()[0])
        like = self.c.execute("SELECT data FROM clean.record WHERE source = 'rokomari' LIMIT 1").fetchone()[0]
        k = (source, f"test-{n}")
        rec = {**like, "source": source, "source_id": k[1], "title": f"পরীক্ষার বই {n}", "title_rom": None, "authors": [f"পরীক্ষক {n}"], "translators": [], "editors": [], "isbns": [], "publisher": f"পরীক্ষা ঘর {n}", "ol_work": None}
        self.c.execute("INSERT INTO clean.record (source, source_id, data) VALUES (%s, %s, %s)", (*k, json.dumps(rec)))
        w, e, p, h = new("work"), new("edition"), writer or new("person"), new("publisher")
        self.c.execute("INSERT INTO core.edition (id, work_id) VALUES (%s, %s)", (e, w))
        self.c.execute("INSERT INTO core.record_link (source, source_id, edition_id, publisher_id, publisher_said, basis) VALUES (%s, %s, %s, %s, %s, 'test')", (*k, e, h, rec["publisher"]))
        self.c.execute("INSERT INTO core.credit (source, source_id, role_said, name, role, position, person_id, basis) VALUES (%s, %s, 'author', %s, 'author', 0, %s, 'test')", (*k, rec["authors"][0], p))
        return w, p

    def test_only_what_one_shop_alone_knows_waits(self):
        known = self.c.execute("""SELECT p.id::text FROM catalog.person p WHERE p.wikidata_qid IS NOT NULL AND EXISTS (SELECT 1 FROM core.thing t WHERE t.id = p.id AND t.status = 'live') ORDER BY p.id LIMIT 1""").fetchone()[0]
        s = self.c.execute("SELECT desk.begin('import', 'test', 'test')").fetchone()[0]
        (shop, nobody), (by_known, _), (ours, _) = self.book(1, "rokomari", None), self.book(2, "rokomari", known), self.book(3, "purok", None)
        desk.finish(self.c, [s])
        self.assertEqual(one_shop(self.c, [s]), [shop])
        desk.finish(self.c, hold_back(self.c, [shop], "test"))
        shown = {w for (w,) in self.c.execute("SELECT id::text FROM catalog.work WHERE id = ANY(%s::uuid[])", ([shop, by_known, ours],))}
        self.assertEqual(shown, {by_known, ours})
        said = dict(self.c.execute("SELECT id::text, status || ': ' || coalesce(reason, '') FROM core.thing WHERE id = ANY(%s::uuid[])", ([shop, nobody, known],)).fetchall())
        self.assertEqual(said, {shop: f"withheld: {ONE_SHOP}", nobody: f"withheld: {NO_PAGE}", known: "live: "})


if __name__ == "__main__":
    unittest.main()
