"""Fill the core (sql/core/core.sql) once, from the catalog the last build made. docs/16-catalog-core.md.

    python -m boio_catalog.core_fill --db boio_core_trial

Live books only: books without a page and the names their pages lack come from a trial build (not here yet).
Writes to a copy only. Then checks that every row arrived; any miss is an error and nothing is kept.
"""
from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

import psycopg

from .db import connect

SQL_DIR = Path(__file__).resolve().parent.parent / "sql"
REAL = "boio_catalog"
SCHEME = "CASE i.scheme WHEN 'rokomari_id' THEN 'rokomari' ELSE i.scheme END"
RECORDS = "('rokomari_id', 'nanl', 'purok', 'ol_edition')"
TABLES = ("thing", "edition", "series", "record_link", "credit", "isbn", "external_id", "series_book", "contents", "work_link", "fixed_value")

# where an old id leads today: redirects can follow each other
SETUP = f"""
CREATE TEMP TABLE leads AS
WITH RECURSIVE f(entity_type, old_id, id, n) AS (
  SELECT entity_type, old_id, new_id, 1 FROM catalog.redirect
  UNION ALL SELECT f.entity_type, f.old_id, r.new_id, n + 1 FROM f JOIN catalog.redirect r ON r.entity_type = f.entity_type AND r.old_id = f.id WHERE n < 20)
SELECT DISTINCT ON (entity_type, old_id) entity_type, old_id, id FROM f ORDER BY entity_type, old_id, n DESC;

CREATE TEMP TABLE live AS
  SELECT 'work' AS kind, id FROM catalog.work UNION ALL SELECT 'edition', id FROM catalog.edition UNION ALL SELECT 'person', id FROM catalog.person
  UNION ALL SELECT 'publisher', id FROM catalog.publisher UNION ALL SELECT 'series', id FROM catalog.series;
CREATE UNIQUE INDEX ON live (id);
ANALYZE live; ANALYZE leads;

-- the publisher each printed name stands for, from the records an edition's publisher was taken from
CREATE TEMP TABLE said AS
SELECT DISTINCT ON (name) name, publisher_id FROM (
  SELECT r.data->>'publisher' AS name, e.publisher_id, count(*) AS n
  FROM catalog.field_source f JOIN catalog.edition e ON e.id = f.entity_id JOIN clean.record r ON r.source = f.source AND r.source_id = f.source_id
  WHERE f.entity_type = 'edition' AND f.field = 'publisher' AND e.publisher_id IS NOT NULL AND r.data->>'publisher' IS NOT NULL GROUP BY 1, 2) x
ORDER BY name, n DESC, publisher_id;
CREATE UNIQUE INDEX ON said (name);
ANALYZE said;
"""

