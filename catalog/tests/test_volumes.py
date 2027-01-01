"""One book in volumes has one page (D-122): what a title says, how a page is laid out, what two readers decide, and the desk's `one_book` there and
back. The last runs on the catalog (or a copy, CORE_TRIAL_DB) in a transaction that is rolled back; skipped without one."""
import copy
import json
import os
import tempfile
import unittest
from pathlib import Path

import psycopg

from boio_catalog import desk, volumes
from boio_catalog.db import connect, copy_of
from boio_catalog.volumes import layout, plain, volume_of

NAME = os.environ.get("CORE_TRIAL_DB")


class Titles(unittest.TestCase):
    def test_the_volume_and_the_title_without_it(self):
        for t, v, p in (("প্রথম আলো ১", "1", "প্রথম আলো"), ("প্রথম আলো - ২", "2", "প্রথম আলো"), ("পূর্ব-পশ্চিম - ১ম খণ্ড", "1", "পূর্ব-পশ্চিম"), ("সাতকাহন ১ম", "1", "সাতকাহন"),
                        ("পূর্ব পশ্চিম - ২য়", "2", "পূর্ব পশ্চিম"), ("পূর্ব পশ্চিম (১ম ২য় খন্ড একত্রে)", "1-2", "পূর্ব পশ্চিম"), ("সাতকাহন - দ্বিতীয়", "2", "সাতকাহন"),
                        ("The Roman Empire Vol-II", "2", "The Roman Empire"), ("Purba Pashchim - 1st Khanda", "1", "Purba Pashchim"), ("তাফহীমুল কুরআন ১৯তম খণ্ড", "19", "তাফহীমুল কুরআন")):
            self.assertEqual((volume_of(t), plain(t)), (v, p), t)

    def test_several_volumes_in_a_title(self):
        for t, v, p in (("তাফসীর ইব্‌ন কাসীর - (৪র্থ, ৫ম, ৬ষ্ঠ, ৭ম খণ্ড)", "4-7", "তাফসীর ইব্‌ন কাসীর"), ("তাফসীর ইব্‌ন কাসীর - (প্রথম, দ্বিতীয় ও তৃতীয় খণ্ড)", "1-3", "তাফসীর ইব্‌ন কাসীর"),
                        ("তাফসীর ইবনে কাছীর (৭ খন্ডে সেট)", None, "তাফসীর ইবনে কাছীর"), ("দরসে তিরমিযি ১-১১ খণ্ড", "1-11", "দরসে তিরমিযি"),
                        ("The Second World War (6 Volume Set)", None, "The Second World War")):
            self.assertEqual((volume_of(t), plain(t), volumes.several(t)), (v, p, True), t)
        for t in ("তাফসীর ইব্‌ন কাসীর - সপ্তদশ খণ্ড", "দ্য সেট", "মাইন্ডসেট", "প্রথম আলো ২"):
            self.assertFalse(volumes.several(t), t)
        self.assertEqual((volume_of("তাফসীর ইব্‌ন কাসীর - সপ্তদশ খণ্ড"), plain("দ্য সেট")), ("17", "দ্য সেট"))
        self.assertEqual(volume_of("মুক্তিযুদ্ধ কোষ ১২শ খণ্ড"), "12")

    def test_a_part_of_a_volume(self):
        for t, v in (("উচ্চতর হিসাববিজ্ঞান পরিচয় ১ম খন্ড ৩য় ভাগ", "1/3"), ("বাংলা ও বাঙালির ইতিহাস ৪র্থ খণ্ড (২য় পর্ব)", "4/2"), ("পুঁজি (খণ্ড-৩, অংশ-১)", "3/1"),
                     ("কার্ল মার্কস পুঁজি-১ম খণ্ড (অংশ-২)", "1/2"), ("বাংলাদেশ ১৯৭১ (১ম খণ্ড-৪র্থ খণ্ড)", "1-4"), ("সহজ পাঠ ২য় ভাগ", "2")):
            self.assertEqual(volume_of(t), v, t)

    def test_no_volume(self):
        for t in ("প্রথম আলো", "সেই সময়(অখন্ড)", "Henry IV", "Dune Messiah", "১৯৭১", "1984", "Fahrenheit 451", "জীবনের প্রথম", "ক্লাস ১০", None, ""):
            self.assertIsNone(volume_of(t), t)


