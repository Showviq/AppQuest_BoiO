"""People's decisions (catalog.decision) and owner overrides as build applies them (README
"Decisions"). Tiny in-memory fixtures, one or more per decision kind; the DB cases (load, overrides
into a temp schema) run inside a transaction that is rolled back, and skip without the DB.

    .venv/Scripts/python tests/test_decisions.py      (or: python -m unittest discover -s tests)
"""
from __future__ import annotations

import datetime as dt
import os
import sys
import unittest
import uuid
from collections import Counter

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from boio_catalog import decisions as D  # noqa: E402
from boio_catalog.build import (DSU, Cand, Resolver, _contributions, _link_names, _link_wikidata,  # noqa: E402
                                contents_lines, description_value, titles_agree)

U = [str(uuid.UUID(int=i)) for i in range(40)]   # stable fake ids


def row(kind, s=None, o=None, data=None, revoked=False, ref="review:1"):
    return {"kind": kind, "subject_id": s, "object_id": o, "data": data or {}, "ref": ref,
            "revoked_at": "2026-12-01" if revoked else None}


def meta(eid, tk, authors=(), translators=()):
    """An ed_meta tuple (build.py: 0 eid, 1 title_key, 2 first author, 11 authors, 14 translators)."""
    a = list(authors)
    return (eid, tk, a[0] if a else None, None, None, None, [], tk, None, None, [], a, [], "bn",
            tuple(translators), None, 1)


class FakeConn:
    """Resolver reads catalog.key_map: (natural_key, id, created_at) rows."""

    def __init__(self, rows):
        self.rows = rows

    def execute(self, *_):
        return self.rows


