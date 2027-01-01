"""The end of a session of corrections (desk.py) or new records (core_import.py): what is worked out from all pages at once.

    python -m boio_catalog session close [--again]     shown titles, categories, search, addresses, poems, trivia: each only when something it reads changed
    python -m boio_catalog session status              what is out of date, and why
    python -m boio_catalog session books               first years from book lists, then our own books (ref.book): before `verify export`, not at every close
    python -m boio_catalog serving rebuild             search made anew, after a change to sql/002_serving.sql

Each step keeps what the tables it reads looked like when it last ended (raw.crawl_state 'session': PostgreSQL's own count of rows written,
and the code). Nobody has to say that search is out of date, and a command that forgets to cannot exist. Stopped halfway: run it again, what
was done stays done. Too careful, never too careless: a dry run counts as a change, and so does a restarted database server.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
import time
from pathlib import Path
from typing import Callable, NamedTuple

from .db import connect, get_state, rebuild_serving, set_state, writing

STATE = "session"
HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
PAGES = ("catalog.work", "catalog.edition", "catalog.contribution", "catalog.person", "catalog.publisher", "catalog.identifier", "catalog.redirect")


class Step(NamedTuple):
    name: str
    run: Callable
    reads: tuple = ()           # tables; a view or a materialized view stands for the tables behind it
    writes: tuple = ()          # of those it reads, the ones it writes itself
    code: tuple = ()            # files whose change means: do it again


def titles(conn):
    from . import titles as t
    t.ensure(conn)
    return t.apply(conn)


def genres(conn):
    from .genres import apply
    apply(conn, "rule:genres-1")


def refresh(conn):
    from .search import refresh_serving
    refresh_serving(conn)


def slugs(conn):
    from .slugs import assign
    return assign(conn, verbose=False)


def pieces(conn):
    from .pieces import apply, plan
    return apply(conn, plan(conn), "wd:pieces-4")


def trivia(conn):
    from .trivia import apply, plan
    return apply(conn, plan(conn), "wd:trivia-3")


def link(conn):
    from .ref import cmd_link
    cmd_link(conn, None)


# Titles and categories go into search; addresses, poems and trivia read it.
STEPS = (
    Step("titles", titles, (*PAGES, "catalog.alias", "catalog.title_shown", "catalog.person_script", "clean.work_title_shown", "raw.record"),
         ("catalog.title_shown", "catalog.person_script"), ("titles.py", "text.py")),
    Step("genres", genres, (*PAGES, "catalog.subject", "catalog.title_shown", "catalog.person_script", "catalog.work_genre", "raw.record"), ("catalog.work_genre",),
         ("genres.py", "../../scripts/catalog/genre-map.mjs", "../../src/lib/genres.ts")),
    Step("refresh", refresh, ("serving.book_search",), (), ("../sql/002_serving.sql",)),
    Step("slugs", slugs, (*PAGES, "catalog.series", "catalog.slug"), ("catalog.slug",), ("slugs.py",)),
    Step("pieces", pieces, ("serving.book_search", "catalog.work_content", "catalog.piece", "catalog.piece_in", "raw.record"), ("catalog.piece", "catalog.piece_in"), ("pieces.py",)),
    Step("trivia", trivia, ("serving.book_search", "catalog.trivia", "raw.record"), ("catalog.trivia",), ("trivia.py",)),
    Step("link", link, ("catalog.person", "catalog.identifier", "ref.entity", "ref.external"), ("ref.external",), ("ref.py",)),
)


def behind(conn, names) -> set[str]:
    """The tables these names stand for: a view or a materialized view leads to what it reads."""
    return {t for (t,) in conn.execute("""WITH RECURSIVE r(oid) AS (
          SELECT to_regclass(n)::oid FROM unnest(%s::text[]) n WHERE to_regclass(n) IS NOT NULL
          UNION SELECT d.refobjid FROM r JOIN pg_rewrite w ON w.ev_class = r.oid JOIN pg_depend d ON d.objid = w.oid AND d.classid = 'pg_rewrite'::regclass
            AND d.refclassid = 'pg_class'::regclass AND d.refobjid <> r.oid)
        SELECT n.nspname || '.' || c.relname FROM r JOIN pg_class c ON c.oid = r.oid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE c.relkind IN ('r', 'p')""", (list(names),))}


def counts(conn, tables) -> dict[str, str]:
    """How many rows were ever written to each, and which file holds it (a TRUNCATE or a table made anew changes that)."""
    conn.commit()
    conn.execute("SELECT pg_stat_force_next_flush()")       # what this connection wrote counts too
    conn.commit()
    out = {t: f"{n}/{f}" for t, n, f in conn.execute("""SELECT s.schemaname || '.' || s.relname, n_tup_ins + n_tup_upd + n_tup_del, c.relfilenode
        FROM pg_stat_user_tables s JOIN pg_class c ON c.oid = s.relid WHERE s.schemaname || '.' || s.relname = ANY(%s)""", (sorted(tables),))}
    conn.commit()
    return out


def code(step: Step) -> str:
    h = hashlib.md5()
    for f in step.code:
        p = (HERE / f).resolve()
        h.update(p.read_bytes().replace(b"\r\n", b"\n") if p.exists() else b"-")
    return h.hexdigest()[:12]


def why(conn, step: Step, done: dict) -> list[str]:
    """What changed since it last ended; nothing: it need not run."""
    was = done.get(step.name)
    if not was:
        return ["never done"]
    now = counts(conn, behind(conn, step.reads)) | {"code": code(step)}
    return sorted(k for k in now.keys() | was.keys() if now.get(k) != was.get(k))


def close(conn, again: bool = False, steps=STEPS, say=print) -> bool:
    """→ all done. Every step that ended is kept, so the next run goes on from there."""
    conn.execute("SET max_parallel_workers_per_gather = 0")     # the container's small /dev/shm
    conn.commit()
    t0, ran = time.monotonic(), 0
    for s in steps:
        done = get_state(conn, STATE)
        changed = ["asked for"] if again else why(conn, s, done)
        if not changed:
            continue
        reads, t = behind(conn, s.reads), time.monotonic()
        before = counts(conn, reads)
        try:
            out = s.run(conn)
            conn.commit()
        except Exception as e:
            conn.rollback()
            say(f"{s.name} failed after {time.monotonic() - t:.0f} s: {type(e).__name__}: {str(e).splitlines()[0] if str(e) else ''}")
            return False
        after = counts(conn, reads)
        set_state(conn, STATE, get_state(conn, STATE) | {s.name: before | {k: after[k] for k in s.writes if k in after} | {"code": code(s)}})
        ran += 1
        say(f"{s.name} {time.monotonic() - t:.0f} s{' | ' + str(out)[:200] if out else ''} | because: {', '.join(changed)[:160]}")
    say(f"closed: {ran} of {len(steps)} steps in {time.monotonic() - t0:.0f} s" if ran else "nothing changed since the last close")
    return True


def books(conn) -> None:
    from . import ref
    ref.main(["booklists", "--apply"], conn)
    ref.main(["books", "--apply"], conn)


def main(argv=None) -> None:
    p = argparse.ArgumentParser(prog="boio_catalog session", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("step", choices=("close", "status", "books"))
    p.add_argument("--again", action="store_true", help="close: every step, changed or not")
    a = p.parse_args(argv)
    with connect() as conn:
        if a.step == "status":
            done = get_state(conn, STATE)
            for s in STEPS:
                print(f"{s.name:8} {', '.join(why(conn, s, done)) or 'up to date'}")
            from .ref_books import age
            print(f"{'ref.book':8} {age(conn)}")
            return
        writing(conn, f"session {a.step}")
        if a.step == "books":
            return books(conn)
        if not close(conn, a.again):
            sys.exit(1)


def serving_main(argv=None) -> None:
    p = argparse.ArgumentParser(prog="boio_catalog serving")
    p.add_argument("step", choices=("rebuild",))
    p.parse_args(argv)
    with connect() as conn:
        writing(conn, "serving rebuild")
        rebuild_serving(conn)
    print("search made anew; `session close` brings the steps that read it up to date")