class Abouts(unittest.TestCase):
    def test_a_text_about_one_volume(self):
        for t in ("‘সাতকাহন’-এর দ্বিতীয় পর্ব। এর কেন্দ্রে আছেন দীপাবলী", "এটি তার পঞ্চম খণ্ড।", "বাংলা সংস্করণের একটি ভাগ।", "The first volume of a historical novel", "One part of a multi-part edition", "This is volume 2."):
            self.assertTrue(volumes.of_a_volume(t), t)
        for t in ("গিবন ছয় খণ্ডে লিখেছেন", "দুটি খণ্ডে প্রকাশিত উপন্যাস", "A novel in two volumes", "Part of the Rahe Amal series", None):
            self.assertFalse(volumes.of_a_volume(t), t)


class Layout(unittest.TestCase):
    def test_pages_of_the_whole(self):
        self.assertEqual(layout([("1", 480, "a"), ("2", 776, "a"), (None, 1134, "b")]), (["1", "2", None], {"volumes": 2, "pages": 1134}))
        self.assertEqual(layout([("1", 300, "a"), ("2", 310, "a"), ("1", 280, "b")])[1], {"volumes": 2, "pages": 610}, "one publisher's volumes, never two mixed")
        self.assertEqual(layout([("1", 300, "a"), ("2", 310, "b")])[1], {"volumes": 2}, "not known")
        self.assertEqual(layout([("1", 300, "a"), ("2", 310, "a")], 4)[1], {"volumes": 4}, "two of four are not the whole")

    def test_all_volumes_in_one_are_the_book(self):
        self.assertEqual(layout([("1-2", 987, "a"), ("1", 755, "a"), ("2", 626, "a")])[0], [None, "1", "2"])
        self.assertEqual(layout([("1-2", 987, "a"), ("3", 755, "a")])[0], ["1-2", "3"])


class Readers(unittest.TestCase):
    CARDS = [{"n": 1, "part": 1, "plain": "ক", "pop": 5, "pages": [{"id": "w", "title": "ক", "pop": 5}, {"id": "v1", "title": "ক ১", "pop": 1}, {"id": "v2", "title": "ক ২", "pop": 1}]},
             {"n": 2, "part": 1, "plain": "খ", "pop": 5, "pages": [{"id": "x1", "title": "খ ১", "pop": 1}, {"id": "x2", "title": "খ ২", "pop": 1}]},
             {"n": 3, "part": 1, "plain": "গ", "pop": 0, "planted": True, "pages": [{"id": "p1", "title": "গ", "pop": 1}, {"id": "p2", "title": "গ", "pop": 1}]}]
    GOOD = "1\tONE\t1=all, 2=1, 3=2\t2\tক\ta novel\n2\tSERIES\t\t\t\ttwo stories\n3\tSERIES\t\t\t\tseries\nEND\n"

    def run_with(self, a, b):
        with tempfile.TemporaryDirectory() as d:
            out = Path(d)
            (out / "cards.jsonl").write_text("".join(json.dumps(c) + "\n" for c in self.CARDS), encoding="utf-8")
            for r, x in (("a1", a), ("b1", b)):
                (out / r).mkdir()
                (out / r / "out.tsv").write_text(x, encoding="utf-8")
            volumes.decide(out)
            return [json.loads(x) for x in (out / "apply.jsonl").read_text(encoding="utf-8").splitlines()], (out / "open.tsv").read_text(encoding="utf-8")

    def test_both_agree(self):
        lines, open_ = self.run_with(self.GOOD, self.GOOD)
        self.assertEqual([x["action"] for x in lines], ["one_book", "own_volumes"])
        self.assertEqual((lines[0]["work"], lines[0]["volumes"], lines[0]["total"]), ("w", [{"work": "v1", "volume": "1"}, {"work": "v2", "volume": "2"}], 2))
        self.assertEqual(open_, "")

    def test_two_whole_pages_and_a_whole_named_after_a_volume(self):
        two = self.GOOD.replace("1=all, 2=1, 3=2", "1=all, 2=all, 3=2")
        lines, _ = self.run_with(two, two)
        self.assertEqual((lines[0]["work"], lines[0]["volumes"], "title" in lines[0]), ("w", [{"work": "v1", "volume": None}, {"work": "v2", "volume": "2"}], False))
        mixed = self.GOOD.replace("1=all, 2=1, 3=2", "2=all, 3=2")
        lines, _ = self.run_with(mixed, mixed)
        self.assertEqual((lines[0]["work"], lines[0]["title"]), ("v1", "ক"), "the page called volume 1 holds the whole: it gets the book's title")

    def test_one_volume_alone_is_left(self):
        alone = self.GOOD.replace("1=all, 2=1, 3=2", "3=2")
        lines, open_ = self.run_with(alone, alone)
        self.assertEqual([x["what"] for x in lines], ["unsure", "series"])
        self.assertIn("ক ২", open_)

    def test_another_volume_is_no_agreement(self):
        lines, open_ = self.run_with(self.GOOD, self.GOOD.replace("3=2", "3=3"))
        self.assertEqual([x["what"] for x in lines], ["unsure", "series"])
        self.assertIn("ক ২", open_)

    def test_a_shops_set(self):
        sold = self.GOOD.replace("1=all, 2=1, 3=2", "1=box, 2=1, 3=2").replace("2\tSERIES\t", "2\tSERIES\t2=box")
        lines, _ = self.run_with(sold, sold)
        self.assertEqual((lines[0]["work"], "sets" in lines[0]), ("w", False), "under the book's plain title it is the book's page")
        self.assertEqual([(x["action"], x.get("id")) for x in lines[1:]], [("own_volumes", None), ("set_out", "x2")])

    def test_who_joins_a_planted_series_is_not_used(self):
        self.assertEqual(self.run_with(self.GOOD, self.GOOD.replace("3\tSERIES\t\t\t\tseries", "3\tONE\t1=1, 2=2\t2\tগ\tx"))[0], [])

    def test_a_missing_answer_stops_the_part(self):
        self.assertEqual(self.run_with(self.GOOD, "1\tONE\t1=all, 2=1, 3=2\t2\tক\tx\n")[0], [])