class ParseTest(unittest.TestCase):
    keys = {("person", U[1]): ["n:ishtiaq hasan", "n:ইশতিয়াক হাসান"], ("person", U[2]): ["n:istiak hasan"],
            ("publisher", U[3]): ["n:anyaprokash"], ("publisher", U[4]): ["n:অন্যপ্রকাশ"],
            ("work", U[10]): ["ed:" + U[20], "ed:" + U[21]], ("work", U[11]): ["ed:" + U[22]]}

    def test_revoked_rows_are_ignored(self):
        d = D.parse([row("merge_work", U[10], U[11], revoked=True)], {}, self.keys)
        assert d.merge_work == [] and d.counts() == {}

    def test_not_same_splits_one_spelling_out_of_a_cluster(self):
        # curate {"action": "not_same_publisher", "a_key": "n:dhaka prakashani", "b": <আগামী>} (run 12)
        keys = {("publisher", U[5]): ["n:আগামী প্রকাশনী", "n:agamee prakashani", "n:dhaka prakashani"]}
        d = D.parse([row("not_same_publisher", U[5], U[5], {"a_key": "n:dhaka prakashani",
                                                            "b_keys": ["n:agamee prakashani", "n:আগামী প্রকাশনী"]})],
                    {}, keys)
        assert d.not_same["publisher"] == [({"n:dhaka prakashani"}, {"n:agamee prakashani", "n:আগামী প্রকাশনী"}, "review:1")]
        dsu = DSU()
        for n in ("n:dhaka prakashani", "n:agamee prakashani", "n:আগামী প্রকাশনী", "n:ঢাকা প্রকাশনী"):
            dsu.find(n)
        D.link_decisions(dsu, d.not_same["publisher"], [])
        edges = Counter({("n:dhaka prakashani", "n:আগামী প্রকাশনী"): 20, ("n:agamee prakashani", "n:আগামী প্রকাশনী"): 5,
                         ("n:dhaka prakashani", "n:ঢাকা প্রকাশনী"): 1})
        _link_names(dsu, [], {"n:আগামী প্রকাশনী": True, "n:ঢাকা প্রকাশনী": True}, edges, "publisher_link", {})
        assert dsu.find("n:agamee prakashani") == dsu.find("n:আগামী প্রকাশনী")
        assert dsu.find("n:dhaka prakashani") != dsu.find("n:আগামী প্রকাশনী")
        assert dsu.find("n:dhaka prakashani") == dsu.find("n:ঢাকা প্রকাশনী")
        # without b_keys, a not_same on one id is still unusable (nothing differs)
        d = D.parse([row("not_same_publisher", U[5], U[5], {"a_key": "n:dhaka prakashani"})], {}, keys)
        assert d.not_same["publisher"] == [] and d.skipped["not_same_publisher"] == 1

    def test_split_edition(self):
        keys = {**self.keys, ("work", U[12]): ["ed:" + U[23]]}
        d = D.parse([row("split_edition", U[21], U[10], {"group": U[21]}),
                     row("split_edition", U[22], U[11], {"group": U[22], "into": U[12]}),
                     row("split_edition", None, U[10])], {}, keys)
        assert d.counts()["split_edition"] == 2 and d.skipped["split_edition"] == 1
        idx = {U[20]: 0, U[21]: 1, U[22]: 2, U[23]: 3, U[24]: 4}
        works = lambda w: sorted(idx[e] for e in d.work_eds.get(w, ()) if e in idx)  # noqa: E731
        d.work_eds[U[11]] = [U[22], U[24]]
        out = D.split_groups(d.split_edition, idx.get, works, Counter())
        assert [(g.work, g.idxs, g.rest, g.into) for g in out] == [(U[10], [1], [0], []), (U[11], [2], [4], [3])]
        # the edition's key no longer carries the id of the work it left; another id stays
        k = {"ed:1": uuid.UUID(U[10]), "ed:2": uuid.UUID(U[12]), "ed:0": uuid.UUID(U[10])}
        D.forget_split_ids(k, out, lambda i: f"ed:{i}")
        assert k == {"ed:2": uuid.UUID(U[12]), "ed:0": uuid.UUID(U[10])}

    def test_split_edition_with_nothing_left_does_nothing(self):
        d = D.parse([row("split_edition", U[22], U[11])], {}, self.keys)
        st = Counter()
        assert D.split_groups(d.split_edition, {U[22]: 2}.get, lambda w: [2], st) == []
        assert st["split_edition: nothing to split from"] == 1

    def test_same_and_not_same_use_keys(self):
        d = D.parse([row("same_person", U[1], U[2], {"a_key": "n:ishtiaq hasan", "b_key": "n:istiak hasan"}),
                     row("not_same_publisher", U[3], U[4])], {}, self.keys)
        assert d.same["person"] == [({"n:ishtiaq hasan"}, {"n:istiak hasan"}, "review:1")]
        assert d.not_same["publisher"] == [({"n:anyaprokash"}, {"n:অন্যপ্রকাশ"}, "review:1")]

    def test_ids_follow_redirects(self):
        # the "duplicate" report named U[5], since merged into U[1]: U[1]'s keys are used
        d = D.parse([row("same_person", U[5], U[2])], {U[5]: U[1]}, self.keys)
        assert d.same["person"][0][0] == {"n:ishtiaq hasan", "n:ইশতিয়াক হাসান"}

    def test_not_same_after_a_wrong_merge_keeps_what_differs(self):
        # both ids now one person: only the keys that differ can be held apart; none here
        d = D.parse([row("not_same_person", U[5], U[1])], {U[5]: U[1]}, self.keys)
        assert d.not_same["person"] == [] and d.skipped["not_same_person"] == 1

    def test_work_editions_and_people_from_key_map(self):
        d = D.parse([row("drop_credit", U[10], U[1], {"role": "author"}),
                     row("translator_credit", U[11], U[10], {"person_ids": [U[2]]})], {}, self.keys)
        assert d.work_eds[U[10]] == [U[20], U[21]] and d.work_eds[U[11]] == [U[22]]
        assert d.person_keys[U[2]] == ["n:istiak hasan"]
        assert d.drop_credit == [(U[10], U[1], "author")]
        assert d.translator_credit == [(U[11], U[10], {U[2]}, "review:1")]

    def test_other_kinds(self):
        d = D.parse([row("isbn_same_edition", U[20], data={"isbn": "9789840000001", "source": "rokomari", "source_id": 77}),
                     row("work_relation", U[10], U[11], {"kind": "adaptation_of", "detail": "comic"}),
                     row("work_wikidata", U[10], data={"qid": "Q1"}),
                     row("not_work_wikidata", U[11], data={"qid": "Q2"}),
                     row("not_work_wikidata", U[11]),   # no QID: skipped
                     row("person_wikidata", U[2], data={"qid": "Q9", "key": "n:istiak hasan"}),
                     row("teleport", U[20], U[10])], {}, self.keys)
        assert d.isbn_same == {("9789840000001", "rokomari", "77")}
        assert d.work_relation == [(U[10], U[11], "adaptation_of", "comic")]
        assert d.work_wikidata == {U[10]: "Q1"}
        assert d.person_wikidata == [({"n:istiak hasan"}, "Q9")]
        assert d.not_work_wikidata == [(U[11], "Q2")] and U[11] in d.work_eds
        assert d.skipped == Counter({"teleport": 1, "not_work_wikidata": 1})   # unknown kind; no QID

    def test_merge_targets_follow_chains(self):
        d = D.parse([row("merge_work", U[10], U[11]), row("merge_work", U[11], U[12])], {}, {})
        assert d.merge_targets() == {U[12]}