FILL = [
    ("live things", "INSERT INTO core.thing (id, kind) SELECT id, kind FROM live"),
    ("merged things", """INSERT INTO core.thing (id, kind, status, merged_into) SELECT l.old_id, l.entity_type, 'merged', l.id
        FROM leads l JOIN live v ON v.id = l.id AND v.kind = l.entity_type WHERE NOT EXISTS (SELECT 1 FROM live o WHERE o.id = l.old_id)"""),
    ("editions", "INSERT INTO core.edition (id, work_id) SELECT id, work_id FROM catalog.edition"),
    ("series", "INSERT INTO core.series (id, title, title_rom, kind, about) SELECT id, title, title_rom, coalesce(kind, 'unknown'), about FROM catalog.series"),
    ("record links", f"""INSERT INTO core.record_link (source, source_id, edition_id, publisher_id, publisher_said, basis)
        SELECT {SCHEME}, i.value, i.entity_id,
               CASE WHEN f.entity_id IS NOT NULL THEN e.publisher_id ELSE s.publisher_id END, r.data->>'publisher', 'old build'
        FROM catalog.identifier i JOIN catalog.edition e ON e.id = i.entity_id
        LEFT JOIN clean.record r ON r.source = {SCHEME} AND r.source_id = i.value
        LEFT JOIN catalog.field_source f ON f.entity_type = 'edition' AND f.entity_id = e.id AND f.field = 'publisher' AND f.source = {SCHEME} AND f.source_id = i.value
        LEFT JOIN said s ON s.name = r.data->>'publisher'
        WHERE i.entity_type = 'edition' AND i.scheme IN {RECORDS}"""),
    # the record says author, the page says translator: both are kept
    ("credits", """INSERT INTO core.credit (source, source_id, role_said, name, role, position, person_id, basis)
        SELECT c.source, c.source_id, c.role, c.name, coalesce(x.role, o.role, 'none'), coalesce(x.position, o.position, 0), c.person_id, 'old build'
        FROM catalog.credit_source c
        LEFT JOIN catalog.contribution x ON x.edition_id = c.edition_id AND x.person_id = c.person_id AND x.role = c.role
        LEFT JOIN LATERAL (SELECT y.role, y.position FROM catalog.contribution y WHERE y.edition_id = c.edition_id AND y.person_id = c.person_id ORDER BY y.role LIMIT 1) o ON x.role IS NULL"""),
    ("credits no record states", """INSERT INTO core.credit (on_id, role_said, name, role, position, person_id, basis)
        SELECT x.edition_id, x.role, coalesce(p.name_bn, p.name_rom), x.role, x.position, x.person_id, 'old build'
        FROM catalog.contribution x JOIN catalog.person p ON p.id = x.person_id
        WHERE NOT EXISTS (SELECT 1 FROM core.credit c JOIN core.record_link l USING (source, source_id)
                          WHERE l.edition_id = x.edition_id AND c.person_id = x.person_id AND c.role = x.role)"""),
    ("own isbns", "INSERT INTO core.isbn (isbn, edition_id, kind) SELECT isbn13, id, 'own' FROM catalog.edition WHERE isbn13 IS NOT NULL"),
    ("other isbns", """INSERT INTO core.isbn (isbn, edition_id, kind) SELECT value, entity_id, CASE scheme WHEN 'isbn13_alt' THEN 'alt' ELSE 'claimed' END
        FROM catalog.identifier WHERE entity_type = 'edition' AND scheme IN ('isbn13_alt', 'isbn_claimed') ON CONFLICT DO NOTHING"""),
    # one outside number, two things: the lower id keeps it, the pair waits as a task
    ("outside numbers", """INSERT INTO core.external_id (thing_id, scheme, value) SELECT DISTINCT ON (scheme, value) entity_id, scheme, value
        FROM catalog.identifier WHERE scheme IN ('ol_work', 'ol_author', 'wikidata') ORDER BY scheme, value, entity_id"""),
    ("clashing numbers", """INSERT INTO desk.task (kind, thing_id, proposal, key) SELECT 'same number', i.entity_id,
          jsonb_build_object('scheme', i.scheme, 'value', i.value, 'also', x.thing_id), 'number:' || i.scheme || ':' || i.value || ':' || i.entity_id
        FROM catalog.identifier i JOIN core.external_id x USING (scheme, value) WHERE i.scheme IN ('ol_work', 'ol_author', 'wikidata') AND x.thing_id <> i.entity_id"""),
    ("series books", """INSERT INTO core.series_book (series_id, work_id, number, sort, is_collection, set_publisher, set_tag, basis)
        SELECT series_id, work_id, position, sort_key, coalesce(is_collection, false), set_publisher_id, set_tag, coalesce(source, 'old build') FROM catalog.series_entry"""),
    ("contents", """INSERT INTO core.contents (work_id, position, text, author, holds_work, basis)
        SELECT work_id, position, title, author, contained_work_id, coalesce(source, 'old build') FROM catalog.work_content"""),
    ("work links", "INSERT INTO core.work_link (a, b, kind, detail) SELECT work_id, related_work_id, kind, detail FROM catalog.work_relation"),
    ("fixed values", """INSERT INTO core.fixed_value (thing_id, field, value, basis)
        SELECT DISTINCT ON (coalesce(l.id, o.entity_id), o.field) coalesce(l.id, o.entity_id), o.field, coalesce(o.value, 'null'), coalesce(o.source, o.editor, 'staff')
        FROM catalog.override o LEFT JOIN leads l ON l.entity_type = o.entity_type AND l.old_id = o.entity_id
        JOIN live v ON v.id = coalesce(l.id, o.entity_id)
        WHERE o.field NOT IN ('series', 'series_pos', 'wikidata_qid') ORDER BY 1, 2, o.id DESC"""),
    ("pairs kept apart", """INSERT INTO desk.pair (a, b, verdict, why, who, at)
        SELECT DISTINCT ON (1, 2) least(x.a, x.b), greatest(x.a, x.b), 'different', coalesce(d.note, d.kind), d.decided_by, d.created_at
        FROM catalog.decision d
        LEFT JOIN leads s ON s.entity_type = d.subject_type AND s.old_id = d.subject_id LEFT JOIN leads o ON o.entity_type = d.object_type AND o.old_id = d.object_id
        CROSS JOIN LATERAL (SELECT coalesce(s.id, d.subject_id) AS a, coalesce(o.id, d.object_id) AS b) x
        JOIN live va ON va.id = x.a JOIN live vb ON vb.id = x.b
        WHERE d.kind IN ('not_same_person', 'not_same_work', 'not_same_publisher') AND d.revoked_at IS NULL AND x.a <> x.b ORDER BY 1, 2, d.id DESC"""),
]

