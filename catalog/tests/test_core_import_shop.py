"""A new book that one shop alone knows gets no page; one that something else vouches for does (core_import.one_shop, hold_back).
On the catalog (or a copy, CORE_TRIAL_DB), in a transaction that is rolled back; skipped without one."""
import json
import os
import unittest
from unittest import mock

import psycopg

from boio_catalog import desk
from boio_catalog.core_import import NO_PAGE, ONE_SHOP, come_back, hold_back, one_shop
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

    def book(self, n: int, source: str, writer: str | None, onto: str | None = None) -> tuple[str, str]:
        """(book, writer): a new book as `put` writes it, by this person or by a new one, from a new publisher; or one more edition of a book."""
        new = lambda kind: str(self.c.execute("INSERT INTO core.thing (kind) VALUES (%s) RETURNING id", (kind,)).fetchone()[0])
        like = self.c.execute("SELECT data FROM clean.record WHERE source = 'rokomari' LIMIT 1").fetchone()[0]
        k = (source, f"test-{n}")
        rec = {**like, "source": source, "source_id": k[1], "title": f"পরীক্ষার বই {n}", "title_rom": None, "authors": [f"পরীক্ষক {n}"], "translators": [], "editors": [], "isbns": [], "publisher": f"পরীক্ষা ঘর {n}", "ol_work": None}
        self.c.execute("INSERT INTO clean.record (source, source_id, data) VALUES (%s, %s, %s)", (*k, json.dumps(rec)))
        w, e, p, h = onto or new("work"), new("edition"), writer or new("person"), new("publisher")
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

    def status(self, *ids):
        return [self.c.execute("SELECT status FROM core.thing WHERE id = %s", (i,)).fetchone()[0] for i in ids]

    def page(self, w):
        return bool(self.c.execute("SELECT 1 FROM catalog.work WHERE id = %s", (w,)).fetchone())

    def held(self, n: int) -> tuple[str, str, str]:
        """(book, writer, publisher) of a book that waits."""
        s = self.c.execute("SELECT desk.begin('import', 'test', 'test')").fetchone()[0]
        w, p = self.book(n, "rokomari", None)
        h = self.c.execute("SELECT publisher_id::text FROM core.record_link WHERE source_id = %s", (f"test-{n}",)).fetchone()[0]
        desk.finish(self.c, [s])
        desk.finish(self.c, hold_back(self.c, [w], "test"))
        self.assertEqual((self.status(w, p, h), self.page(w)), (["withheld"] * 3, False))
        return w, p, h

    def more(self, n: int, source: str, w: str, p: str) -> list[int]:
        s = self.c.execute("SELECT desk.begin('import', 'test', 'test')").fetchone()[0]
        self.book(n, source, p, onto=w)
        back = come_back(self.c, [s], "test")
        desk.finish(self.c, [s, *back])
        return back

    def test_a_record_of_another_kind_brings_it_back(self):
        w, p, h = self.held(1)
        back = self.more(2, "purok", w, p)
        self.assertEqual((len(back), self.status(w, p, h), self.page(w)), (1, ["live"] * 3, True))
        desk.finish(self.c, [desk.undo(self.c, back[0], "test", "test")])
        self.assertEqual((self.status(w, p, h), self.page(w)), (["withheld"] * 3, False))

    def test_a_second_edition_in_the_shop_is_enough(self):
        w, p, _ = self.held(1)
        self.assertEqual((len(self.more(2, "rokomari", w, p)), self.page(w)), (1, True))

    def test_the_same_edition_again_is_not(self):
        w, p, _ = self.held(1)
        s = self.c.execute("SELECT desk.begin('import', 'test', 'test')").fetchone()[0]
        self.c.execute("""INSERT INTO clean.record (source, source_id, data) SELECT source, 'test-9', data || '{"source_id": "test-9"}' FROM clean.record WHERE source = 'rokomari' AND source_id = 'test-1'""")
        self.c.execute("""INSERT INTO core.record_link (source, source_id, edition_id, publisher_id, publisher_said, basis)
                          SELECT source, 'test-9', edition_id, publisher_id, publisher_said, 'test' FROM core.record_link WHERE source = 'rokomari' AND source_id = 'test-1'""")
        self.assertEqual(come_back(self.c, [s], "test"), [])
        self.assertEqual((self.status(w), self.page(w)), (["withheld"], False))

    def test_cleaning_that_stopped_is_shown_by_the_next_run(self):
        """The records are named in the transaction that writes them (clean_source); reshow makes their books and clears the mark."""
        from boio_catalog import clean
        from boio_catalog.db import get_state
        k, w = self.c.execute("""SELECT ARRAY[l.source, l.source_id], w.id::text FROM core.record_link l JOIN core.edition e ON e.id = l.edition_id JOIN catalog.work w ON w.id = e.work_id
            WHERE l.source = 'nanl' ORDER BY l.source_id LIMIT 1""").fetchone()
        self.c.execute("INSERT INTO raw.crawl_state (source, state) VALUES (%s, %s) ON CONFLICT (source) DO UPDATE SET state = EXCLUDED.state", (clean.UNSHOWN, json.dumps({"records": [k]})))
        seen = []
        with mock.patch("boio_catalog.pages.remake", lambda c, works: seen.append(works) or {}), mock.patch.object(clean, "set_state", lambda c, n, s: self.c.execute("UPDATE raw.crawl_state SET state = %s WHERE source = %s", (json.dumps(s), n))):
            clean.reshow(self.c)
            clean.reshow(self.c)
        self.assertEqual((seen, get_state(self.c, clean.UNSHOWN)), ([{w}], {}))


if __name__ == "__main__":
    unittest.main()