class PeopleTest(unittest.TestCase):
    """same_person / not_same_person, same_publisher / not_same_publisher (person and publisher
    DSUs work the same way: link_decisions, then the rules)."""

    def dsu(self, *nodes):
        d = DSU()
        for n in nodes:
            d.find(n)
        return d

    def test_veto_blocks_direct_and_transitive_unions(self):
        d = self.dsu("a", "b", "c")
        d.forbid("x", ["a"], ["b"])
        assert d.union("a", "b") is None
        assert d.union("b", "c") is not None      # c joins b's side
        assert d.union("a", "c") is None          # would put a and b together
        assert d.find("a") != d.find("b") and len(d.vetoed) == 2

    def test_not_same_beats_strong_evidence_in_link_names(self):
        d = self.dsu("n:masum khan", "n:michael madhusudan dutt")
        st = D.link_decisions(d, [({"n:masum khan"}, {"n:michael madhusudan dutt"}, "r")], [])
        review = []
        _link_names(d, review, {}, Counter({("n:masum khan", "n:michael madhusudan dutt"): 5}), "person_link", {})
        assert st == {"vetoes": 1} and d.find("n:masum khan") != d.find("n:michael madhusudan dutt")

    def test_same_joins_without_evidence_even_two_bangla_names(self):
        d = self.dsu("n:অন্যপ্রকাশ", "n:অন্য প্রকাশ লিমিটেড", "n:other")
        st = D.link_decisions(d, [], [({"n:অন্যপ্রকাশ"}, {"n:অন্য প্রকাশ লিমিটেড"}, "r")])
        assert st == {"same": 1} and d.find("n:অন্যপ্রকাশ") == d.find("n:অন্য প্রকাশ লিমিটেড")

    def test_same_respects_a_veto_and_ignores_unknown_nodes(self):
        d = self.dsu("a", "b")
        st = D.link_decisions(d, [({"a"}, {"b"}, "r1")], [({"a"}, {"b"}, "r2"), ({"a"}, {"gone"}, "r3")])
        assert st == {"vetoes": 1, "same blocked by a veto": 1, "same missing a side": 1}
        assert "gone" not in d.p   # no ghost person for a name no source spells

    def test_wikidata_person_step(self):
        """person_wikidata ties a name to a QID first; not_same_person stops a Wikidata link."""
        class TKey:
            def prime(self, _):
                pass

            def __call__(self, s):
                return s.replace(" ", "") if s else None
        wd = {"persons": {"Q1": {"labels": {"en": "Ernest Hemingway"}, "aliases": {"en": ["Ernest Hemmingway"]}}},
              "works": {"W": {"authors": ["Q1"], "works": [{"confidence": "high", "edition_ids": [U[20]]}]}}}
        cands = [Cand("nanl", "1", authors=["Ernest Hemingway"]), Cand("rokomari", "2", authors=["Ernest Hemmingway"])]
        norm = lambda s: s.lower()  # noqa: E731
        a, b = "n:ernest hemingway", "n:ernest hemmingway"

        d, review = self.dsu(a, b), []
        node_q, links = _link_wikidata(d, review, [[0, 1]], cands, [U[20]], wd, norm, TKey(), {})
        assert node_q == {a: "Q1", b: "Q1"} and d.find(a) == d.find(b)          # the rule alone

        d, review = self.dsu(a, b), []
        D.link_decisions(d, [({a}, {b}, "r")], [])
        node_q, links = _link_wikidata(d, review, [[0, 1]], cands, [U[20]], wd, norm, TKey(), {})
        assert d.find(a) != d.find(b) and links == []                           # vetoed

        d, review = self.dsu(a, b), []
        node_q, _ = _link_wikidata(d, review, [[0, 1]], cands, [U[20]], wd, norm, TKey(), {}, {a: "Q7"})
        assert node_q[a] == "Q7" and node_q.get(b) == "Q1" and d.find(a) != d.find(b)
        assert [r[0] for r in review] == ["person_wikidata"]                    # a is Q7, not Q1