# name → rows that are wrong; each must be 0
CHECKS = {
    "live record without a link": f"""SELECT count(*) FROM catalog.identifier i WHERE i.entity_type = 'edition' AND i.scheme IN {RECORDS}
        AND NOT EXISTS (SELECT 1 FROM core.record_link l WHERE l.source = {SCHEME} AND l.source_id = i.value AND l.edition_id = i.entity_id)""",
    "link without a clean record": "SELECT count(*) FROM core.record_link l WHERE NOT EXISTS (SELECT 1 FROM clean.record r WHERE r.source = l.source AND r.source_id = l.source_id)",
    "live edition without a record": "SELECT count(*) FROM core.edition e WHERE NOT EXISTS (SELECT 1 FROM core.record_link l WHERE l.edition_id = e.id)",
    "credits on pages that differ from today": """WITH n AS (SELECT DISTINCT coalesce(l.edition_id, c.on_id) AS e, c.person_id AS p, c.role FROM core.credit c
          LEFT JOIN core.record_link l ON l.source = c.source AND l.source_id = c.source_id WHERE c.role <> 'none'),
        t AS (SELECT DISTINCT edition_id AS e, person_id AS p, role FROM catalog.contribution)
        SELECT (SELECT count(*) FROM (TABLE n EXCEPT TABLE t) a) + (SELECT count(*) FROM (TABLE t EXCEPT TABLE n) b)""",
    "isbn missing": """SELECT count(*) FROM catalog.edition e WHERE isbn13 IS NOT NULL AND NOT EXISTS
        (SELECT 1 FROM core.isbn i WHERE i.edition_id = e.id AND i.isbn = e.isbn13 AND i.kind = 'own')""",
    "link that leads to a merged thing": " + ".join(["SELECT 0"] + [
        f"(SELECT count(*) FROM core.{t} x JOIN core.thing g ON g.id = x.{c} WHERE g.status = 'merged')" for t, c in (
            ("edition", "work_id"), ("record_link", "edition_id"), ("record_link", "publisher_id"), ("credit", "person_id"), ("credit", "on_id"), ("isbn", "edition_id"),
            ("external_id", "thing_id"), ("series_book", "work_id"), ("series_book", "series_id"), ("contents", "work_id"), ("contents", "holds_work"),
            ("work_link", "a"), ("work_link", "b"), ("fixed_value", "thing_id"))]),
    "merged into a merged thing": "SELECT count(*) FROM core.thing a JOIN core.thing b ON b.id = a.merged_into WHERE b.status = 'merged'",
    "series books lost": "SELECT (SELECT count(*) FROM catalog.series_entry) - (SELECT count(*) FROM core.series_book)",
    "contents lines lost": "SELECT (SELECT count(*) FROM catalog.work_content) - (SELECT count(*) FROM core.contents)",
    "work links lost": "SELECT (SELECT count(*) FROM catalog.work_relation) - (SELECT count(*) FROM core.work_link)",
}

