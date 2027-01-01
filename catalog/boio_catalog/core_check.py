"""Is the catalog the core makes today's catalog? Row by row, every table the pages come from.

    python -m boio_catalog.core_check --db boio_core_trial save        # today's rows → schema before.*
    python -m boio_catalog.core_check --db boio_core_trial first       # facts, ties, then every page from the core (kept)
    python -m boio_catalog.core_check --db boio_core_trial back        # the saved rows into catalog.* again
    python -m boio_catalog.core_check --db boio_core_trial diff        # before.* against catalog.*
"""
from __future__ import annotations

import argparse
import sys
import time

from . import pages
from .core_fill import corrected
from .db import copy_of

KEY = {"work": ("id",), "edition": ("id",), "person": ("id",), "publisher": ("id",), "series": ("id",), "series_entry": ("series_id", "work_id"),
       "contribution": ("edition_id", "person_id", "role"), "identifier": ("entity_type", "entity_id", "scheme", "value"), "alias": ("entity_type", "entity_id", "norm"),
       "subject": ("work_id", "subject", "source"), "description": ("work_id", "source"), "cover": ("edition_id", "source"), "offer": ("edition_id", "seller"),
       "work_content": ("work_id", "position"), "work_relation": ("work_id", "related_work_id", "kind"),
       "credit_source": ("edition_id", "person_id", "role", "source", "source_id", "name"), "redirect": ("old_id",)}


def save(conn, schema: str = "before") -> None:
    conn.execute(f"DROP SCHEMA IF EXISTS {schema} CASCADE")
    conn.execute(f"CREATE SCHEMA {schema}")
    for t in KEY:
        conn.execute(f"CREATE UNLOGGED TABLE {schema}.{t} AS SELECT * FROM catalog.{t}")
        conn.execute(f"CREATE INDEX ON {schema}.{t} ({', '.join(KEY[t])})")
        conn.execute(f"ANALYZE {schema}.{t}")


def back(conn, schema: str = "before") -> None:
    """The saved rows into catalog.* again: the old build's catalog, to fill the core anew."""
    corrected(conn)
    conn.execute("SET LOCAL session_replication_role = replica")
    for t, key in KEY.items():
        on = " AND ".join(f"a.{k} = b.{k}" for k in key)
        conn.execute(f"DELETE FROM catalog.{t} a WHERE NOT EXISTS (SELECT 1 FROM {schema}.{t} b WHERE {on} AND to_jsonb(a) = to_jsonb(b))")
        cols = ", ".join(f'"{c}"' for (c,) in conn.execute("""SELECT column_name FROM information_schema.columns WHERE table_schema = 'catalog' AND table_name = %s
                                                            AND is_generated = 'NEVER' ORDER BY ordinal_position""", (t,)))
        conn.execute(f"INSERT INTO catalog.{t} ({cols}) SELECT {cols} FROM {schema}.{t} a WHERE NOT EXISTS (SELECT 1 FROM catalog.{t} b WHERE {on})")


def diff(conn, schema: str = "before", show: int = 4) -> dict:
    """table → {what: rows}; prints examples."""
    out = {}
    for t, key in KEY.items():
        on = " AND ".join(f"a.{k} = b.{k}" for k in key)
        cols = [c for (c,) in conn.execute("SELECT column_name FROM information_schema.columns WHERE table_schema = %s AND table_name = %s", (schema, t)) if c not in key and c != "created_at"]
        n = {"rows": conn.execute(f"SELECT count(*) FROM {schema}.{t}").fetchone()[0]}
        for what, x, y in (("gone", schema, "catalog"), ("new", "catalog", schema)):
            sql = f"FROM {x}.{t} a WHERE NOT EXISTS (SELECT 1 FROM {y}.{t} b WHERE {on})"
            if k := conn.execute(f"SELECT count(*) {sql}").fetchone()[0]:
                n[what] = k
                for (r,) in conn.execute(f"SELECT to_jsonb(a)::text {sql} ORDER BY md5(a::text) LIMIT %s", (show,)):
                    n.setdefault("ex", []).append(f"{what}: {r[:230]}")
        if cols:
            parts = ", ".join(f"count(*) FILTER (WHERE a.{c} IS DISTINCT FROM b.{c})" for c in cols)
            for c, k in zip(cols, conn.execute(f"SELECT {parts} FROM {schema}.{t} a JOIN catalog.{t} b ON {on}").fetchone()):
                if k:
                    n[c] = k
                    for r in conn.execute(f"SELECT a.{key[0]}::text, a.{c}::text, b.{c}::text FROM {schema}.{t} a JOIN catalog.{t} b ON {on} WHERE a.{c} IS DISTINCT FROM b.{c} "
                                          f"ORDER BY md5(a.{key[0]}::text) LIMIT %s", (show,)):
                        n.setdefault("ex", []).append(f"{c}: {r[0]} {str(r[1])[:90]!r} → {str(r[2])[:90]!r}")
        ex = n.pop("ex", [])
        out[t] = n
        print(f"{t:14}", n)
        for x in ex:
            print("      ", x)
    return out


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser()
    p.add_argument("--db", required=True)
    p.add_argument("step", choices=("save", "back", "first", "diff"))
    a = p.parse_args()
    with copy_of(a.db) as c:
        t0 = time.monotonic()
        if a.step == "save":
            save(c)
        elif a.step == "back":
            back(c)
        elif a.step == "diff":
            c.execute("SET max_parallel_workers_per_gather = 0")
            diff(c)
        else:
            print("facts:", pages.refresh_facts(c), f"{time.monotonic() - t0:.0f} s", flush=True)
            print("ties written down:", pages.keep_ties(c), f"{time.monotonic() - t0:.0f} s", flush=True)
            c.commit()
            print("rows changed:", dict(pages.remake(c)), f"{time.monotonic() - t0:.0f} s", flush=True)
            print("names kept:", pages.keep_names(c, "before"))
        c.commit()
        print(f"{a.step}: {time.monotonic() - t0:.0f} s")