class EditionTest(unittest.TestCase):
    def test_isbn_same_edition_keeps_the_record_on_the_isbn(self):
        cands = [Cand("nanl", "9789840000001", isbns=["9789840000001"], title="পদ্মানদীর মাঝি"),
                 Cand("rokomari", "77", isbns=["9789840000001"], title="Padma Nadir Majhi (Hardcover)")]
        agree = lambda a, b: titles_agree(a, b, lambda s: s.lower())  # noqa: E731
        cands[1].title = "সম্পূর্ণ অন্য বই"   # same script, titles disagree
        assert D.split_isbn_group([0, 1], cands, agree, set()) == [[0], [1]]                 # the rule splits
        keep = {("9789840000001", "rokomari", "77")}
        assert D.split_isbn_group([0, 1], cands, agree, keep) == [[0, 1]]                    # the decision keeps it


class WorkTest(unittest.TestCase):
    def test_merge_work_into_survives(self):
        old, new = uuid.UUID(U[10]), uuid.UUID(U[11])
        t0 = dt.datetime(2026, 1, 1, tzinfo=dt.timezone.utc)
        rows = [("ed:a", old, t0), ("ed:b", new, t0 + dt.timedelta(days=1))]
        r = Resolver(FakeConn(rows), "work")
        assert r.resolve([["ed:a", "ed:b"]]) == [old]                     # the rule: oldest id
        r = Resolver(FakeConn(rows), "work")
        assert r.resolve([["ed:a", "ed:b"]], prefer={U[11]}) == [new]      # merge_work: `into`
        assert r.current(U[10]) == U[11] and r.current(U[11]) == U[11]

    def test_a_work_whose_edition_joined_another_redirects(self):
        kept, lost, alive = (uuid.UUID(U[i]) for i in (10, 11, 12))
        t0 = dt.datetime(2026, 1, 1, tzinfo=dt.timezone.utc)
        r = Resolver(FakeConn([("ed:a", kept, t0), ("ed:b", lost, t0), ("ed:c", alive, t0), ("ed:d", alive, t0)]), "work")
        assert r.resolve([["ed:a"], ["ed:c"]]) == [kept, alive]     # editions b and d joined edition a
        assert r.follow({"ed:b": kept, "ed:d": kept, "ed:never": kept}) == 1
        assert r.redirects == [(lost, kept)]                        # alive still has an edition: it stays

    def test_merge_and_not_same_work_in_the_work_dsu(self):
        ed = [meta(0, "a", ["p"]), meta(1, "a", ["p"]), meta(2, "b", ["q"])]
        w = DSU()
        for i in range(3):
            w.find(i)
        w.forbid(("w", 0), {0}, {1})                       # not_same_work: editions 0 and 1
        for i, m in enumerate(ed):
            w.union(("ta", m[1], m[11][0]), i)              # same title + author: would merge 0 and 1
        assert w.find(0) != w.find(1)
        assert w.union(2, 0) is not None                    # merge_work 2 → 0
        assert w.find(2) == w.find(0) and w.union(2, 1) is None

    def test_translator_credit(self):
        ed = [meta(U[20], "vegetarian", [U[1]]), meta(U[21], "vegetarian", [U[2]], [U[1]]),
              meta(U[22], "x", [U[3], U[1]])]
        moved = D.recredit_translators(ed, [0, 1, 2], {U[1]})
        # only the named person's author credits move; other authors stay (U[3] on edition 2)
        assert moved == [(U[20], U[1]), (U[22], U[1])]
        assert ed[0][11] == [] and ed[0][2] is None and ed[0][14] == (U[1],)
        assert ed[1][11] == [U[2]] and ed[2][11] == [U[3]] and ed[2][2] == U[3] and ed[2][14] == (U[1],)
        rows = [(U[20], U[1], "author", 0), (U[20], U[1], "translator", 1), (U[21], U[2], "author", 0)]
        assert list(_contributions(rows, set(moved), set())) == [(U[20], U[1], "translator", 0), (U[21], U[2], "author", 0)]

    def test_drop_credit(self):
        ed = [meta(U[20], "p", [U[4], U[1]]), meta(U[21], "p", [U[4]], [U[4]])]
        assert D.drop_credits(ed, [0, 1], {U[4]}, "author") == 2
        assert ed[0][11] == [U[1]] and ed[0][2] == U[1] and ed[1][2] is None
        assert D.drop_credits(ed, [1], {U[4]}, "translator") == 1 and ed[1][14] == ()
        rows = [(U[20], U[4], "author", 0), (U[20], U[1], "author", 1)]
        assert list(_contributions(rows, set(), {(U[20], U[4], "author")})) == [(U[20], U[1], "author", 1)]

    def test_work_wikidata(self):
        ed_wd, seed = {0: "Q2"}, {"Q2": {0}}
        n = D.wikidata_seeds({0: "Q1", 1: "Q1", 2: "Q404"}, ed_wd, seed, {"Q1", "Q2"})
        assert n == 2 and ed_wd == {0: "Q1", 1: "Q1"} and seed == {"Q2": set(), "Q1": {0, 1}}


