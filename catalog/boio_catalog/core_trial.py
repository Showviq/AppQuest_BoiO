"""The proof on real data: random changes on a copy, a page remake after each one, then every page from scratch. The two must be the same,
and with everything undone, in any order, today's pages must be back.

    python -m boio_catalog.core_trial --db boio_core_trial --changes 60 --seed 1 [--imports 10] [--only "merge publisher,set house"]

--imports: so many placed records are taken out first and come in again between the other changes, as core_import places them.

Nothing is kept: it runs in one transaction that is rolled back. Expects the catalog of the copy to be the core's own (`python -m boio_catalog.pages all` first).
"""
from __future__ import annotations

import argparse
import random
import sys
import time
from collections import Counter

import psycopg

from . import pages
from .core_check import diff, save
from .db import copy_of
from .desk import NEW_HOUSE

KINDS = ("merge work", "merge work", "merge person", "merge edition", "merge publisher", "merge series", "split person", "split work", "move", "set", "set house", "role", "wikidata")
ONE = lambda c, q, *a: [r[0] for r in c.execute(q, a)]


def step(c, rnd: random.Random, kinds=KINDS):
    """(action, sql, arguments): mostly between things a person could really confuse."""
    w = rnd.choice(ONE(c, "SELECT id::text FROM catalog.work TABLESAMPLE SYSTEM (0.2) WHERE orig_title IS NOT NULL OR random() < .3"))
    kind = rnd.choice(kinds)
    who = ONE(c, "SELECT DISTINCT c.person_id::text FROM catalog.contribution c JOIN catalog.edition e ON e.id = c.edition_id WHERE e.work_id = %s ORDER BY 1", w)
    near = ONE(c, """SELECT DISTINCT e.work_id::text FROM catalog.contribution c JOIN catalog.edition e ON e.id = c.edition_id WHERE c.person_id = ANY(%s::uuid[]) AND e.work_id <> %s
                     ORDER BY 1 LIMIT 200""", who, w)
    eds = ONE(c, "SELECT id::text FROM core.edition WHERE work_id = %s ORDER BY 1", w)
    if kind == "merge work" and near:
        return kind, "SELECT desk.merge(%s, %s)", (w, rnd.choice(near))
    if kind == "merge person" and who:
        other = ONE(c, "SELECT DISTINCT person_id::text FROM catalog.contribution TABLESAMPLE SYSTEM (0.1) ORDER BY 1")
        return kind, "SELECT desk.merge(%s, %s)", tuple(rnd.sample([rnd.choice(who), rnd.choice(other)], 2))
    if kind == "merge edition" and len(eds) > 1:
        return kind, "SELECT desk.merge(%s, %s)", tuple(rnd.sample(eds, 2))
    if kind == "merge publisher":
        small = ONE(c, "SELECT id::text FROM catalog.publisher WHERE works BETWEEN 2 AND 400 ORDER BY id" if rnd.random() < .5 else "SELECT id::text FROM catalog.publisher WHERE works BETWEEN 2 AND 40 ORDER BY id LIMIT 60")
        return kind, "SELECT desk.merge(%s, %s)", tuple(rnd.sample(small, 2))
    if kind == "merge series":
        return kind, "SELECT desk.merge(%s, %s)", tuple(rnd.sample(ONE(c, "SELECT id::text FROM catalog.series ORDER BY id"), 2))
    if kind == "split person" and who:
        p = rnd.choice(who)
        cr = ONE(c, "SELECT id FROM core.credit WHERE person_id = %s ORDER BY id", p)
        if len(cr) > 1:
            return kind, "SELECT desk.split_person(%s, %s)", (p, rnd.sample(cr, rnd.randint(1, len(cr) - 1)))
    if kind == "split work" and len(eds) > 1:
        return kind, "SELECT desk.split_work(%s, %s::uuid[])", (w, rnd.sample(eds, rnd.randint(1, len(eds) - 1)))
    if kind == "move" and eds:
        r = c.execute("SELECT source, source_id FROM core.record_link WHERE edition_id = ANY(%s::uuid[]) ORDER BY random() LIMIT 1", (eds,)).fetchone()
        to = ONE(c, "SELECT id::text FROM core.edition WHERE work_id = ANY(%s::uuid[]) ORDER BY 1", near)
        return kind, "SELECT desk.move_record(%s, %s, %s)", (*r, rnd.choice((None, rnd.choice(to) if to else None)))
    if kind == "set":
        f, v = rnd.choice((("title", '"নতুন নাম"'), ("first_year", "1950"), ("visibility", '"unlisted"'), ("orig_lang", '"en"')))
        return kind, "INSERT INTO core.fixed_value (thing_id, field, value, basis) VALUES (%s, %s, %s, 'trial') ON CONFLICT (thing_id, field) DO UPDATE SET value = excluded.value", (w, f, v)
    if kind == "set house" and eds:       # a publisher said by hand, sometimes one that is merged later
        house = ONE(c, "SELECT id::text FROM catalog.publisher WHERE works BETWEEN 2 AND 40 ORDER BY id LIMIT 60")
        return kind, "INSERT INTO core.fixed_value (thing_id, field, value, basis) VALUES (%s, 'publisher_id', to_jsonb(%s::text), 'trial') ON CONFLICT (thing_id, field) DO UPDATE SET value = excluded.value", (rnd.choice(eds), rnd.choice(house))
    if kind == "role" and who:
        return kind, "UPDATE core.credit SET role = CASE role WHEN 'author' THEN 'translator' ELSE 'author' END WHERE person_id = %s AND source_id IN (SELECT source_id FROM core.record_link WHERE edition_id = ANY(%s::uuid[]))", (rnd.choice(who), eds)
    if kind == "wikidata":
        return kind, "DELETE FROM core.external_id WHERE scheme = 'wikidata' AND thing_id = ANY(%s::uuid[])", ([w, *who],)
    return None


