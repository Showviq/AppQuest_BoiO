"""Database connection, migrations and bulk raw-record upserts."""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
from typing import Iterable

import psycopg

DEFAULT_URL = "postgresql://boio:boio_local_only@127.0.0.1:5433/boio_catalog"
SQL_DIR = Path(__file__).resolve().parent.parent / "sql"
DATA_DIR = Path(__file__).resolve().parents[2] / ".data" / "catalog"


def connect() -> psycopg.Connection:
    return psycopg.connect(os.environ.get("CATALOG_DATABASE_URL", DEFAULT_URL))


def opened(conn: psycopg.Connection) -> None:
    """Opens the caller's transaction. Without one, `with conn.transaction()` is itself the outermost and commits when it ends:
    a dry run of the desk was kept that way (2026-12-29)."""
    conn.execute("SELECT 1")


WRITE_LOCK = 4_620_232      # one session at a time writes the catalog (snapshot.py has its own, for a load)


def writing(conn: psycopg.Connection, what: str) -> None:
    """Taken by every command that writes the core, the pages or search, and kept until the connection closes. Two at once would each
    write whole tables (series, redirects) from what they read before the other's change."""
    conn.execute("SELECT set_config('application_name', %s, false)", (f"boio {what}"[:60],))
    if conn.execute("SELECT pg_try_advisory_lock(%s)", (WRITE_LOCK,)).fetchone()[0]:
        return
    who = conn.execute("""SELECT a.application_name, a.pid, a.backend_start::timestamp(0) FROM pg_locks l JOIN pg_stat_activity a USING (pid)
        WHERE l.locktype = 'advisory' AND l.granted AND l.classid = 0 AND l.objid = %s AND l.database = (SELECT oid FROM pg_database WHERE datname = current_database())""",
                       (WRITE_LOCK,)).fetchone()
    raise SystemExit(f"another session is writing the catalog: {who[0]} (process {who[1]}, since {who[2]}). Try again when it is done." if who
                     else "another session was writing the catalog: try again")


def copy_of(name: str) -> psycopg.Connection:
    """A connection to a copy of the catalog on the same server; never to the catalog itself."""
    with connect() as c:
        i = c.info
        if name in (i.dbname, "boio_catalog"):
            raise SystemExit("name a copy of the catalog, not the catalog itself")
        return psycopg.connect(host=i.host, port=i.port, user=i.user, password=i.password, dbname=name)


def _small_shm(conn: psycopg.Connection) -> None:
    conn.execute("SET max_parallel_workers_per_gather = 0")   # the search view's parallel hashes outgrow a container's 64 MB of shared memory


def migrate(conn: psycopg.Connection) -> None:
    """The schema files. 002_serving.sql drops search and makes it anew, so it runs here only where there is no search yet;
    after a change to it: `serving rebuild`."""
    _small_shm(conn)
    have = conn.execute("SELECT to_regclass('serving.book_search')").fetchone()[0]
    for f in sorted(SQL_DIR.glob("*.sql"), key=lambda f: ("serving" in f.name, f.name)):      # search reads columns that later files add
        if not (have and "serving" in f.name):
            conn.execute(f.read_text(encoding="utf-8"))
    conn.commit()


def rebuild_serving(conn: psycopg.Connection) -> None:
    """002_serving.sql again, after a change to it. Until it commits, readers of search wait."""
    from .search import refresh_phon
    _small_shm(conn)
    conn.execute((SQL_DIR / "002_serving.sql").read_text(encoding="utf-8"))
    refresh_phon(conn)      # commits: the new search and the sounds of its words together


def core_files() -> list[Path]:
    """Changes to the core after core.sql, in order; each is safe to run again."""
    return sorted((SQL_DIR / "core").glob("[0-9]*.sql"))


def migrate_core(conn: psycopg.Connection) -> list[str]:
    for f in core_files():
        conn.execute(f.read_text(encoding="utf-8"))
    return [f.name for f in core_files()]


def init_core(conn: psycopg.Connection) -> None:
    """A core with nothing in it, in a database that has the schema and no books. Where books stand, a remake from an empty core would
    take every page away."""
    if has_core(conn):
        raise SystemExit("this database has a core already: nothing was touched")
    if not conn.execute("SELECT to_regclass('catalog.work')").fetchone()[0]:
        raise SystemExit("no catalog schema yet: run `migrate` first")
    if conn.execute("SELECT EXISTS (SELECT FROM catalog.work) OR EXISTS (SELECT FROM catalog.edition)").fetchone()[0]:
        raise SystemExit("this database holds books but no core: load a dump that has one (docs/catalog/overview.md)")
    conn.execute((SQL_DIR / "core" / "core.sql").read_text(encoding="utf-8"))
    migrate_core(conn)
    conn.execute((SQL_DIR / "core" / "shown.sql").read_text(encoding="utf-8"))


def _hash(data: dict) -> str:
    return hashlib.sha1(json.dumps(data, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def upsert_raw(conn: psycopg.Connection, source: str, rows: Iterable[tuple[str, dict]]) -> tuple[int, int]:
    """Bulk upsert (source_id, data). Unchanged records (same hash) are left alone.

    Returns (rows_seen, rows_inserted_or_changed).
    """
    seen = 0
    with conn.cursor() as cur:
        cur.execute(
            "CREATE TEMP TABLE IF NOT EXISTS _raw_in (source_id text, data jsonb, content_hash text) ON COMMIT DROP"
        )
        with cur.copy("COPY _raw_in (source_id, data, content_hash) FROM STDIN") as cp:
            for sid, data in rows:
                seen += 1
                cp.write_row((sid, json.dumps(data, ensure_ascii=False), _hash(data)))
        cur.execute(
            """
            INSERT INTO raw.record (source, source_id, data, content_hash)
            SELECT DISTINCT ON (source_id) %s, source_id, data, content_hash FROM _raw_in
            ON CONFLICT (source, source_id) DO UPDATE
              SET data = EXCLUDED.data, content_hash = EXCLUDED.content_hash, fetched_at = now()
              WHERE raw.record.content_hash <> EXCLUDED.content_hash
            """,
            (source,),
        )
        changed = cur.rowcount
    conn.commit()
    return seen, changed


def get_state(conn: psycopg.Connection, source: str) -> dict:
    row = conn.execute("SELECT state FROM raw.crawl_state WHERE source = %s", (source,)).fetchone()
    return row[0] if row else {}


def set_state(conn: psycopg.Connection, source: str, state: dict) -> None:
    conn.execute(
        """INSERT INTO raw.crawl_state (source, state) VALUES (%s, %s)
           ON CONFLICT (source) DO UPDATE SET state = EXCLUDED.state, updated_at = now()""",
        (source, json.dumps(state)),
    )
    conn.commit()


def has_core(conn) -> bool:
    """Does the core (D-120) hold the truth here? Then catalog.* is made from it (pages.py) and corrections go through desk.py."""
    return conn.execute("SELECT to_regclass('core.thing')").fetchone()[0] is not None