class OnePage(unittest.TestCase):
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
        desk.finish(self.c, [])

    def one(self, q, *a):
        return self.c.execute(q, a).fetchone()

    def core(self):
        """Every row of the core that names one of the books in a column of ids."""
        out = {}
        for t in ("thing", "edition", "fixed_value", "series_book", "contents", "work_link", "external_id"):
            at = [c for (c,) in self.c.execute("SELECT column_name FROM information_schema.columns WHERE table_schema = 'core' AND table_name = %s AND data_type = 'uuid'", (t,))]
            out[t] = sorted(r for (r,) in self.c.execute(f"SELECT to_jsonb(t)::text FROM core.{t} t WHERE " + " OR ".join(f"{c} = ANY(%(ids)s::uuid[])" for c in at), {"ids": self.ids}))
        return out

    def shown(self):
        return sorted(r for (r,) in self.c.execute("SELECT (to_jsonb(w) || jsonb_build_object('e', (SELECT jsonb_agg(to_jsonb(e) ORDER BY e.id) FROM catalog.edition e WHERE e.work_id = w.id)))::text"
                                                   " FROM catalog.work w WHERE id = ANY(%s::uuid[])", (self.ids,)))

    def test_there_and_back(self):
        """Two volumes in a series of their own, one of them on a reader's shelf: one page, the volumes on its editions, every old address leads there."""
        a, b, reader = self.one("""SELECT x.work_id::text, y.id::text, x.user_id FROM library.entry x JOIN catalog.work w ON w.id = x.work_id AND w.visibility = 'listed' AND w.kind = 'single'
            CROSS JOIN LATERAL (SELECT o.id FROM catalog.work o WHERE o.visibility = 'listed' AND o.kind = 'single' AND o.id <> x.work_id
              AND NOT EXISTS (SELECT 1 FROM core.external_id i WHERE i.thing_id = o.id AND i.scheme = 'wikidata') AND (SELECT count(*) FROM catalog.edition e WHERE e.work_id = o.id) = 1
              AND NOT EXISTS (SELECT 1 FROM library.entry l WHERE l.work_id = o.id) ORDER BY o.id LIMIT 1) y ORDER BY x.work_id LIMIT 1""") or self.skipTest("no shelf here")
        self.ids = [a, b]
        s, no = desk.apply(self.c, [{"action": "series_new", "title": "পরীক্ষার বই", "works": [a, b]}], "test")
        self.assertEqual(no, [])
        desk.finish(self.c, s)
        series = self.one("SELECT series_id::text FROM core.series_book WHERE work_id = %s AND basis = 'test'", b)[0]
        core, shown = self.core(), self.shown()
        sets, no = desk.apply(self.c, [{"action": "one_book", "title": "পরীক্ষার বই", "volumes": [{"work": b, "volume": "2"}, {"work": a, "volume": "1"}], "reason": "test"}], "test")
        self.assertEqual(no, [])
        desk.finish(self.c, sets)
        w = self.one("SELECT new_id::text FROM catalog.redirect WHERE old_id = %s", a)[0]
        self.assertNotIn(w, (a, b), "a page of its own")
        self.assertEqual(self.one("SELECT new_id::text, reason FROM catalog.redirect WHERE old_id = %s", b), (w, "volume 2"))
        self.assertEqual(self.one("SELECT entity_type, new_id::text FROM catalog.redirect WHERE old_id = %s", series), ("series_work", w))
        self.assertIsNone(self.one("SELECT 1 FROM catalog.series WHERE id = %s", series))
        title, extra = self.one("SELECT title, extra FROM catalog.work WHERE id = %s", w)
        self.assertEqual((title, extra["one_book"]["volumes"]), ("পরীক্ষার বই", 2))
        self.assertEqual({v for (v,) in self.c.execute("SELECT DISTINCT extra->>'volume' FROM catalog.edition WHERE work_id = %s", (w,))}, {"1", "2"})
        self.assertIsNotNone(self.one("SELECT 1 FROM library.entry WHERE work_id = %s AND user_id = %s", w, reader), "the reader has the book")
        desk.finish(self.c, [desk.undo(self.c, sets[0], "test", "test")])
        self.assertEqual(self.core(), core)
        self.assertEqual(self.shown(), shown)
        self.assertIsNotNone(self.one("SELECT 1 FROM library.entry WHERE work_id = %s AND user_id = %s", a, reader), "and has the volume again")
        self.assertIsNotNone(self.one("SELECT 1 FROM catalog.series WHERE id = %s", series))

    def test_a_new_volume_comes_to_the_book(self):
        """A record of a volume, held or not, goes to its book's page, and never into the edition of another volume (core_import.place)."""
        from boio_catalog import core_import
        w = self.one("SELECT id::text FROM catalog.work WHERE extra ? 'one_book' AND title = 'প্রথম আলো'") or self.skipTest("not joined here")
        h = core_import.Held(self.c)
        k = next(k for k in h.on[w[0]] if h.volume_at(k) == "2")
        self.assertEqual(core_import.place(h, h.recs[k], hide=k)[:2], ("here", w[0]))
        for title, v in (("প্রথম আলো - ৩য় খণ্ড", "3"), ("প্রথম আলো ২", "2"), ("প্রথম আলো", None)):
            new = copy.copy(h.recs[k])
            for f, x in (("title", title), ("isbns", []), ("source_id", "test")):
                object.__setattr__(new, f, x)
            verdict, work, ed, _ = core_import.place(h, new)
            self.assertEqual((verdict, work), ("here", w[0]), title)
            self.assertTrue(ed is None or all(h.volume_at(x) == v for x in h.on[w[0]] if h.edition[x] == ed), title)

    def test_a_set_leads_to_the_book(self):
        """A shop's set has no page: its address and ISBN lead to the book, a reader's row goes along; undone, it has its page again."""
        a, b, box = (w for (w,) in self.c.execute("""SELECT w.id::text FROM catalog.work w JOIN core.edition e ON e.work_id = w.id JOIN core.isbn i ON i.edition_id = e.id WHERE w.kind = 'single'
            AND w.visibility = 'listed' AND NOT EXISTS (SELECT 1 FROM core.external_id x WHERE x.thing_id = w.id) AND NOT EXISTS (SELECT 1 FROM core.series_book s WHERE s.work_id = w.id)
            GROUP BY 1 HAVING count(*) = 1 ORDER BY 1 LIMIT 3"""))
        self.ids = [a, b, box]
        core, shown = self.core(), self.shown()
        sets, no = desk.apply(self.c, [{"action": "one_book", "title": "পরীক্ষার বই", "volumes": [{"work": a, "volume": "1"}, {"work": b, "volume": "2"}], "sets": [box], "reason": "test"}], "test")
        self.assertEqual(no, [])
        desk.finish(self.c, sets)
        w = self.one("SELECT new_id::text FROM catalog.redirect WHERE old_id = %s", a)[0]
        self.assertEqual(self.one("SELECT entity_type, new_id::text FROM catalog.redirect WHERE old_id = %s", box), ("work", w))
        self.assertIsNone(self.one("SELECT 1 FROM catalog.work WHERE id = %s", box))
        self.assertEqual(self.one("SELECT cardinality(isbns) FROM catalog.set_bundle WHERE work_id = %s", box)[0], 1)
        desk.finish(self.c, [desk.undo(self.c, sets[0], "test", "test")])
        self.assertEqual((self.core(), self.shown()), (core, shown))
        self.assertIsNone(self.one("SELECT 1 FROM catalog.set_bundle WHERE work_id = %s", box))

    def test_what_is_refused(self):
        a, b = (w for (w,) in self.c.execute("SELECT id::text FROM catalog.work WHERE kind = 'single' ORDER BY id LIMIT 2"))
        for o in ({"title": "নাম ২"}, {}, {"title": "নাম", "volumes": [{"work": a, "volume": "second"}]}):
            _, no = desk.apply(self.c, [{"action": "one_book", "volumes": [{"work": a, "volume": "1"}, {"work": b, "volume": "2"}], "reason": "test", **o}], "test")
            self.assertEqual(len(no), 1, o)


if __name__ == "__main__":
    unittest.main()