def do(c, action: str, sql: str, args: tuple) -> int:
    with c.transaction():
        s = c.execute("SELECT desk.begin(%s, 'trial', 'trial')", (action,)).fetchone()[0]
        c.execute(sql, args)
        if action == "merge publisher":
            c.execute(NEW_HOUSE, dict(zip(("gone", "stays"), args)))
        if not c.execute("SELECT 1 FROM desk.change WHERE set_id = %s LIMIT 1", (s,)).fetchone():
            raise psycopg.errors.RaiseException("nothing changed")
        c.execute("SET CONSTRAINTS ALL IMMEDIATE")
        c.execute("SET CONSTRAINTS ALL DEFERRED")
    return s


def undo(c, s: int) -> int:
    with c.transaction():
        u = c.execute("SELECT desk.undo(%s, 'trial', 'trial')", (s,)).fetchone()[0]
        c.execute("SET CONSTRAINTS ALL IMMEDIATE")
        c.execute("SET CONSTRAINTS ALL DEFERRED")
    return u


def differs(d: dict) -> dict:
    return {t: {k: v for k, v in n.items() if k != "rows"} for t, n in d.items() if len(n) > 1}


def take_out(c, n: int) -> list[tuple]:
    """n placed records leave the core (their edition keeps another one); they come in again as new ones."""
    ks = c.execute("""SELECT source, source_id FROM core.record_link l JOIN clean.record USING (source, source_id) WHERE edition_id IS NOT NULL AND publisher_id IS NOT NULL
        AND (SELECT count(*) FROM core.record_link o WHERE o.edition_id = l.edition_id) > 1 AND EXISTS (SELECT 1 FROM core.credit c WHERE (c.source, c.source_id) = (l.source, l.source_id))
        ORDER BY md5(source_id || random()::text) LIMIT %s""", (n,)).fetchall()
    c.execute("SELECT desk.begin('take out', 'trial', 'trial')")
    s = c.execute("SELECT max(id) FROM desk.change_set").fetchone()[0]
    for k in ks:
        c.execute("DELETE FROM core.credit WHERE source = %s AND source_id = %s", k)
        c.execute("DELETE FROM core.record_link WHERE source = %s AND source_id = %s", k)
    c.execute("SET CONSTRAINTS ALL IMMEDIATE")
    c.execute("SET CONSTRAINTS ALL DEFERRED")
    pages.remake(c, **pages.touched(c, [s]))
    return [tuple(k) for k in ks]


def main(c, changes: int, seed: int, imports: int = 0, kinds=KINDS) -> int:
    rnd, t0, took, sets = random.Random(seed), time.monotonic(), Counter(), []
    n, refused, slow = Counter(), Counter(), Counter()
    c.execute("SELECT setseed(%s)", (seed / 1000,))
    h, out = None, []
    if imports:
        from .core_import import Held, put
        out = take_out(c, imports)
        h = Held(c)
    save(c, "at_start")
    while len(sets) < changes or out:
        coming = out and (len(sets) >= changes or rnd.random() < .3)
        if not (x := ("import",) if coming else step(c, rnd, kinds)):
            continue
        try:
            s = put(c, h, h.recs[out.pop()], "trial", rnd.choice((None, "new")))[0] if coming else do(c, *x)
        except psycopg.Error as e:
            refused[str(e).split("\n")[0].split(":")[-1][:60]] += 1
            continue
        t = time.monotonic()
        pages.remake(c, **pages.touched(c, [s]))
        t = time.monotonic() - t
        n[x[0]] += 1
        took[x[0]] += t
        slow[x[0]] = max(slow[x[0]], t)
        sets.append((x[0], s))
    print(f"{len(sets)} changes in {time.monotonic() - t0:.0f} s; one change's pages, mean and longest seconds:", {k: (round(took[k] / n[k], 1), round(slow[k], 1)) for k in n}, flush=True)
    print("refused:", dict(refused), flush=True)
    save(c, "small")
    print("made from scratch, rows that change:", dict(pages.remake(c)), flush=True)
    a = differs(diff(c, "small", 3))
    print(f"SMALL REMAKES = ONE FULL REMAKE: {'yes' if not a else a}", f"{time.monotonic() - t0:.0f} s", flush=True)
    left, again = list(sets), 0
    while left:
        rnd.shuffle(left)
        later = []
        for k, s in left:
            try:
                u = undo(c, s)
            except psycopg.Error:
                later.append((k, s))
                again += 1
                continue
            pages.remake(c, **pages.touched(c, [u]))
        if len(later) == len(left):
            print("cannot be undone:", later)
            return 1
        left = later
    b = differs(diff(c, "at_start", 3))
    print(f"ALL UNDONE ({again} had to wait for a later one) = AS IT WAS: {'yes' if not b else b}", f"{time.monotonic() - t0:.0f} s")
    return 1 if a or b else 0


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser()
    p.add_argument("--db", required=True)
    p.add_argument("--changes", type=int, default=60)
    p.add_argument("--seed", type=int, default=1)
    p.add_argument("--imports", type=int, default=0)
    p.add_argument("--only", help="these kinds of change, with commas")
    a = p.parse_args()
    with copy_of(a.db) as conn:
        bad = main(conn, a.changes, a.seed, a.imports, a.only.split(",") if a.only else KINDS)
        conn.rollback()
    raise SystemExit(bad)