# known and expected gaps, reported so nobody has to guess
REPORT = {
    "old ids that lead nowhere": "SELECT count(*) FROM leads l WHERE NOT EXISTS (SELECT 1 FROM core.thing t WHERE t.id = l.old_id)",
    "fixed values of things that are gone": """SELECT count(*) FROM catalog.override o LEFT JOIN leads l ON l.entity_type = o.entity_type AND l.old_id = o.entity_id
        WHERE NOT EXISTS (SELECT 1 FROM live v WHERE v.id = coalesce(l.id, o.entity_id))""",
    "records naming a publisher we did not place": "SELECT count(*) FROM core.record_link WHERE publisher_said IS NOT NULL AND publisher_id IS NULL",
    "clean records without a live book": "SELECT count(*) FROM clean.record r WHERE NOT EXISTS (SELECT 1 FROM core.record_link l WHERE l.source = r.source AND l.source_id = r.source_id)",
    "credits whose accepted role is not the printed one": "SELECT count(*) FROM core.credit WHERE role <> role_said",
    "credits accepted as nothing": "SELECT count(*) FROM core.credit WHERE role = 'none'",
    "clashing outside numbers": "SELECT count(*) FROM desk.task WHERE kind = 'same number'",
}


def copy_of(name: str) -> psycopg.Connection:
    if name == REAL:
        raise SystemExit("the core is filled on a copy, not on the real catalog")
    c = connect()
    i = c.info
    out = psycopg.connect(host=i.host, port=i.port, user=i.user, password=i.password, dbname=name)
    c.close()
    return out


def fill(conn) -> None:
    conn.execute("SET max_parallel_workers_per_gather = 0")   # the container's small /dev/shm
    conn.execute("SET jit = off")
    conn.execute("SET work_mem = '64MB'")
    conn.execute("DROP SCHEMA IF EXISTS core, desk CASCADE")
    conn.execute((SQL_DIR / "core" / "core.sql").read_text(encoding="utf-8"))
    for t in TABLES:   # the first fill is the start of the log, not a change in it; CHECKS stand in for the guards
        conn.execute(f"ALTER TABLE core.{t} DISABLE TRIGGER USER")
    conn.execute(SETUP)
    for name, sql in FILL:
        t = time.perf_counter()
        n = conn.execute(sql).rowcount
        print(f"{name:28} {n:>8}  {time.perf_counter() - t:5.1f} s", flush=True)
    t = time.perf_counter()
    conn.execute("SET CONSTRAINTS ALL IMMEDIATE")
    for x in TABLES:
        conn.execute(f"ALTER TABLE core.{x} ENABLE TRIGGER USER")
        conn.execute(f"ANALYZE core.{x}")
    print(f"foreign keys hold {time.perf_counter() - t:5.1f} s")
    bad = {k: n for k, q in CHECKS.items() if (n := conn.execute(q).fetchone()[0])}
    for k, q in REPORT.items():
        print(f"  {k}: {conn.execute(q).fetchone()[0]}")
    if bad:
        conn.rollback()
        raise SystemExit("nothing kept: " + ", ".join(f"{k}: {n}" for k, n in bad.items()))
    conn.commit()
    print(f"all {len(CHECKS)} checks hold; kept")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser()
    p.add_argument("--db", required=True)
    with copy_of(p.parse_args().db) as c:
        fill(c)
