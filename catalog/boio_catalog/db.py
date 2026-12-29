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


def migrate(conn: psycopg.Connection, serving: bool = True) -> None:
    conn.execute("SET max_parallel_workers_per_gather = 0")   # the search view's parallel hashes outgrow a container's 64 MB of shared memory
    for f in sorted(SQL_DIR.glob("*.sql")):
        if not serving and "serving" in f.name:
            continue
        conn.execute(f.read_text(encoding="utf-8"))
    conn.commit()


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


def no_core(conn, instead: str) -> None:
    """The old build's ways of writing the catalog stop where the core is: they would undo what was corrected there."""
    if has_core(conn):
        raise SystemExit(f"this catalog has a core (docs/16-catalog-core.md): {instead}")
