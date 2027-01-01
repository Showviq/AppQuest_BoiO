"""Production snapshots of the catalog (docs/operations/release-catalog.md).

    python -m boio_catalog snapshot export --out FILE        local DB → one .tar file
    python -m boio_catalog snapshot load FILE --db URL       .tar → prod: new schema, indexes, sync, swap
    python -m boio_catalog snapshot activate NAME --db URL   point the app at a loaded snapshot
    python -m boio_catalog snapshot rollback --db URL        back to the previous snapshot
    python -m boio_catalog snapshot status --db URL          which snapshots exist
    python -m boio_catalog snapshot pull --db URL            prod user tables → local (3-way merge)
    python -m boio_catalog snapshot pull-suggestions         only "Suggest an edit" rows → local, over SSH

Prod layout. The app's SQL is unchanged: it reads catalog.* and serving.*, real tables with their keys
(views would not do: the app groups by person.id and relies on the primary key).

    catalog, serving                 the live snapshot: read tables, indexes, views, functions,
                                     plus the user tables (below)
    catalog__<name>, serving__<name> a snapshot that is not live: being loaded, or the previous one
                                     kept for rollback
    catalog.<user table>             written by people (suggestion, claim, owner, override, decision,
                                     edit_log, curation_*, review_queue): never replaced, synced row by
                                     row; the swap moves them into the new catalog (no copy)
    snap_meta.version                which snapshots exist, which one is live and which one is previous

The swap is one short transaction of schema renames (activate()). Nothing is copied.

User tables are written on both sides (the AI curator and the pipeline locally, staff, readers and
owners in prod). Rows created in prod get ids from PROD_ID_BASE up, so ids never collide. Both
directions are a 3-way merge against the rows as they were at the last pull (snapshot_sync.base, local):
  pull   prod changed, local not → take prod; local changed, prod not → keep (pushed by the next
         load); both changed differently → prod wins (counted, listed).
  load   each row changed locally since the pull is applied only if prod still holds the pulled
         version; otherwise prod keeps its row (counted, listed).
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile
import time
from datetime import datetime, timezone
from pathlib import Path

import psycopg
from psycopg.types.json import Jsonb

from .db import DATA_DIR, connect

FORMAT = 1
PROD_ID_BASE = 1_000_000_000_000      # ids of rows created in prod start here (local ids stay below)
META = "snap_meta"                    # prod: snapshot bookkeeping
SYNC = "snapshot_sync"                # local: rows as last pulled (merge base)
CHUNK = 1 << 20
LOCK_KEY = 4_620_231                  # pg_advisory_lock key: one load / activate at a time

# ───────────────────────── what goes into a snapshot ─────────────────────────
# The app's reads (src/server/catalog/db.ts, review.ts, curation.ts, middleware.ts), table by table.
# (schema, table, row filter on alias t, column expressions replacing the stored value)
# Temp sets built at export: _w included works (hidden ones out unless --include-hidden),
# _nc cover copies the live store lacks, _e their editions, _wk _w + ids merged into them, _qk natural keys named by review_queue items.
_PD_PIECE = "t.piece_id IN (SELECT id FROM catalog.piece WHERE public_domain AND revoked_at IS NULL)"
# Of `extra` only what the app reads goes along (tests/test_snapshot.py looks for these in the app's SQL). The rest, such as
# isbn_registered, is only used to build book_search, which ships ready-made.
EXTRA = {"work": ("contents", "one_book"), "edition": ("volume", "publisher_status")}


def kept_extra(table: str) -> str:
    pairs = ", ".join(f"'{k}', t.extra->'{k}'" for k in EXTRA[table])
    return f"CASE WHEN t.extra ?| ARRAY{list(EXTRA[table])} THEN jsonb_strip_nulls(jsonb_build_object({pairs})) ELSE '{{}}'::jsonb END"


READ = [
    ("catalog", "work", "t.id IN (SELECT id FROM _w)", {"extra": kept_extra("work")}),
    ("catalog", "edition", "t.id IN (SELECT id FROM _e)", {"extra": kept_extra("edition")}),
    ("catalog", "contribution", "t.edition_id IN (SELECT id FROM _e)", {}),
    # titles and names as shown (025_shown_titles.sql, D-118); without them the app shows the catalog's own
    ("catalog", "title_shown", "t.work_id IN (SELECT id FROM _w)", {}),
    ("catalog", "person_script", None, {}),
    ("catalog", "person", None, {}),
    ("catalog", "publisher", None, {}),
    # person / publisher typeahead (review.ts pickEntities); work aliases are inside book_search
    ("catalog", "alias", "t.entity_type IN ('person', 'publisher')", {}),
    # the app reads isbn_claimed (book page, review); isbn13_alt / wikidata are small and kept
    ("catalog", "identifier",
     "(t.entity_type = 'edition' AND t.scheme IN ('isbn_claimed', 'isbn13_alt') AND t.entity_id IN (SELECT id FROM _e))"
     " OR (t.scheme = 'wikidata' AND (t.entity_type <> 'work' OR t.entity_id IN (SELECT id FROM _w)))", {}),
    ("catalog", "subject", "t.work_id IN (SELECT id FROM _w)", {}),
    ("catalog", "cover", "t.edition_id IN (SELECT id FROM _e)", {"file": "CASE WHEN t.file IN (SELECT file FROM _nc) THEN NULL ELSE t.file END"}),
    ("catalog", "offer", "t.edition_id IN (SELECT id FROM _e)", {}),
    ("catalog", "work_relation", "t.work_id IN (SELECT id FROM _w) AND t.related_work_id IN (SELECT id FROM _w)", {}),
    ("catalog", "series", None, {}),
    ("catalog", "series_entry", "t.work_id IN (SELECT id FROM _w)", {}),
    ("catalog", "work_content", "t.work_id IN (SELECT id FROM _w)", {}),
    ("catalog", "slug", "t.entity_type <> 'work' OR t.entity_id IN (SELECT id FROM _wk)", {}),
    ("catalog", "redirect",
     "CASE t.entity_type WHEN 'work' THEN t.new_id IN (SELECT id FROM _w)"
     " WHEN 'edition' THEN t.new_id IN (SELECT id FROM _e) ELSE true END", {}),
    # review.ts keyIds(): natural keys of person_link / publisher_link … items → ids
    ("catalog", "key_map", "t.entity_type = 'series' OR (t.entity_type IN ('person', 'publisher') AND t.natural_key IN (SELECT k FROM _qk))", {}),
    ("catalog", "bundle", None, {}),                                   # optional (007_bundle.sql)
    ("catalog", "set_bundle", None, {}),                               # optional (004_series.sql)
    # poem / story pages and "Did you know?" (010_pieces.sql, 011_trivia.sql): live rows only, and a text or
    # recording only while its piece is public domain; read through the views *_live, which follow merges
    ("catalog", "piece", "t.revoked_at IS NULL", {}),
    ("catalog", "piece_in", "t.revoked_at IS NULL", {}),
    ("catalog", "piece_text", f"t.revoked_at IS NULL AND {_PD_PIECE}", {}),
    ("catalog", "piece_audio", f"t.revoked_at IS NULL AND {_PD_PIECE}", {}),
    ("catalog", "trivia", "t.revoked_at IS NULL", {}),
    ("serving", "book_search", "{book_search_filter}",
     {"cover_url": "CASE WHEN t.cover_url IN (SELECT file FROM _nc) THEN (SELECT url FROM _nc WHERE file = t.cover_url) ELSE t.cover_url END"}),
    # search's typo dictionary (db.ts listWorks); the app falls back to a trigram scan without it
    ("serving", "search_word", None, {}),
    ("serving", "search_phon", None, {}),    # its words' phonetic keys (Latin queries by sound)
]
OPTIONAL = {"title_shown", "person_script", "bundle", "set_bundle", "key_map", "search_word", "search_phon",
            "piece", "piece_in", "piece_text", "piece_audio", "trivia"}
# Never shipped: raw.*, build_stage.*, catalog.field_source, catalog.description (not read; Rokomari
# text is not cleared for publication), key_map beyond the review and series keys.

# User-written tables: (table, primary key, extra unique column). Order = foreign-key order
# (curation_action.run_id → curation_run).
USER = [
    ("suggestion", ["id"], None),
    ("claim", ["id"], None),
    ("owner", ["entity_type", "entity_id", "user_id"], None),
    ("override", ["id"], None),
    ("decision", ["id"], None),
    ("edit_log", ["id"], None),
    ("curation_run", ["id"], None),
    ("curation_action", ["id"], None),
    ("curation_audit", ["entity_type", "entity_id"], None),
    # rows come from the local build, status/decided_*/note from people on either side
    ("review_queue", ["id"], "dedupe_key"),
]
OVERRIDE_TABLES = {"work", "person", "publisher"}


def test_users(conn) -> set[str]:
    """Local test accounts (scripts/db/test-accounts.mjs) and the smoke tests' readers, whose accounts are gone again:
    their pages, claims and reports stay here."""
    if not _exists(conn, "identity.app_user"):
        return set()
    return {i for (i,) in conn.execute("""SELECT id::text FROM identity.app_user WHERE handle LIKE 'test\\_%'
        UNION SELECT x.id FROM (SELECT reporter_id AS id FROM catalog.suggestion UNION SELECT user_id FROM catalog.claim) x
              WHERE x.id ~ '^[0-9a-f]{8}-' AND NOT EXISTS (SELECT 1 FROM identity.app_user u WHERE u.id::text = x.id)""")}


def by_test_user(row: dict, tests: set[str]) -> bool:
    return row.get("user_id") in tests or row.get("reporter_id") in tests


def qi(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'


def log(msg: str) -> None:
    print(msg, flush=True)


# ───────────────────────── 3-way merge (pure; tests/test_snapshot.py) ─────────────────────────

def row_hash(row: dict | None, cols: list[str]) -> str | None:
    """A row's content over `cols` (None = no row). Rows come from to_jsonb() with TimeZone UTC."""
    if row is None:
        return None
    s = json.dumps([row.get(c) for c in cols], sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha1(s.encode()).hexdigest()


def pk_of(row: dict, pk: list[str]) -> str:
    return json.dumps([row[c] for c in pk], ensure_ascii=False)


def pull_action(hp, hl, hb) -> str:
    """Prod, local and base hashes of one row → same | take_prod | keep_local | conflict (prod wins)."""
    if hp == hl:
        return "same"
    if hl == hb:
        return "take_prod"
    if hp == hb:
        return "keep_local"
    return "conflict"


STAMPS = ("decided_at", "revoked_at", "finished_at", "audited_at")


def out_of_date(p: dict | None, l: dict | None, b: dict | None) -> bool:
    """Prod's row is only an older state of ours: a question still open there and answered here, or one made here (its id is below prod's
    range) and since gone from here. A release never carries such rows back, so the base does not know them, and they look like changes."""
    if p is None or b is not None and l is None:
        return False
    if l is None:
        return isinstance(p.get("id"), int) and p["id"] < PROD_ID_BASE
    last = lambda row: max((str(row[s]) for s in STAMPS if row.get(s)), default="")
    return last(l) > last(p)


def push_action(hp, hl, hb) -> str:
    """Prod (now), local (to push) and base hashes → same | apply | conflict (prod keeps its row)."""
    if hp == hl:
        return "same"
    if hp == hb:
        return "apply"
    return "conflict"


# ───────────────────────── DDL from the local catalog ─────────────────────────

def _columns(conn, rel: str) -> list[dict]:
    return [
        {"name": n, "type": t, "notnull": nn, "default": d}
        for n, t, nn, d in conn.execute(
            """SELECT a.attname, format_type(a.atttypid, a.atttypmod), a.attnotnull, pg_get_expr(d.adbin, d.adrelid)
               FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
               WHERE a.attrelid = %s::regclass AND a.attnum > 0 AND NOT a.attisdropped ORDER BY a.attnum""",
            (rel,),
        )
    ]


def _constraints(conn, rel: str, kinds: str) -> list[dict]:
    return [
        {"name": n, "type": t, "def": d}
        for n, t, d in conn.execute(
            """SELECT conname, contype::text, pg_get_constraintdef(oid) FROM pg_constraint
               WHERE conrelid = %s::regclass AND position(contype::text in %s) > 0 ORDER BY contype = 'f', conname""",
            (rel, kinds),
        )
    ]


# 99 MB that no query of the app uses: for looking things up in the local database.
AT_HOME = ["book_search_title_eq", "book_search_rom_eq", "book_search_compact_trgm"]


def _indexes(conn, rel: str) -> list[str]:
    """Index definitions not backing a constraint (those come with the constraint), without those that stay at home."""
    return [
        r[0]
        for r in conn.execute(
            """SELECT pg_get_indexdef(i.indexrelid) FROM pg_index i
               WHERE i.indrelid = %s::regclass
                 AND NOT EXISTS (SELECT 1 FROM pg_constraint c WHERE c.conindid = i.indexrelid
                                 AND c.conrelid = i.indrelid AND c.contype IN ('p', 'u', 'x'))
                 AND (SELECT relname FROM pg_class WHERE oid = i.indexrelid) <> ALL(%s)
               ORDER BY i.indexrelid""",
            (rel, AT_HOME),
        )
    ]


def retarget_index(defn: str, target: dict[str, str]) -> str:
    """'CREATE INDEX x ON catalog.t USING …' → '… ON <target[catalog]>.t …' (functions resolve by search_path)."""
    return re.sub(r" ON (ONLY )?(catalog|serving)\.", lambda m: f" ON {m.group(1) or ''}{target[m.group(2)]}.", defn, count=1)


def retarget_function(defn: str, schema: str, serving: str | None = None) -> str:
    """pg_get_functiondef text with every catalog.<name> (and serving.<name>, when given) pointed at
    the snapshot's schemas."""
    defn = re.sub(r"\bcatalog\.", f"{schema}.", defn)
    return re.sub(r"\bserving\.", f"{serving}.", defn) if serving else defn


def column_sql(c: dict, with_default: bool = True) -> str:
    s = f"{qi(c['name'])} {c['type']}"
    if with_default and c["default"] is not None and "nextval(" not in c["default"]:
        s += f" DEFAULT {c['default']}"
    if c["notnull"]:
        s += " NOT NULL"
    return s


# ───────────────────────── export ─────────────────────────

class _HashWriter:
    """File wrapper counting and hashing the (compressed) bytes written."""

    def __init__(self, f):
        self.f, self.sha, self.n = f, hashlib.sha256(), 0

    def write(self, b):
        self.sha.update(b)
        self.n += len(b)
        return self.f.write(b)

    def flush(self):
        self.f.flush()


class _HashReader:
    def __init__(self, f):
        self.f, self.sha = f, hashlib.sha256()

    def read(self, n=-1):
        b = self.f.read(n)
        self.sha.update(b)
        return b


def _exists(conn, rel: str) -> bool:
    return conn.execute("SELECT to_regclass(%s) IS NOT NULL", (rel,)).fetchone()[0]


def _local_sync_state(conn) -> tuple[dict, dict]:
    """(base rows per table {tbl: {pk: row}}, state) from the last pull; empty before the first."""
    if not _exists(conn, f"{SYNC}.base"):
        return {}, {}
    base: dict[str, dict] = {}
    for tbl, pk, row in conn.execute(f"SELECT tbl, pk, row FROM {SYNC}.base"):
        base.setdefault(tbl, {})[pk] = row
    state = {k: v for k, v in conn.execute(f"SELECT key, value FROM {SYNC}.state")}
    return base, state


def _user_ddl(conn, t: str) -> dict:
    rel = f"catalog.{t}"
    cols = _columns(conn, rel)
    seqs = []
    for c in cols:
        if c["default"] and "nextval(" in c["default"]:
            s = conn.execute("SELECT pg_get_serial_sequence(%s, %s)", (rel, c["name"])).fetchone()[0]
            if s:
                seqs.append({"column": c["name"], "sequence": s.split(".", 1)[1].strip('"')})
    return {"columns": cols, "constraints": _constraints(conn, rel, "pufc"), "indexes": _indexes(conn, rel), "sequences": seqs}


def export(out: Path, include_hidden: bool = False, level: int = 6, covers_until: str | None = None) -> dict:
    t_start = time.perf_counter()
    out = out.resolve()
    out.parent.mkdir(parents=True, exist_ok=True)
    parts = out.parent / (out.name + ".parts")
    shutil.rmtree(parts, ignore_errors=True)
    (parts / "data").mkdir(parents=True)
    (parts / "user").mkdir()
    now = datetime.now(timezone.utc)
    name = "snap_" + now.strftime("%Y%m%d_%H%M%S")

    conn = connect()
    conn.isolation_level = psycopg.IsolationLevel.REPEATABLE_READ   # one consistent view of every table
    conn.execute("SET TIME ZONE 'UTC'")
    conn.execute("SET search_path = catalog, serving, public")       # DDL text comes out unqualified
    conn.execute("SET statement_timeout = 0")
    has_vis = conn.execute(
        "SELECT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'catalog.work'::regclass AND attname = 'visibility' AND NOT attisdropped)"
    ).fetchone()[0]
    hide = has_vis and not include_hidden
    conn.execute("CREATE TEMP TABLE _w AS SELECT id FROM catalog.work" + (" WHERE visibility <> 'hidden'" if hide else ""))
    conn.execute("ALTER TABLE _w ADD PRIMARY KEY (id)")
    conn.execute("CREATE TEMP TABLE _e AS SELECT id FROM catalog.edition WHERE work_id IN (SELECT id FROM _w)")
    conn.execute("ALTER TABLE _e ADD PRIMARY KEY (id)")
    conn.execute("""CREATE TEMP TABLE _wk AS SELECT id FROM _w
                    UNION SELECT old_id FROM catalog.redirect WHERE entity_type = 'work' AND new_id IN (SELECT id FROM _w)""")
    if _exists(conn, "catalog.set_bundle"):   # a removed set's old page redirects to its series (canonical.ts)
        conn.execute("INSERT INTO _wk SELECT work_id FROM catalog.set_bundle WHERE series_id IS NOT NULL ON CONFLICT DO NOTHING")
    conn.execute("ALTER TABLE _wk ADD PRIMARY KEY (id)")
    # review.ts pairKeys(): "kind:a|b" → a, b (split at the first '|')
    conn.execute("""CREATE TEMP TABLE _qk AS
                    SELECT DISTINCT k FROM (
                      SELECT substr(dedupe_key, strpos(dedupe_key, ':') + 1) AS rest FROM catalog.review_queue) q,
                    LATERAL (SELECT split_part(q.rest, '|', 1) AS k
                             UNION ALL SELECT substr(q.rest, strpos(q.rest, '|') + 1) WHERE strpos(q.rest, '|') > 0) x""")
    # copies made after the last `covers push`: the live store does not have them, so those books keep the source's own picture
    conn.execute("""CREATE TEMP TABLE _nc AS SELECT cv.file, min(cv.url) FILTER (WHERE cv.source = 'openlibrary') AS url
                    FROM catalog.cover cv WHERE cv.file IN (SELECT key FROM clean.cover_file WHERE fetched_at >= %s::timestamptz)
                      AND cv.file NOT IN (SELECT key FROM clean.cover_file WHERE fetched_at < %s::timestamptz AND key IS NOT NULL) GROUP BY 1"""
                 if covers_until else "CREATE TEMP TABLE _nc (file text, url text)", (covers_until, covers_until) if covers_until else None)
    conn.execute("ALTER TABLE _nc ADD PRIMARY KEY (file)")
    if covers_until:
        log(f"  covers copied since {covers_until} and not uploaded yet: {conn.execute('SELECT count(*) FROM _nc').fetchone()[0]:,}, shipped without the copy")
    conn.execute("ANALYZE _w; ANALYZE _e; ANALYZE _wk; ANALYZE _qk; ANALYZE _nc")
    hidden = conn.execute("SELECT count(*) FROM catalog.work").fetchone()[0] - conn.execute("SELECT count(*) FROM _w").fetchone()[0]

    functions = [
        {"name": n, "args": a, "identity": ia, "result": r, "nargs": na, "volatile": v, "strict": s, "parallel": p,
         "def": d}
        for n, a, ia, r, na, v, s, p, d in conn.execute(
            """SELECT p.proname, pg_get_function_arguments(p.oid), pg_get_function_identity_arguments(p.oid),
                      pg_get_function_result(p.oid), p.pronargs, p.provolatile::text, p.proisstrict, p.proparallel::text,
                      pg_get_functiondef(p.oid)
               FROM pg_proc p WHERE p.pronamespace IN ('catalog'::regnamespace, 'serving'::regnamespace) AND p.prokind = 'f'
               ORDER BY p.pronamespace = 'serving'::regnamespace, p.oid"""   # serving.daily_cover: the app's covers
        )
    ]

    tables = []
    for schema, tname, where, exprs in READ:
        rel = f"{schema}.{tname}"
        if not _exists(conn, rel):
            if tname in OPTIONAL:
                log(f"  {rel}: not in this build, skipped")
                continue
            raise SystemExit(f"{rel} is missing: run migrate / build first")
        cols = _columns(conn, rel)
        if where == "{book_search_filter}":
            where = "t.visibility <> 'hidden'" if hide and any(c["name"] == "visibility" for c in cols) else None
        select = ", ".join(f"{exprs[c['name']]} AS {qi(c['name'])}" if c["name"] in exprs else f"t.{qi(c['name'])}" for c in cols)
        q = f"SELECT {select} FROM {rel} t" + (f" WHERE {where}" if where else "")
        file = f"data/{schema}.{tname}.copy.gz"
        t0 = time.perf_counter()
        raw = rows = 0
        with open(parts / file, "wb") as fh:
            hw = _HashWriter(fh)
            with gzip.GzipFile(fileobj=hw, mode="wb", compresslevel=level, mtime=0) as gz:
                with conn.cursor() as cur:
                    with cur.copy(f"COPY ({q}) TO STDOUT") as cp:
                        for block in cp:
                            b = bytes(block)
                            raw += len(b)
                            rows += b.count(b"\n")      # COPY text escapes newlines inside values
                            gz.write(b)
        tables.append({
            "schema": schema, "name": tname, "columns": cols,
            "constraints": _constraints(conn, rel, "pu"),
            "indexes": _indexes(conn, rel),
            "rows": rows, "raw_bytes": raw, "bytes": hw.n, "sha256": hw.sha.hexdigest(), "file": file,
        })
        log(f"  {rel:30} {rows:>9,} rows  {raw / 1e6:8.1f} MB → {hw.n / 1e6:6.1f} MB gz  {time.perf_counter() - t0:5.1f} s")

    shipped = {(t["schema"], t["name"]) for t in tables}
    views = []
    for oid, schema, vname, defn in conn.execute(
        """SELECT c.oid, n.nspname, c.relname, pg_get_viewdef(c.oid) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname IN ('catalog', 'serving') AND c.relkind = 'v' ORDER BY c.oid"""
    ).fetchall():
        deps = conn.execute(
            """SELECT DISTINCT n.nspname, c.relname FROM pg_rewrite r
               JOIN pg_depend d ON d.objid = r.oid AND d.classid = 'pg_rewrite'::regclass AND d.refclassid = 'pg_class'::regclass
               JOIN pg_class c ON c.oid = d.refobjid JOIN pg_namespace n ON n.oid = c.relnamespace
               WHERE r.ev_class = %s AND d.refobjid <> r.ev_class""",
            (oid,),
        ).fetchall()
        missing = [f"{s}.{n}" for s, n in deps if (s, n) not in shipped]
        if missing:
            log(f"  view {schema}.{vname} skipped: needs {', '.join(missing)}")
            continue
        views.append({"schema": schema, "name": vname, "def": defn})
        shipped.add((schema, vname))

    # user-table rows changed locally since the last pull (all of them before the first pull)
    base, state = _local_sync_state(conn)
    users = []
    tests = test_users(conn)
    for tname, pk, uniq in USER:
        rel = f"catalog.{tname}"
        if not _exists(conn, rel):
            log(f"  {rel}: missing locally, not synced")
            continue
        ddl = _user_ddl(conn, tname)
        cols = [c["name"] for c in ddl["columns"]]
        b = base.get(tname, {})
        # a test account's row that came from production belongs there: leaving it out would read as "deleted here"
        local = {k: r for k, r in ((pk_of(r, pk), r) for (r,) in conn.execute(f"SELECT to_jsonb(t) FROM {rel} t")) if k in b or not by_test_user(r, tests)}
        ups, dels = [], []
        for k in local.keys() | b.keys():
            l, bb = local.get(k), b.get(k)
            if row_hash(l, cols) != row_hash(bb, cols):
                (ups if l is not None else dels).append({"row": l, "base": bb, "pk": json.loads(k)})
        file = f"user/{tname}.jsonl.gz"
        with gzip.open(parts / file, "wt", encoding="utf-8", compresslevel=level) as f:
            for c in dels + ups:
                f.write(json.dumps(c, ensure_ascii=False) + "\n")
        users.append({"name": tname, "pk": pk, "unique": uniq, "columns": cols, "ddl": ddl,
                      "file": file, "upserts": len(ups), "deletes": len(dels), "local_rows": len(local)})
        if ups or dels:
            log(f"  {rel:30} push {len(ups):>6,} upserts {len(dels):>5,} deletes (of {len(local):,} rows)")
    conn.rollback()
    pg = conn.execute("SHOW server_version").fetchone()[0]
    conn.close()

    manifest = {
        "format": FORMAT, "name": name, "created_at": now.isoformat(), "server_version": pg,
        "include_hidden": include_hidden, "hidden_works_excluded": hidden,
        "pulled_at": state.get("pulled_at"), "pulled_from": state.get("prod"),
        "prod_id_base": PROD_ID_BASE,
        "functions": functions, "tables": tables, "views": views, "user_tables": users,
    }
    mpath = parts / "manifest.json"
    mpath.write_text(json.dumps(manifest, ensure_ascii=False, indent=1, default=str), encoding="utf-8")
    tmp_out = out.with_suffix(out.suffix + ".tmp")
    with tarfile.open(tmp_out, "w", format=tarfile.PAX_FORMAT) as tar:   # manifest first: load streams
        tar.add(mpath, arcname="manifest.json")
        for t in tables:
            tar.add(parts / t["file"], arcname=t["file"])
        for u in users:
            tar.add(parts / u["file"], arcname=u["file"])
    os.replace(tmp_out, out)
    shutil.rmtree(parts, ignore_errors=True)
    raw = sum(t["raw_bytes"] for t in tables)
    log(f"snapshot {name}: {out} {out.stat().st_size / 1e6:.1f} MB ({raw / 1e6:.0f} MB uncompressed, "
        f"{len(tables)} tables, {len(views)} views, {hidden} hidden works left out) in {time.perf_counter() - t_start:.0f} s")
    return manifest


# ───────────────────────── prod: shared helpers ─────────────────────────

def _prod(url: str) -> psycopg.Connection:
    conn = psycopg.connect(url, autocommit=True)
    conn.execute("SET TIME ZONE 'UTC'")
    conn.execute("SET statement_timeout = 0")
    conn.execute("SET lock_timeout = 0")
    conn.execute("SET idle_in_transaction_session_timeout = 0")
    return conn


def _lock(conn) -> None:
    if not conn.execute("SELECT pg_try_advisory_lock(%s)", (LOCK_KEY,)).fetchone()[0]:
        raise SystemExit("another snapshot load/activate is running on this database")


def _ensure_meta(conn) -> None:
    conn.execute(f"CREATE SCHEMA IF NOT EXISTS {META}")
    conn.execute(f"""CREATE TABLE IF NOT EXISTS {META}.version (
        name         text PRIMARY KEY,
        created_at   timestamptz,                 -- export time
        loaded_at    timestamptz,
        activated_at timestamptz,
        state        text NOT NULL,              -- loading | ready | live | previous | dropped
        stats        jsonb NOT NULL DEFAULT '{{}}',
        manifest     jsonb NOT NULL)""")


def _guard_target(conn, force: bool) -> None:
    if force:
        return
    if _exists(conn, "raw.record") or _exists(conn, "build_stage.work"):
        raise SystemExit("this looks like the build database (raw.record exists): refusing. --force to override")
    live = _exists(conn, f"{META}.version") and conn.execute(f"SELECT 1 FROM {META}.version WHERE state = 'live'").fetchone()
    if not live and (_exists(conn, "catalog.work") or _exists(conn, "serving.book_search")):
        raise SystemExit("catalog.work exists but no snapshot is live: this database was filled another way. Start "
                         "from an empty database (docs/operations/release-catalog.md); never run `migrate` on prod")


def _user_table_ensure(conn, u: dict) -> None:
    """Create the user table in prod catalog, or add columns it lacks (never drops anything)."""
    d = u["ddl"]
    t = qi(u["name"])
    conn.execute("SET search_path = catalog, public")
    for s in d["sequences"]:
        conn.execute(f"CREATE SEQUENCE IF NOT EXISTS catalog.{qi(s['sequence'])}")
    body = [column_sql(c) if "nextval(" not in (c["default"] or "") else f"{qi(c['name'])} {c['type']} DEFAULT {c['default']} NOT NULL"
            for c in d["columns"]]
    body += [f"CONSTRAINT {qi(c['name'])} {c['def']}" for c in d["constraints"]]
    conn.execute(f"CREATE TABLE IF NOT EXISTS catalog.{t} ({', '.join(body)})")
    for c in d["columns"]:
        has_def = c["default"] is not None
        conn.execute(f"ALTER TABLE catalog.{t} ADD COLUMN IF NOT EXISTS {qi(c['name'])} {c['type']}"
                     + (f" DEFAULT {c['default']}" if has_def else "") + (" NOT NULL" if c["notnull"] and has_def else ""))
    for s in d["sequences"]:
        conn.execute(f"ALTER SEQUENCE catalog.{qi(s['sequence'])} OWNED BY catalog.{t}.{qi(s['column'])}")
    for i in d["indexes"]:
        conn.execute(re.sub(r"^CREATE (UNIQUE )?INDEX ", r"CREATE \1INDEX IF NOT EXISTS ", i))
    conn.execute("RESET search_path")


def _fetch_rows(conn, schema: str, t: str, pk: list[str]) -> dict:
    return {pk_of(r, pk): r for (r,) in conn.execute(f"SELECT to_jsonb(x) FROM {schema}.{qi(t)} x")}


def _apply(conn, schema: str, t: str, cols: list[str], pk: list[str], uniq: str | None,
           upserts: list[dict], deletes: list[dict], on_unique: str) -> int:
    """Upsert / delete rows (dicts) in schema.t. A row whose `uniq` value belongs to another row:
    on_unique 'replace' deletes that other row first, 'skip' leaves the incoming row out.
    Returns the number of upserts skipped."""
    rel = f"{schema}.{qi(t)}"
    if deletes:
        on = " AND ".join(f"x.{qi(c)} = d.{qi(c)}" for c in pk)
        conn.execute(f"DELETE FROM {rel} x USING jsonb_populate_recordset(NULL::{rel}, %s) d WHERE {on}", (Jsonb(deletes),))
    skipped = 0
    if upserts and uniq:
        vals = [r.get(uniq) for r in upserts]
        held = {v: p for v, p in conn.execute(
            f"SELECT {qi(uniq)}, to_jsonb(x) FROM {rel} x WHERE {qi(uniq)} = ANY(%s)", (vals,))}
        keep = []
        for r in upserts:
            other = held.get(r.get(uniq))
            if other is not None and pk_of(other, pk) != pk_of(r, pk):
                if on_unique == "replace":
                    conn.execute(f"DELETE FROM {rel} WHERE {qi(uniq)} = %s", (r.get(uniq),))
                else:
                    skipped += 1
                    continue
            keep.append(r)
        upserts = keep
    if upserts:
        cl = ", ".join(qi(c) for c in cols)
        rest = [c for c in cols if c not in pk]
        conflict = (f"DO UPDATE SET ({', '.join(qi(c) for c in rest)}) = ROW({', '.join('EXCLUDED.' + qi(c) for c in rest)})"
                    if rest else "DO NOTHING")
        for i in range(0, len(upserts), 2000):
            conn.execute(
                f"INSERT INTO {rel} ({cl}) SELECT {cl} FROM jsonb_populate_recordset(NULL::{rel}, %s) "
                f"ON CONFLICT ({', '.join(qi(c) for c in pk)}) {conflict}",
                (Jsonb(upserts[i:i + 2000]),),
            )
    return skipped


def _bump_sequences(conn, users: list[dict]) -> None:
    """Prod-created rows get ids ≥ PROD_ID_BASE (local ones stay below), so both sides can insert."""
    for u in users:
        for s in u["ddl"]["sequences"]:
            seq, col = f"catalog.{qi(s['sequence'])}", qi(s["column"])
            last, called = conn.execute(f"SELECT last_value, is_called FROM {seq}").fetchone()
            mx = conn.execute(f"SELECT max({col}) FROM catalog.{qi(u['name'])} WHERE {col} >= %s", (PROD_ID_BASE,)).fetchone()[0]
            nxt = max(PROD_ID_BASE, (mx or 0) + 1, last + 1 if called else last)
            conn.execute("SELECT setval(%s::regclass, %s, false)", (seq, nxt))


def _push(conn, manifest: dict, changes: dict[str, list[dict]]) -> dict:
    """Apply the local user-table changes in one transaction (3-way, prod keeps rows it changed)."""
    stats = {}
    plan = []
    for u in manifest["user_tables"]:
        cols, pk = u["columns"], u["pk"]
        prod = _fetch_rows(conn, "catalog", u["name"], pk)
        ups, dels, n = [], [], {"same": 0, "apply": 0, "conflict": 0}
        conflicts = []
        for c in changes.get(u["name"], []):
            k = json.dumps(c["pk"], ensure_ascii=False)
            a = push_action(row_hash(prod.get(k), cols), row_hash(c["row"], cols), row_hash(c["base"], cols))
            n[a] += 1
            if a == "apply":
                (ups if c["row"] is not None else dels).append(c["row"] if c["row"] is not None else dict(zip(pk, c["pk"])))
            elif a == "conflict":
                conflicts.append(c["pk"])
        plan.append((u, ups, dels))
        stats[u["name"]] = {**n, "conflicts": conflicts[:20]}
    with conn.transaction():
        for u, _, dels in reversed(plan):                       # deletes child-first
            if dels:
                _apply(conn, "catalog", u["name"], u["columns"], u["pk"], None, [], dels, "skip")
        for u, ups, _ in plan:                                  # upserts parent-first
            if ups:
                skipped = _apply(conn, "catalog", u["name"], u["columns"], u["pk"], u["unique"], ups, [], "skip")
                stats[u["name"]]["apply"] -= skipped
                stats[u["name"]]["conflict"] += skipped
        _bump_sequences(conn, manifest["user_tables"])
    return stats


def _replay_overrides(conn, snap: str, manifest: dict) -> dict:
    """Field edits made in prod after the pull (so missing from this release) → the new snapshot's tables,
    the way the app applies them (review.ts writeValue). book_search follows with the next release."""
    if not _exists(conn, "catalog.override"):
        return {"applied": 0, "skipped": 0}
    since = manifest.get("pulled_at")
    rows = conn.execute(
        """SELECT entity_type, entity_id::text, field, value FROM catalog.override
           WHERE (%s::timestamptz IS NULL AND id >= %s) OR created_at > %s::timestamptz ORDER BY created_at, id""",
        (since, PROD_ID_BASE, since),
    ).fetchall()
    shipped = {t["name"]: {c["name"] for c in t["columns"]} for t in manifest["tables"] if t["schema"] == "catalog"}
    applied = skipped = 0
    with conn.transaction():
        for et, eid, field, value in rows:
            if et not in OVERRIDE_TABLES or et not in shipped:
                skipped += 1
                continue
            rel = f"{snap}.{qi(et)}"
            eid = conn.execute(f"SELECT coalesce((SELECT new_id::text FROM {snap}.redirect WHERE old_id = %s), %s)",
                               (eid, eid)).fetchone()[0]
            if et == "work" and field == "description":
                d = value if isinstance(value, dict) else {}
                text = d.get("text")
                conn.execute(f"UPDATE {rel} SET description = %s, description_source = %s, description_url = %s WHERE id = %s",
                             (text, d.get("source") if text else None, d.get("url"), eid))
            elif et == "work" and field == "contents":
                conn.execute(f"UPDATE {rel} SET extra = jsonb_set(coalesce(extra, '{{}}'), '{{contents}}', coalesce(%s::jsonb, '[]')) WHERE id = %s",
                             (Jsonb(value), eid))
            elif field in shipped[et] and field != "id":
                conn.execute(
                    f"UPDATE {rel} SET {qi(field)} = (jsonb_populate_record(NULL::{rel}, jsonb_build_object(%s::text, %s::jsonb))).{qi(field)} WHERE id = %s",
                    (field, Jsonb(value), eid))
            else:
                skipped += 1
                continue
            applied += 1
    return {"applied": applied, "skipped": skipped}


# ───────────────────────── load ─────────────────────────

def staging(name: str) -> tuple[str, str]:
    """Schemas a snapshot lives in while it is not live."""
    return f"catalog__{name}", f"serving__{name}"


def load(path: Path, url: str, swap: bool = True, keep: int = 1, mwm: str = "64MB", lock_timeout: str = "2s",
         name: str | None = None, force: bool = False, grant: str | None = None) -> None:
    t_start = time.perf_counter()
    conn = _prod(url)
    _guard_target(conn, force)
    _lock(conn)
    _ensure_meta(conn)
    timings: dict[str, float] = {}
    with tarfile.open(path, "r|") as tar:
        first = tar.next()
        if first is None or first.name != "manifest.json":
            raise SystemExit("not a snapshot file (manifest.json must come first)")
        manifest = json.loads(tar.extractfile(first).read().decode("utf-8"))
        if manifest.get("format") != FORMAT:
            raise SystemExit(f"snapshot format {manifest.get('format')} not supported (this code: {FORMAT})")
        snap = name or manifest["name"]
        if not re.fullmatch(r"[a-z_][a-z0-9_]{0,40}", snap):
            raise SystemExit(f"bad snapshot name {snap!r}")
        cs, ss = staging(snap)
        pg_major = conn.execute("SHOW server_version_num").fetchone()[0][:2]
        if pg_major != str(manifest["server_version"]).split(".")[0][:2]:
            log(f"warning: snapshot made on PostgreSQL {manifest['server_version']}, target is {pg_major}")
        st = conn.execute(f"SELECT state FROM {META}.version WHERE name = %s", (snap,)).fetchone()
        if st and st[0] in ("live", "previous", "ready"):
            raise SystemExit(f"{snap} is already loaded ({st[0]}); `activate {snap}` or load with --as <other name>")
        conn.execute(f"DROP SCHEMA IF EXISTS {ss} CASCADE")    # a failed earlier attempt
        conn.execute(f"DROP SCHEMA IF EXISTS {cs} CASCADE")
        conn.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public")
        conn.execute("CREATE EXTENSION IF NOT EXISTS unaccent WITH SCHEMA public")
        conn.execute(f"CREATE SCHEMA {cs}")
        conn.execute(f"CREATE SCHEMA {ss}")
        target = {"catalog": cs, "serving": ss}
        conn.execute(
            f"""INSERT INTO {META}.version (name, created_at, state, manifest) VALUES (%s, %s, 'loading', %s)
                ON CONFLICT (name) DO UPDATE SET state = 'loading', manifest = EXCLUDED.manifest, loaded_at = NULL, activated_at = NULL""",
            (snap, manifest["created_at"], Jsonb(manifest)),
        )
        conn.execute(f"SET search_path = {cs}, {ss}, public")   # view bodies and index expressions are unqualified
        conn.execute("SET check_function_bodies = off")         # functions may reference each other
        for f in manifest["functions"]:
            conn.execute(retarget_function(f["def"], cs, ss))  # activate() points the bodies back at catalog./serving.
        conn.execute("RESET check_function_bodies")

        t0 = time.perf_counter()
        by_file = {t["file"]: t for t in manifest["tables"]}
        user_files = {u["file"]: u for u in manifest["user_tables"]}
        changes: dict[str, list[dict]] = {}
        for m in tar:
            if m.name in by_file:
                t = by_file[m.name]
                rel = f"{target[t['schema']]}.{qi(t['name'])}"
                cols = ", ".join(qi(c["name"]) for c in t["columns"])
                t1 = time.perf_counter()
                hr = _HashReader(tar.extractfile(m))
                with conn.transaction():      # CREATE + COPY in one transaction (no WAL with wal_level=minimal)
                    conn.execute(f"CREATE TABLE {rel} ({', '.join(column_sql(c) for c in t['columns'])})")
                    with conn.cursor() as cur:
                        with cur.copy(f"COPY {rel} ({cols}) FROM STDIN") as cp:
                            with gzip.GzipFile(fileobj=hr, mode="rb") as gz:
                                while b := gz.read(CHUNK):
                                    cp.write(b)
                        n = cur.rowcount
                    while hr.read(CHUNK):
                        pass
                    if hr.sha.hexdigest() != t["sha256"]:
                        raise SystemExit(f"{m.name}: checksum mismatch (damaged file)")
                    if n not in (-1, t["rows"]):
                        raise SystemExit(f"{m.name}: {n} rows loaded, manifest says {t['rows']}")
                log(f"  {t['schema']}.{t['name']:24} {t['rows']:>9,} rows  {time.perf_counter() - t1:6.1f} s")
            elif m.name in user_files:
                with gzip.open(tar.extractfile(m), "rt", encoding="utf-8") as f:
                    changes[user_files[m.name]["name"]] = [json.loads(line) for line in f if line.strip()]
        timings["copy"] = time.perf_counter() - t0

    # keys and indexes, one at a time, sized for a small box
    t0 = time.perf_counter()
    conn.execute(f"SET maintenance_work_mem = '{mwm}'")
    conn.execute("SET max_parallel_maintenance_workers = 0")
    for t in manifest["tables"]:
        rel = f"{target[t['schema']]}.{qi(t['name'])}"
        t1 = time.perf_counter()
        for c in t["constraints"]:
            conn.execute(f"ALTER TABLE {rel} ADD CONSTRAINT {qi(c['name'])} {c['def']}")
        for i in t["indexes"]:
            conn.execute(retarget_index(i, target))
        if t["constraints"] or t["indexes"]:
            log(f"  indexes {t['name']:24} {len(t['constraints']) + len(t['indexes']):>2}  {time.perf_counter() - t1:6.1f} s")
    timings["indexes"] = time.perf_counter() - t0
    for v in manifest["views"]:
        conn.execute(f"CREATE VIEW {target[v['schema']]}.{qi(v['name'])} AS {v['def']}")
    t0 = time.perf_counter()
    for t in manifest["tables"]:
        conn.execute(f"ANALYZE {target[t['schema']]}.{qi(t['name'])}")
    timings["analyze"] = time.perf_counter() - t0
    conn.execute("RESET search_path")
    conn.execute("RESET maintenance_work_mem")
    for t in manifest["tables"]:
        n = conn.execute(f"SELECT count(*) FROM {target[t['schema']]}.{qi(t['name'])}").fetchone()[0]
        if n != t["rows"]:
            raise SystemExit(f"{target[t['schema']]}.{t['name']}: {n} rows, manifest says {t['rows']}")
    size = int(conn.execute(
        "SELECT coalesce(sum(pg_total_relation_size(c.oid)), 0) FROM pg_class c WHERE c.relnamespace IN (%s::regnamespace, %s::regnamespace) AND c.relkind IN ('r', 'm')",
        (cs, ss),
    ).fetchone()[0])
    if grant:
        _grant(conn, grant, cs, ss)

    # user tables live in the live `catalog` (an empty one is created on a fresh database; activate()
    # carries them over to each new snapshot): create / extend, then apply the local changes (3-way)
    t0 = time.perf_counter()
    conn.execute("CREATE SCHEMA IF NOT EXISTS catalog")
    for u in manifest["user_tables"]:
        _user_table_ensure(conn, u)
    push = _push(conn, manifest, changes)
    timings["push"] = time.perf_counter() - t0
    replay = _replay_overrides(conn, cs, manifest)
    stats = {"timings": timings, "bytes": size, "push": push, "replay": replay}
    conn.execute(f"UPDATE {META}.version SET state = 'ready', loaded_at = now(), stats = %s WHERE name = %s", (Jsonb(stats), snap))
    log(f"loaded {snap}: {size / 1e6:.0f} MB on disk; copy {timings['copy']:.0f} s, indexes {timings['indexes']:.0f} s, "
        f"analyze {timings['analyze']:.0f} s, user tables {timings['push']:.1f} s")
    for t, s in push.items():
        if s["apply"] or s["conflict"]:
            log(f"  push catalog.{t}: {s['apply']} applied, {s['same']} already there, {s['conflict']} kept prod's"
                + (f" (pk {s['conflicts'][:5]})" if s["conflict"] else ""))
    log(f"  overrides replayed onto {cs}: {replay['applied']} (skipped {replay['skipped']})")
    if swap:
        activate(conn, snap, keep, lock_timeout)
    else:
        log(f"not swapped: `snapshot activate {snap} --db …` to switch")
    log(f"total {time.perf_counter() - t_start:.0f} s")


def _grant(conn, role: str, *schemas: str) -> None:
    """Optional app role (when the app does not connect as the owner): read everything, UPDATE the
    tables owner edits write to. User tables keep their own grants (they are moved, not recreated)."""
    r = qi(role)
    for s in schemas:
        conn.execute(f"GRANT USAGE ON SCHEMA {s} TO {r}")
        conn.execute(f"GRANT SELECT ON ALL TABLES IN SCHEMA {s} TO {r}")
        conn.execute(f"GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA {s} TO {r}")
    for t in OVERRIDE_TABLES:
        conn.execute(f"GRANT UPDATE ON {schemas[0]}.{qi(t)} TO {r}")
    # approved series suggestions show at once (src/server/catalog/series-fix.ts)
    conn.execute(f"GRANT UPDATE ON {schemas[0]}.series TO {r}")
    conn.execute(f"GRANT INSERT, UPDATE, DELETE ON {schemas[0]}.series_entry TO {r}")


# ───────────────────────── activate / rollback / status ─────────────────────────

def _schema_exists(conn, s: str) -> bool:
    return conn.execute("SELECT to_regnamespace(%s) IS NOT NULL", (s,)).fetchone()[0]


def activate(conn, snap: str, keep: int = 1, lock_timeout: str = "2s", tries: int = 5) -> float:
    """Make `snap` the live catalog in one transaction:
         catalog → catalog__<old>, serving → serving__<old>            (the live snapshot steps aside)
         catalog__<snap> → catalog, serving__<snap> → serving
         catalog__<old>.<user table> → catalog                          (ALTER TABLE … SET SCHEMA: no copy)
         catalog.<fn>: bodies pointed back at catalog.                 (CREATE OR REPLACE keeps index links)
    Queries already running finish on the old tables; new ones see the new ones."""
    _lock(conn)
    row = conn.execute(f"SELECT state, manifest FROM {META}.version WHERE name = %s", (snap,)).fetchone()
    if not row or row[0] not in ("ready", "previous", "live"):
        raise SystemExit(f"{snap}: not loaded (state {row[0] if row else 'unknown'})")
    if row[0] == "live":
        log(f"{snap} is already live")
        return 0.0
    m = row[1]
    cs, ss = staging(snap)
    if not (_schema_exists(conn, cs) and _schema_exists(conn, ss)):
        raise SystemExit(f"{cs} / {ss} missing: load the snapshot again")
    live = conn.execute(f"SELECT name FROM {META}.version WHERE state = 'live'").fetchone()
    old = live[0] if live else "boot_" + datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    ocs, oss = staging(old)
    users = [u for u, _, _ in USER]
    stmts = []
    if _schema_exists(conn, "catalog"):
        stmts.append(f"ALTER SCHEMA catalog RENAME TO {ocs}")
    if _schema_exists(conn, "serving"):
        stmts.append(f"ALTER SCHEMA serving RENAME TO {oss}")
    stmts += [f"ALTER SCHEMA {cs} RENAME TO catalog", f"ALTER SCHEMA {ss} RENAME TO serving"]
    for (u,) in conn.execute(
        "SELECT c.relname FROM pg_class c WHERE c.relnamespace = to_regnamespace('catalog') AND c.relkind = 'r' AND c.relname = ANY(%s)",
        (users,),
    ).fetchall():
        stmts.append(f"ALTER TABLE {ocs}.{qi(u)} SET SCHEMA catalog")
    stmts += [f["def"] for f in m["functions"]]          # bodies reference catalog.<fn> again
    for attempt in range(1, tries + 1):
        try:
            t0 = time.perf_counter()
            with conn.transaction():          # locks taken here are held until COMMIT
                conn.execute(f"SET LOCAL lock_timeout = '{lock_timeout}'")
                for s in stmts:
                    conn.execute(s)
                conn.execute(f"UPDATE {META}.version SET state = 'previous' WHERE state = 'live'")
                conn.execute(f"UPDATE {META}.version SET state = 'live', activated_at = now() WHERE name = %s", (snap,))
            held = time.perf_counter() - t0
            break
        except psycopg.errors.LockNotAvailable:
            log(f"  swap: tables busy (attempt {attempt}/{tries}), retrying")
            time.sleep(1.0)
    else:
        raise SystemExit("swap failed: could not lock the catalog; nothing changed")
    log(f"live: {snap} (swap transaction {held * 1000:.0f} ms, {len(stmts)} statements)")
    if not live:                                         # fresh database: drop the empty bootstrap schemas
        for s in (oss, ocs):
            try:
                conn.execute(f"DROP SCHEMA IF EXISTS {s}")
            except psycopg.errors.DependentObjectsStillExist:
                log(f"  {s} is not empty (objects made outside this tool?): left in place")
    _drop_old(conn, keep)
    return held


def _drop_old(conn, keep: int) -> None:
    old = conn.execute(f"SELECT name FROM {META}.version WHERE state = 'previous' ORDER BY activated_at DESC NULLS LAST").fetchall()
    users = [u for u, _, _ in USER]
    for (name,) in old[keep:]:
        cs, ss = staging(name)
        left = conn.execute(
            "SELECT array_agg(relname) FROM pg_class WHERE relnamespace = to_regnamespace(%s) AND relname = ANY(%s)", (cs, users)
        ).fetchone()[0]
        if left:
            log(f"  NOT dropping {cs}: it holds user tables {left}")
            continue
        t0 = time.perf_counter()
        conn.execute(f"DROP SCHEMA IF EXISTS {ss} CASCADE")
        conn.execute(f"DROP SCHEMA IF EXISTS {cs} CASCADE")
        conn.execute(f"UPDATE {META}.version SET state = 'dropped' WHERE name = %s", (name,))
        log(f"  dropped {name} ({time.perf_counter() - t0:.1f} s)")


def rollback(conn, lock_timeout: str = "2s") -> None:
    prev = conn.execute(f"SELECT name FROM {META}.version WHERE state = 'previous' ORDER BY activated_at DESC NULLS LAST LIMIT 1").fetchone()
    if not prev:
        raise SystemExit("no previous snapshot to roll back to")
    activate(conn, prev[0], keep=1, lock_timeout=lock_timeout)


def status(conn) -> None:
    if not _exists(conn, f"{META}.version"):
        log("no snapshots loaded here")
        return
    for name, state, created, loaded, act, stats in conn.execute(
        f"SELECT name, state, created_at, loaded_at, activated_at, stats FROM {META}.version ORDER BY created_at DESC"
    ):
        mb = (stats or {}).get("bytes")
        log(f"{name:24} {state:9} exported {created:%Y-%m-%d %H:%M}  loaded {loaded:%Y-%m-%d %H:%M}" if loaded else
            f"{name:24} {state:9} exported {created:%Y-%m-%d %H:%M}  (not loaded)")
        if mb:
            log(f"{'':24} {mb / 1e6:.0f} MB" + (f", activated {act:%Y-%m-%d %H:%M}" if act else ""))


# ───────────────────────── pull ─────────────────────────

def _ensure_sync(local) -> None:
    local.execute(f"CREATE SCHEMA IF NOT EXISTS {SYNC}")
    local.execute(f"CREATE TABLE IF NOT EXISTS {SYNC}.base (tbl text NOT NULL, pk text NOT NULL, row jsonb NOT NULL, PRIMARY KEY (tbl, pk))")
    local.execute(f"CREATE TABLE IF NOT EXISTS {SYNC}.state (key text PRIMARY KEY, value jsonb NOT NULL)")


def pull(url: str, dry: bool = False) -> dict:
    """Prod user tables → local, 3-way against the last pull; then the base = prod as read now."""
    prod = psycopg.connect(url)
    prod.isolation_level = psycopg.IsolationLevel.REPEATABLE_READ
    prod.execute("SET TIME ZONE 'UTC'")
    prod.execute("SET statement_timeout = 0")
    pulled_at = prod.execute("SELECT now()").fetchone()[0]
    who = prod.execute("SELECT current_database(), coalesce(host(inet_server_addr()), 'local socket')").fetchone()

    local = connect()
    local.execute("SET TIME ZONE 'UTC'")
    local.execute("SET statement_timeout = 0")
    base, _ = _local_sync_state(local)
    report = {}
    plan = []
    for t, pk, uniq in USER:
        if not _exists(prod, f"catalog.{t}"):
            log(f"  catalog.{t}: not in prod yet, skipped")
            continue
        if not _exists(local, f"catalog.{t}"):
            log(f"  catalog.{t}: missing locally (run migrate), skipped")
            continue
        lc = [c["name"] for c in _columns(local, f"catalog.{t}")]
        pc = {c["name"] for c in _columns(prod, f"catalog.{t}")}
        cols = [c for c in lc if c in pc]
        P = _fetch_rows(prod, "catalog", t, pk)
        L = _fetch_rows(local, "catalog", t, pk)
        B = base.get(t, {})
        n = {"same": 0, "take_prod": 0, "keep_local": 0, "conflict": 0}
        ups, dels, newbase, conflicts = [], [], {}, []
        for k in P.keys() | L.keys() | B.keys():
            p, l, b = P.get(k), L.get(k), B.get(k)
            a = pull_action(row_hash(p, cols), row_hash(l, cols), row_hash(b, cols))
            if a in ("take_prod", "conflict") and out_of_date(p, l, b):
                a = "keep_local"
            n[a] += 1
            if a in ("take_prod", "conflict"):
                if p is not None:
                    ups.append(p)
                else:
                    dels.append(l)
                if a == "conflict":
                    conflicts.append(json.loads(k))
            if a == "keep_local":
                if b is not None:
                    newbase[k] = b
            elif p is not None:
                newbase[k] = p
        plan.append((t, pk, uniq, cols, ups, dels, newbase))
        report[t] = {**n, "conflicts": conflicts[:20]}
        if n["take_prod"] or n["conflict"] or n["keep_local"]:
            log(f"  catalog.{t:16} from prod {n['take_prod']:>6,}  local kept {n['keep_local']:>5,}  "
                f"conflicts (prod won) {n['conflict']:>4,}  unchanged {n['same']:>6,}")
    prod.rollback()
    prod.close()
    if dry:
        local.rollback()
        local.close()
        log("dry run: nothing written")
        return report
    with local.transaction():
        _ensure_sync(local)
        for t, pk, uniq, cols, _, dels, _ in reversed(plan):
            if dels:
                _apply(local, "catalog", t, cols, pk, None, [], dels, "replace")
        for t, pk, uniq, cols, ups, _, newbase in plan:
            if ups:
                _apply(local, "catalog", t, cols, pk, uniq, ups, [], "replace")
            local.execute(f"DELETE FROM {SYNC}.base WHERE tbl = %s", (t,))
            with local.cursor() as cur:
                with cur.copy(f"COPY {SYNC}.base (tbl, pk, row) FROM STDIN") as cp:
                    for k, r in newbase.items():
                        cp.write_row((t, k, json.dumps(r, ensure_ascii=False)))
        local.execute(
            f"INSERT INTO {SYNC}.state VALUES ('pulled_at', %s), ('prod', %s) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
            (Jsonb(pulled_at.isoformat()), Jsonb({"database": who[0], "host": who[1]})),
        )
        # local inserts must stay below the prod range
        for (seq,) in local.execute(
            """SELECT s.oid::regclass::text FROM pg_class s WHERE s.relkind = 'S' AND s.relnamespace = to_regnamespace('catalog')"""
        ).fetchall():
            v = local.execute(f"SELECT last_value FROM {seq}").fetchone()[0]
            if v >= PROD_ID_BASE:
                log(f"warning: local sequence {seq} is at {v}, inside the prod id range")
    local.commit()
    log(f"pulled at {pulled_at.isoformat()} from {who[0]}@{who[1]}")
    return report


# ───────────────────────── pull-suggestions ─────────────────────────

def suggestion_action(p: dict, l: dict | None, b: dict | None, cols: list[str]) -> str:
    """One prod suggestion → same | take_prod | keep_local. Unlike pull_action, a report prod
    still has open never replaces what was decided or noted on it here."""
    a = pull_action(row_hash(p, cols), row_hash(l, cols), row_hash(b, cols))
    if a == "conflict":
        return "keep_local" if p["status"] == "open" else "take_prod"
    return a


def _deploy_env() -> tuple[str, str]:
    """(user@host, key file) as scripts/deploy.sh: the environment, else internal/deploy.env."""
    v = {}
    f = DATA_DIR.parents[1] / "internal" / "deploy.env"
    if f.exists():
        for line in f.read_text(encoding="utf-8").splitlines():
            k, eq, x = line.strip().partition("=")
            if eq and not k.startswith("#"):
                v[k.removeprefix("export ").strip()] = x.strip().strip("\"'")
    host, key = (os.environ.get(k) or v.get(k) for k in ("BOIO_HOST", "BOIO_KEY"))
    if not host or not key:
        raise SystemExit("set BOIO_HOST and BOIO_KEY, or create internal/deploy.env")
    home = str(Path.home())
    return host, re.sub(r"^(~|\$HOME|\$\{HOME\})(?=/)", lambda _: home, key)


def _prod_suggestions() -> list[dict]:
    """Prod's catalog.suggestion, read over SSH inside the database container in a read-only session:
    no tunnel, and the database password never leaves the server."""
    host, key = _deploy_env()
    remote = ("sudo docker exec -e PGTZ=UTC -e PGOPTIONS='-c default_transaction_read_only=on' boio-pg "
              "psql -U boio -d boio_catalog -XAt -v ON_ERROR_STOP=1 "
              "-c 'SELECT to_jsonb(s) FROM catalog.suggestion s ORDER BY id'")
    try:
        r = subprocess.run(["ssh", "-i", key, "-o", "BatchMode=yes", "-o", "ConnectTimeout=15", host, remote],
                           capture_output=True, encoding="utf-8", stdin=subprocess.DEVNULL, timeout=120)
    except (OSError, subprocess.TimeoutExpired) as e:
        raise SystemExit(f"could not read the live suggestions: {type(e).__name__}")
    if r.returncode:
        raise SystemExit(f"could not read the live suggestions: {r.stderr.strip()}")
    return [json.loads(x) for x in r.stdout.split("\n") if x.strip()]


def pull_suggestions(dry: bool = False) -> dict:
    """Prod's "Suggest an edit" rows → local; no other table. Their merge base is stored too, so what the
    curator decides here reaches prod with the next load. 'pulled_at' is left to the full pull: overrides
    made in prod since then still have to be replayed at load."""
    rows = _prod_suggestions()
    t, pk = "suggestion", ["id"]
    with connect() as local:
        local.execute("SET TIME ZONE 'UTC'")
        lc = [c["name"] for c in _columns(local, f"catalog.{t}")]
        cols = [c for c in lc if not rows or c in rows[0]]
        base = _local_sync_state(local)[0].get(t, {})
        L = _fetch_rows(local, "catalog", t, pk)
        ups, n = [], {"new": 0, "updated": 0, "kept": 0, "same": 0}
        for p in rows:
            k = pk_of(p, pk)
            a = suggestion_action(p, L.get(k), base.get(k), cols)
            if a == "take_prod":
                ups.append(p)
            n["same" if a == "same" else "kept" if a == "keep_local" else "updated" if k in L else "new"] += 1
        fresh = [p for p in ups if p["status"] == "open"]
        staff = sum(1 for p in fresh if p.get("is_staff"))
        if not dry:
            _ensure_sync(local)
            if ups:
                _apply(local, "catalog", t, cols, pk, None, ups, [], "replace")
            with local.cursor() as cur:
                cur.executemany(
                    f"INSERT INTO {SYNC}.base (tbl, pk, row) VALUES (%s, %s, %s) ON CONFLICT (tbl, pk) DO UPDATE SET row = EXCLUDED.row",
                    [(t, pk_of(p, pk), Jsonb(p)) for p in rows])
    log(f"live suggestions: {n['new']} new, {n['updated']} updated, {n['kept']} kept as handled here, {n['same']} unchanged; "
        f"open among the new and updated: {staff} staff notes, {len(fresh) - staff} reader reports" + (" (dry run: nothing written)" if dry else ""))
    return n


# ───────────────────────── CLI ─────────────────────────

def main(argv: list[str]) -> None:
    p = argparse.ArgumentParser(prog="boio_catalog snapshot", description=__doc__.split("\n\n")[0])
    sub = p.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("export", help="local DB → snapshot .tar (read data + user-table changes)")
    s.add_argument("--out", type=Path, help="default: .data/catalog/snapshots/<name>.tar")
    s.add_argument("--include-hidden", action="store_true", help="also ship hidden works (they 404 either way)")
    s.add_argument("--level", type=int, default=6, help="gzip level 1–9 (default 6)")
    s.add_argument("--covers-until", metavar="WHEN", help="time of the last `covers push`: newer copies are left out (not needed right after a push)")
    dbh = "prod database URL (default: $CATALOG_PROD_DATABASE_URL)"
    s = sub.add_parser("load", help="snapshot → prod schemas catalog__<name> / serving__<name>, indexes, user-table sync, swap")
    s.add_argument("file", type=Path)
    s.add_argument("--db", help=dbh)
    s.add_argument("--no-swap", action="store_true", help="load only; switch later with `activate`")
    s.add_argument("--keep", type=int, default=1, help="previous snapshots kept for rollback (default 1)")
    s.add_argument("--mwm", default="64MB", help="maintenance_work_mem for index builds (default 64MB, for a 1 GB box)")
    s.add_argument("--lock-timeout", default="2s")
    s.add_argument("--as", dest="name", help="snapshot name to load as (default: the name in the file)")
    s.add_argument("--force", action="store_true", help="skip the 'is this the build DB?' check")
    s.add_argument("--grant", metavar="ROLE", help="also grant the new schemas to this app role")
    s = sub.add_parser("activate", help="make a loaded snapshot live")
    s.add_argument("name")
    s.add_argument("--db", help=dbh)
    s.add_argument("--keep", type=int, default=1)
    s.add_argument("--lock-timeout", default="2s")
    s = sub.add_parser("rollback", help="back to the previous snapshot (run again to roll forward)")
    s.add_argument("--db", help=dbh)
    s.add_argument("--lock-timeout", default="2s")
    s = sub.add_parser("status", help="snapshots in a database")
    s.add_argument("--db", help=dbh)
    s = sub.add_parser("pull", help="prod user tables → local (3-way merge; run before build)")
    s.add_argument("--db", help=dbh)
    s.add_argument("--dry", action="store_true", help="report only")
    s = sub.add_parser("pull-suggestions", help="prod \"Suggest an edit\" rows only → local, over SSH (before curation)")
    s.add_argument("--dry", action="store_true", help="report only")
    a = p.parse_args(argv)

    if a.cmd == "pull-suggestions":
        pull_suggestions(a.dry)
        return
    url = getattr(a, "db", None) or os.environ.get("CATALOG_PROD_DATABASE_URL")
    if a.cmd == "export":
        out = a.out or DATA_DIR / "snapshots" / ("snap_" + datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S") + ".tar")
        export(out, a.include_hidden, a.level, a.covers_until)
        return
    if not url:
        raise SystemExit("--db <url> or CATALOG_PROD_DATABASE_URL is required")
    if a.cmd == "pull":
        pull(url, a.dry)
        return
    if a.cmd == "load":
        load(a.file, url, not a.no_swap, a.keep, a.mwm, a.lock_timeout, a.name, a.force, a.grant)
        return
    conn = _prod(url)
    if a.cmd == "status":
        status(conn)
        return
    _ensure_meta(conn)
    if a.cmd == "activate":
        activate(conn, a.name, a.keep, a.lock_timeout)
    elif a.cmd == "rollback":
        rollback(conn, a.lock_timeout)


if __name__ == "__main__":
    main(sys.argv[1:])