class OverrideValueTest(unittest.TestCase):
    def test_description(self):
        assert description_value({"text": " Own words ", "source": "author", "url": None}) == ("Own words", "author", None)
        assert description_value({"text": "x", "source": "elsewhere", "url": "javascript:1"}) == ("x", "librarian", None)
        assert description_value({"text": None, "source": None}) is None      # back to the pipeline
        assert description_value(None) is None
        assert description_value("hand-written") == ("hand-written", "librarian", None)

    def test_contents(self):
        assert contents_lines(["  এক ", "", "দুই"]) == ["এক", "দুই"]
        assert contents_lines([]) == [] and contents_lines("x") == []


def _db():
    try:
        from boio_catalog.db import connect
        conn = connect()
        conn.execute("SELECT 1 FROM catalog.decision LIMIT 1")
        return conn
    except Exception:
        return None


class DbTest(unittest.TestCase):
    """Tiny DB checks; everything is rolled back."""

    @classmethod
    def setUpClass(cls):
        cls.conn = _db()
        if cls.conn is None:
            raise unittest.SkipTest("catalog DB not running")

    @classmethod
    def tearDownClass(cls):
        cls.conn.close()

    def tearDown(self):
        self.conn.rollback()

    def test_load_follows_redirects_and_skips_revoked(self):
        c = self.conn
        a, b, gone = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
        c.execute("INSERT INTO catalog.key_map (entity_type, natural_key, id) VALUES ('work', %s, %s), ('work', %s, %s)",
                  (f"ed:{U[30]}", a, f"ed:{U[31]}", b))
        c.execute("INSERT INTO catalog.redirect (entity_type, old_id, new_id) VALUES ('work', %s, %s)", (gone, a))
        c.execute("INSERT INTO catalog.decision (kind, subject_type, subject_id, object_type, object_id, decided_by, source) "
                  "VALUES ('merge_work', 'work', %s, 'work', %s, 't', 'test:1')", (b, gone))
        c.execute("INSERT INTO catalog.decision (kind, subject_type, subject_id, object_type, object_id, decided_by, revoked_at) "
                  "VALUES ('not_same_work', 'work', %s, 'work', %s, 't', now())", (a, b))
        d = D.load(c)
        mine = [m for m in d.merge_work if m[2] == "test:1"]
        assert mine == [(str(b), str(a), "test:1")]
        assert d.work_eds[str(a)] == [U[30]] and d.work_eds[str(b)] == [U[31]]
        assert not any(x[:2] == (str(a), str(b)) for x in d.not_same_work)

    def test_description_and_contents_overrides(self):
        from boio_catalog.build import apply_contents, apply_overrides
        c, w = self.conn, uuid.uuid4()
        # every table an override in the live database may name (the test sees all of catalog.override)
        for t in ("work", "edition", "person", "publisher", "field_source", "work_content", "work_relation"):
            c.execute(f"CREATE TEMP TABLE {t} (LIKE catalog.{t} INCLUDING DEFAULTS INCLUDING INDEXES) ON COMMIT DROP")
        c.execute("INSERT INTO pg_temp.work (id, title, description, description_source, description_url) "
                  "VALUES (%s, 'বই', 'wiki text', 'wikipedia', 'https://bn.wikipedia.org/x')", (w,))
        c.execute("INSERT INTO pg_temp.work_content (work_id, position, title, source) VALUES (%s, 1, 'from wikipedia', 'wikipedia')", (w,))
        c.execute("INSERT INTO pg_temp.work_relation (work_id, related_work_id, kind) VALUES (%s, %s, 'contains')", (w, uuid.uuid4()))
        ins = ("INSERT INTO catalog.override (entity_type, entity_id, field, value, editor, created_at) "
               "VALUES ('work', %s, %s, %s::jsonb, 't', now() + %s * interval '1 second')")
        c.execute(ins, (w, "description", '{"text": "লেখকের কথা", "source": "author", "url": null}', 1))
        c.execute(ins, (w, "contents", '["প্রথম গল্প", "দ্বিতীয় গল্প"]', 1))
        apply_overrides(c, "pg_temp")
        apply_contents(c, "pg_temp")
        r = c.execute("SELECT description, description_source, description_url, extra->'contents' FROM pg_temp.work").fetchone()
        assert r == ("লেখকের কথা", "author", None, ["প্রথম গল্প", "দ্বিতীয় গল্প"])
        assert c.execute("SELECT position, title, source FROM pg_temp.work_content ORDER BY 1").fetchall() == [
            (1, "প্রথম গল্প", "owner"), (2, "দ্বিতীয় গল্প", "owner")]
        assert c.execute("SELECT count(*) FROM pg_temp.work_relation").fetchone()[0] == 0
        # newest edit clears the text: back to the pipeline's description (re-staged by the next build)
        c.execute("UPDATE pg_temp.work SET description = 'wiki text', description_source = 'wikipedia'")
        c.execute(ins, (w, "description", '{"text": null, "source": null, "url": null}', 2))
        apply_overrides(c, "pg_temp")
        assert c.execute("SELECT description_source FROM pg_temp.work").fetchone()[0] == "wikipedia"


