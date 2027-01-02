"""The core's six actions: whatever is done, undoing gives back exactly the rows of before, or refuses and changes nothing.
Runs in a database of its own on the catalog's server, made and dropped here."""
import os
import random
import sys
import unittest
import uuid
from pathlib import Path

import psycopg

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from boio_catalog import desk, sacred  # noqa: E402
from boio_catalog.db import connect, migrate_core  # noqa: E402

TABLES = ("thing", "edition", "series", "record_link", "credit", "isbn", "external_id", "series_book", "contents", "work_link", "fixed_value")
NAME = os.environ.get("CORE_TEST_DB", f"boio_core_test_{os.getpid()}")
SEED = int(os.environ.get("CORE_TEST_SEED", "7"))


def server():
    c = connect()
    c.rollback()
    c.autocommit = True
    return c


class Core(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        try:
            cls.main = server()
        except psycopg.OperationalError:
            raise unittest.SkipTest("no database")
        cls.main.execute(f"DROP DATABASE IF EXISTS {NAME}")
        cls.main.execute(f"CREATE DATABASE {NAME}")
        info = cls.main.info
        cls.db = psycopg.connect(host=info.host, port=info.port, user=info.user, password=info.password, dbname=NAME)
        cls.db.execute((ROOT / "sql" / "core" / "core.sql").read_text(encoding="utf-8"))
        # the index files need this function of 001_schema.sql
        cls.db.execute("CREATE SCHEMA catalog")
        cls.db.execute("CREATE FUNCTION catalog.norm(t text) RETURNS text LANGUAGE sql IMMUTABLE STRICT AS $$ SELECT lower(t) $$")
        migrate_core(cls.db)
        migrate_core(cls.db)            # safe to run again
        # new ids the same in every run, so that a failure can be looked into (CORE_TEST_SEED)
        cls.db.execute("CREATE SEQUENCE ids")
        cls.db.execute("ALTER TABLE core.thing ALTER id SET DEFAULT md5(nextval('ids')::text)::uuid")
        cls.db.commit()

    @classmethod
    def tearDownClass(cls):
        cls.db.close()
        cls.main.execute(f"DROP DATABASE IF EXISTS {NAME}")
        cls.main.close()

    def setUp(self):
        self.db.rollback()
        self.db.execute("TRUNCATE " + ", ".join(f"core.{t}" for t in TABLES) + ", desk.change, desk.change_set, desk.pair, desk.reading, desk.task, desk.intake RESTART IDENTITY")
        self.db.execute("SELECT setval('ids', 1)")
        self.db.commit()

    # ── helpers
    def do(self, action, *sql):
        """One change set; returns its id. A refused one leaves nothing behind."""
        with self.db.transaction():
            s = self.db.execute("SELECT desk.begin(%s, 'test', 'test')", (action,)).fetchone()[0]
            self.out = [self.db.execute(q, p) for q, p in sql]
            self.db.execute("SET CONSTRAINTS ALL IMMEDIATE")
        self.db.commit()
        return s

    def undo(self, s):
        with self.db.transaction():
            u = self.db.execute("SELECT desk.undo(%s, 'test', 'test')", (s,)).fetchone()[0]
            self.db.execute("SET CONSTRAINTS ALL IMMEDIATE")
        self.db.commit()
        return u

    def state(self):
        out = {t: sorted(r[0] for r in self.db.execute(f"SELECT to_jsonb(t)::text FROM {t} t")) for t in (*(f"core.{t}" for t in TABLES), "desk.pair", "desk.task")}
        self.db.commit()
        return out

    def some(self, n_work=12):
        """Books with editions, records, credits, series, contents, links."""
        rnd, q = random.Random(SEED), []
        ids = lambda n: [uuid.UUID(int=rnd.getrandbits(128), version=4) for _ in range(n)]
        people, pubs, series, works = ids(8), ids(4), ids(3), ids(n_work)
        for kind, xs in (("person", people), ("publisher", pubs), ("series", series), ("work", works)):
            q += [("INSERT INTO core.thing (id, kind) VALUES (%s, %s)", (x, kind)) for x in xs]
        q += [("INSERT INTO core.series (id, title, kind) VALUES (%s, %s, 'story')", (x, f"S{i}")) for i, x in enumerate(series)]
        q += [("INSERT INTO core.external_id VALUES (%s, 'ol_author', %s)", (p, f"A{i}")) for i, p in enumerate(people)]
        n = 0
        for i, w in enumerate(works):
            for e in ids(rnd.randint(1, 3)):
                q += [("INSERT INTO core.thing (id, kind) VALUES (%s, 'edition')", (e,)), ("INSERT INTO core.edition (id, work_id) VALUES (%s, %s)", (e, w)),
                      ("INSERT INTO core.isbn VALUES (%s, %s, 'own')", (f"978{n}", e))]
                for _ in range(rnd.randint(1, 2)):
                    n += 1
                    q.append(("INSERT INTO core.record_link (source, source_id, edition_id, publisher_id, basis) VALUES ('s', %s, %s, %s, 't')",
                              (str(n), e, rnd.choice(pubs))))
                    q += [("INSERT INTO core.credit (source, source_id, role_said, name, role, person_id, basis) VALUES ('s', %s, %s, 'N', %s, %s, 't')",
                           (str(n), r, r, rnd.choice(people))) for r in rnd.sample(("author", "translator", "editor"), rnd.randint(1, 2))]
            if rnd.random() < .6:
                q.append(("INSERT INTO core.series_book (series_id, work_id, number, basis) VALUES (%s, %s, '1', 't')", (rnd.choice(series), w)))
            if rnd.random() < .5:
                q.append(("INSERT INTO core.fixed_value VALUES (%s, 'first_year', %s, 't')", (w, str(1900 + i))))
            if i > 2 and rnd.random() < .5:
                q += [("INSERT INTO core.contents (work_id, position, text, holds_work, basis) VALUES (%s, %s, 'x', %s, 't')", (w, k, h))
                      for k, h in enumerate(rnd.sample(works[:i], 2))]
            if i and rnd.random() < .4:
                q.append(("INSERT INTO core.work_link (a, b, kind) VALUES (%s, %s, 'adaptation')", (w, works[i - 1])))
        self.do("import", *q)

    def ids(self, kind):
        r = [x[0] for x in self.db.execute("SELECT id FROM core.thing WHERE kind = %s AND status = 'live' ORDER BY id", (kind,))]
        self.db.commit()
        return r

    # ── what must be refused
    def refused(self, word, *sql):
        before = self.state()
        with self.assertRaisesRegex(psycopg.Error, word):
            self.do("set", *sql)
        self.db.rollback()
        self.assertEqual(self.state(), before)

    def test_refusals(self):
        self.some()
        p, w = self.ids("person"), self.ids("work")
        with self.assertRaisesRegex(psycopg.Error, "only inside a change set"):
            self.db.execute("DELETE FROM core.fixed_value")
        self.db.rollback()
        merge = "SELECT desk.merge(%s, %s)"
        self.refused("a person and a work", (merge, (p[0], w[0])))
        self.refused("not two things", (merge, (p[0], p[0])))
        self.db.execute("INSERT INTO desk.pair (a, b, verdict, why, who) VALUES (least(%s, %s), greatest(%s, %s), 'different', 't', 't')", (p[0], p[1], p[0], p[1]))
        self.db.commit()
        self.refused("judged different", (merge, (p[0], p[1])))
        self.refused("foreign key", ("UPDATE core.edition SET work_id = %s", (p[0],)))                      # an edition of a person
        self.refused("still leads to it", ("UPDATE core.thing SET status = 'merged', merged_into = %s WHERE id = %s", (w[1], w[0])))
        self.do("merge", (merge, (p[2], p[3])))
        self.refused("merged into another", ("UPDATE core.credit SET person_id = %s", (p[2],)))
        self.refused("merged already", (merge, (p[2], p[4])))

    def test_undo_refuses_when_changed_since(self):
        self.some()
        p = self.ids("person")
        a = self.do("merge", ("SELECT desk.merge(%s, %s)", (p[0], p[1])))
        b = self.do("merge", ("SELECT desk.merge(%s, %s)", (p[1], p[2])))
        now = self.state()
        with self.assertRaisesRegex(psycopg.Error, "undo that first"):
            self.undo(a)
        self.db.rollback()
        self.assertEqual(self.state(), now)
        self.undo(b)
        self.undo(a)

    # ── any changes, undone in any order
    def step(self, rnd):
        one = lambda q, *p: [r[0] for r in self.db.execute(q, p)]
        kind = rnd.choice(("merge", "merge", "split_person", "split_work", "move", "set", "apart", "answer"))
        if kind == "apart":
            x, y = sorted(rnd.sample(self.ids("person"), 2))
            return kind, [("INSERT INTO desk.pair (a, b, verdict, why, who) VALUES (%s, %s, %s, 't', 't') ON CONFLICT (a, b) DO UPDATE SET verdict = excluded.verdict, at = now()",
                           (x, y, rnd.choice(("different", "unclear"))))]
        if kind == "answer":
            return kind, [("INSERT INTO desk.task (kind, thing_id, proposal, key) VALUES ('t', %s, '{}', %s) ON CONFLICT (key) DO UPDATE SET status = 'done'",
                           (rnd.choice(self.ids("person")), str(rnd.randint(1, 4))))]
        if kind == "merge":
            xs = self.ids(rnd.choice(("person", "work", "edition", "publisher", "series")))
            if len(xs) < 3:
                return None
            return kind, [("SELECT desk.merge(%s, %s)", tuple(rnd.sample(xs, 2)))]
        if kind == "split_person":
            p = rnd.choice(self.ids("person"))
            c = one("SELECT id FROM core.credit WHERE person_id = %s ORDER BY id", p)
            return (kind, [("SELECT desk.split_person(%s, %s)", (p, rnd.sample(c, rnd.randint(1, len(c)))))]) if c else None
        if kind == "split_work":
            w = rnd.choice(self.ids("work"))
            e = one("SELECT id FROM core.edition WHERE work_id = %s ORDER BY id", w)
            return (kind, [("SELECT desk.split_work(%s, %s)", (w, rnd.sample(e, rnd.randint(1, len(e)))))]) if e else None
        if kind == "move":
            r = rnd.choice(one("SELECT source_id FROM core.record_link ORDER BY source_id"))
            return kind, [("SELECT desk.move_record('s', %s, %s)", (r, rnd.choice((None, rnd.choice(self.ids("edition"))))))]
        w = rnd.choice(self.ids("work"))
        return "set", [("INSERT INTO core.fixed_value VALUES (%s, 'title', %s, 't') ON CONFLICT (thing_id, field) DO UPDATE SET value = EXCLUDED.value",
                        (w, str(rnd.randint(1, 3))))]

    # ── the desk: a book's type, and books we do not list (docs/catalog/taking-in.md "What we list")
    def desk(self, **o):
        done, no = desk.apply(self.db, [o], "test")
        self.db.commit()
        return done[0] if done else no[0][1]

    def test_about_is_in_both_languages(self):
        self.some(1)
        w = self.ids("work")[0]
        about = lambda v: self.desk(action="set", entity_type="work", id=w, field="description", value=v)
        for v in ("শুধু বাংলা", {"text": "শুধু বাংলা"}, {"text": "English only", "en": "English only"}, {"text": "বাংলা", "en": "বাংলা"}):
            self.assertIn("both languages", about(v))
        self.assertIsInstance(about({"text": "বাংলা", "en": "English"}), int)
        self.assertEqual(self.db.execute("SELECT value->>'source' FROM core.fixed_value WHERE thing_id = %s", (w,)).fetchone()[0], "boio")

    def test_type_decides_and_is_undone(self):
        self.some(3)
        w = self.ids("work")[0]
        for o in ({"action": "unlist"}, {"action": "hide"}, {"action": "set", "entity_type": "work", "field": "visibility", "value": "hidden"}):
            self.assertIn("say why", self.desk(id=w, **o))
        self.assertIsInstance(self.desk(action="unlist", id=w, reason="never published"), int)
        start = self.state()
        self.assertIn("say why", self.desk(action="type", id=w, type="controversial"))
        s = self.desk(action="type", id=w, type="controversial", reason="erotica")
        self.assertEqual(dict(self.db.execute("SELECT field, value FROM core.fixed_value WHERE thing_id = %s", (w,)).fetchall()), {"kind_hint": "controversial"})
        self.db.commit()
        self.undo(s)
        self.assertEqual(self.state(), start)
        s = self.desk(action="type", id=w, type="study", quiet=True)
        held = lambda: dict(self.db.execute("SELECT field, value FROM core.fixed_value WHERE thing_id = %s", (w,)).fetchall())
        self.assertEqual(held(), {"kind_hint": "academic", "quiet": True})     # the earlier "unlisted" is gone: the type says it
        self.db.commit()
        self.undo(s)
        self.assertEqual(self.state(), start)
        self.desk(action="type", id=w, type="book")
        self.assertEqual(held(), {"kind_hint": None})
        self.db.commit()

    def test_unknown_types_and_reasons_are_refused(self):
        self.some(3)
        w, start = self.ids("work")[0], self.state()
        for o in ({"action": "type", "type": "course"}, {"action": "leave_out", "why": "boring"}, {"action": "leave_out"},
                  {"action": "set", "entity_type": "work", "field": "kind_hint", "value": "study"},
                  {"action": "set", "entity_type": "work", "field": "visibility", "value": "gone"}):
            self.assertIsInstance(self.desk(id=w, **o), str, o)
        self.assertEqual(self.state(), start)

    def test_left_out_stays_out(self):
        self.some(4)
        (w, other), start = self.ids("work")[:2], self.state()
        s = self.desk(action="leave_out", id=w, why="school")
        self.assertEqual(self.db.execute("SELECT status, reason FROM core.thing WHERE id = %s", (w,)).fetchone(), ("withheld", "left out: school"))
        self.db.commit()
        for o in ({"action": "leave_out", "id": w, "why": "form"}, {"action": "type", "id": w, "type": "book"},
                  {"action": "merge_work", "from": w, "into": other}, {"action": "merge_work", "from": other, "into": w}):
            self.assertIsInstance(self.desk(**o), str, o)
        self.undo(s)
        self.assertEqual(self.state(), start)

    def test_a_held_back_book_gets_its_page(self):
        self.some(4)
        w, other = self.ids("work")[:2]
        mine = "id = %s OR id IN (SELECT id FROM core.edition WHERE work_id = %s)"
        self.assertIn("not held back", self.desk(action="give_page", id=other, reason="seen in print"))
        self.do("hold", (f"UPDATE core.thing SET status = 'withheld', reason = 'one shop only, nothing else vouches for it' WHERE {mine}", (w, w)))
        start = self.state()
        self.assertIn("vouches", self.desk(action="give_page", id=w))
        s = self.desk(action="give_page", id=w, reason="the owner has it")
        self.assertIsInstance(s, int)
        self.assertEqual({x for (x,) in self.db.execute(f"SELECT status FROM core.thing WHERE {mine}", (w, w))}, {"live"})
        self.db.commit()
        self.undo(s)
        self.assertEqual(self.state(), start)
        self.desk(action="leave_out", id=other, why="school")
        self.assertIn("not held back", self.desk(action="give_page", id=other, reason="a book"))      # left out for what it is

    def test_a_sacred_text_takes_its_records_and_gives_them_back(self):
        self.some(3)
        (w, other), start = self.ids("work")[:2], self.state()
        quran = sacred.BY_SLUG["al-quran"]["id"]
        eds = {e for (e,) in self.db.execute("SELECT id::text FROM core.edition WHERE work_id = %s", (w,))}
        self.db.commit()
        made = self.desk(action="sacred", text="al-quran")
        filed = self.desk(action="sacred", text="al-quran", id=w)
        self.assertIsInstance(filed, int, filed)
        self.assertEqual({e for (e,) in self.db.execute("SELECT id::text FROM core.edition WHERE work_id = %s", (quran,))}, eds | {sacred.edition_of(sacred.TEXTS[0])})
        self.db.commit()
        for o in ({"text": "al-quran"}, {"text": "al-quran", "id": w}, {"text": "no-such-text", "id": other}):
            self.assertIsInstance(self.desk(action="sacred", **o), str, o)
        self.assertIsInstance(self.desk(action="type", id=quran, type="book"), str)
        self.assertIsInstance(self.desk(action="leave_out", id=quran, why="form"), str)
        self.undo(filed)
        self.undo(made)
        self.assertEqual(self.state(), start)

    # ── what the desk notes beside the core: verdicts on pairs, answered questions, readings
    def split_off(self, **more):
        self.some(4)
        p, w = self.db.execute("SELECT c.person_id::text, e.work_id::text FROM core.credit c JOIN core.record_link l USING (source, source_id) JOIN core.edition e ON e.id = l.edition_id ORDER BY 1, 2").fetchone()
        self.db.commit()
        start = self.state()
        return p, start, self.desk(action="split_person", person=p, works=[w], reason="two people", **more)

    def test_a_split_person_is_undone(self):
        p, start, s = self.split_off()
        self.assertIsInstance(s, int, s)
        self.assertEqual(self.db.execute("SELECT count(*) FROM desk.pair").fetchone()[0], 1)
        self.db.commit()
        u = desk.undo(self.db, s, "test", "one after all")
        self.db.commit()
        self.assertEqual(self.state(), start)
        desk.undo(self.db, u, "test", "two after all")          # and back again, with its verdict
        self.db.commit()
        self.assertEqual(self.db.execute("SELECT verdict FROM desk.pair").fetchone()[0], "different")
        self.db.commit()

    def test_splits_from_before_verdicts_were_logged_are_undone(self):
        for onto in (False, True):
            self.setUp()
            other = {}
            if onto:
                self.some(4)
                other = {"into": str(self.ids("person")[-1])}
                self.setUp()
            p, start, s = self.split_off(**other)
            self.assertIsInstance(s, int, s)
            self.db.execute("DELETE FROM desk.change WHERE tbl = 'pair'")
            self.db.commit()
            self.undo(s)
            self.assertEqual(self.state(), start)

    def test_what_was_read_is_not_taken_away(self):
        p, _, s = self.split_off()
        n = self.db.execute("SELECT id::text FROM core.thing WHERE kind = 'person' ORDER BY (id = ANY(SELECT (after->>'id')::uuid FROM desk.change WHERE tbl = 'thing' AND set_id = %s)) DESC", (s,)).fetchone()[0]
        self.db.commit()
        read = self.desk(action="audited_ok", id=n)
        now = self.state()
        with self.assertRaisesRegex(psycopg.Error, "was read since by test"):
            self.undo(s)
        self.db.rollback()
        with self.assertRaisesRegex(psycopg.Error, "stays read"):
            self.undo(read)
        self.db.rollback()
        self.assertEqual(self.state(), now)

    def test_an_organisation_keeps_the_books_it_alone_is_the_author_of(self):
        self.some(4)
        p = self.db.execute("SELECT person_id::text FROM core.credit WHERE role = 'author' AND source IS NOT NULL ORDER BY id LIMIT 1").fetchone()[0]
        books = """SELECT DISTINCT e.work_id::text w, c.person_id::text p FROM core.credit c JOIN core.record_link l USING (source, source_id) JOIN core.edition e ON e.id = l.edition_id WHERE c.role = 'author'"""
        on = self.db.execute(books).fetchall()
        shared = next(w for w, q in on if q == p)
        r = self.db.execute("SELECT l.source, l.source_id FROM core.record_link l JOIN core.edition e ON e.id = l.edition_id WHERE e.work_id = %s LIMIT 1", (shared,)).fetchone()
        self.db.execute("SELECT desk.begin('t', 't', 't')")
        other = self.db.execute("INSERT INTO core.thing (kind) VALUES ('person') RETURNING id::text").fetchone()[0]
        self.db.execute("INSERT INTO core.credit (source, source_id, role_said, name, role, position, person_id, basis) VALUES (%s, %s, 'author', 'Someone', 'author', 9, %s, 't')", (*r, other))
        # and one more book that is its own work alone
        w, e = (self.db.execute("INSERT INTO core.thing (kind) VALUES (%s) RETURNING id::text", (k,)).fetchone()[0] for k in ("work", "edition"))
        self.db.execute("INSERT INTO core.edition (id, work_id) VALUES (%s, %s)", (e, w))
        self.db.execute("INSERT INTO core.record_link (source, source_id, edition_id, basis) VALUES ('purok', 'alone', %s, 't')", (e,))
        self.db.execute("INSERT INTO core.credit (source, source_id, role_said, name, role, position, person_id, basis) VALUES ('purok', 'alone', 'author', 'Board', 'author', 0, %s, 't')", (p,))
        self.db.commit()
        self.assertIn("the only author of", self.desk(action="not_person", person=p))
        s = self.desk(action="not_person", person=p, label="organisation")
        self.assertIsInstance(s, int, s)
        left = {w for w, q in self.db.execute(books) if q == p}
        self.assertIn(w, left)
        self.assertNotIn(shared, left)
        self.db.commit()
        self.assertIsInstance(self.desk(action="not_person", person=p, label="junk"), int)
        self.assertNotIn(p, {q for _, q in self.db.execute(books)})
        self.db.commit()

    def test_an_answered_question_opens_again(self):
        self.some(3)
        w = self.ids("work")[0]
        t = self.db.execute("INSERT INTO desk.task (kind, thing_id, proposal, key) VALUES ('t', %s, '{}', 'k') RETURNING id", (w,)).fetchone()[0]
        self.db.commit()
        start, status = self.state(), lambda: self.db.execute("SELECT status FROM desk.task WHERE id = %s", (t,)).fetchone()[0]
        for o, then in (({"action": "set", "entity_type": "work", "id": w, "field": "first_year", "value": 1950}, "done"), ({"action": "no"}, "no")):
            s = self.desk(**o, task=t)
            self.assertIsInstance(s, int, s)
            self.assertEqual(status(), then)
            self.db.commit()
            self.undo(s)
            self.assertEqual(self.state(), start)

    def test_random_changes_undone_in_any_order(self):
        rnd = random.Random(SEED)
        done_all = refused_all = 0
        for _ in range(12):
            self.setUp()
            self.some()
            start, sets = self.state(), []
            for _ in range(40):
                x = self.step(rnd)
                self.db.commit()
                if x:
                    try:
                        sets.append(self.do(x[0], *x[1]))
                    except psycopg.Error:
                        self.db.rollback()
            left = list(sets)
            while left:                       # any order; a refused undo changes nothing and is tried again later
                rnd.shuffle(left)
                again, why = [], []
                for s in left:
                    now = self.state() if rnd.random() < .2 else None
                    try:
                        self.undo(s)
                        done_all += 1
                    except psycopg.Error as e:
                        self.db.rollback()
                        why.append(str(e).split("\n")[0])
                        refused_all += 1
                        again.append(s)
                        if now:
                            self.assertEqual(self.state(), now)
                self.assertLess(len(again), len(left), f"undos that can never be done: {why}")
                left = again
            self.assertEqual(self.state(), start)
        self.assertGreater(done_all, 200)
        self.assertGreater(refused_all, 20)


if __name__ == "__main__":
    unittest.main()