class SubmitterTest(unittest.TestCase):
    def test_submitter_credited_as_author(self):
        """build._submitter_credits: a registrant credited as sole author of NANL reprints of several
        famous works loses the credit, and each edition is pointed at the real author's work."""
        from collections import Counter
        from boio_catalog.build import _submitter_credits

        def m(tk, title, authors, bits=1):
            x = [None] * 17
            x[1], x[2], x[7], x[11], x[15], x[16] = tk, authors[0] if authors else None, title, list(authors), None, bits
            return tuple(x)
        famous = [("পদ্মানদীরমাঝি", "পদ্মানদীর মাঝি", "MANIK"), ("যোগাযোগ", "যোগাযোগ", "TAGORE"),
                  ("রুপশিবাংলা", "রূপসী বাংলা", "JIBANANANDA")]
        ed = [m(tk, t, [a], 4) for tk, t, a in famous for _ in range(10)]
        first = len(ed)
        ed += [m(tk, t, ["SOMA"]) for tk, t, _ in famous]
        ed += [m("আমারবই", "আমার বই", ["SOMA"])]                       # her own book: untouched
        ed += [m("পদ্মানদীরমাঝি", "পদ্মানদীর মাঝি", ["OTHER"]),          # one reprint is no pattern
               m("শ্রেষ্ঠগল্প", "শ্রেষ্ঠ গল্প", ["X"])]
        drops, stats = [], Counter()
        moves = _submitter_credits(ed, drops, stats)
        assert sorted(moves) == [(first, "MANIK"), (first + 1, "TAGORE"), (first + 2, "JIBANANANDA")], moves
        assert all(ed[i][11] == [] for i in range(first, first + 3)) and ed[first + 3][11] == ["SOMA"]
        assert ed[first + 4][11] == ["OTHER"] and drops == [([first, first + 1, first + 2], {"SOMA"}, "author")]
        # a big author of their own is never a submitter (শরৎচন্দ্র credited on someone's শ্রেষ্ঠ উপন্যাস)
        ed2 = [x for x in ed] + [m("দেবদাস", "দেবদাস", ["SOMA"], 4) for _ in range(10)]
        assert _submitter_credits(ed2, [], Counter()) == []


if __name__ == "__main__":
    unittest.main()
