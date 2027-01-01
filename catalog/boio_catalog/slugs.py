"""Readable URL slugs for works, people, publishers and series (catalog.slug, sql/003_slugs.sql).

`python -m boio_catalog slugs` gives every entity without a primary slug one, and never changes
or reuses an existing slug, so links stay valid. It reads catalog.* and only INSERTs into
catalog.slug. `session close` runs it; running it twice is a no-op.

Slug: the romanized title / name, ASCII-folded, lower case, words joined by hyphens, at most MAX_LEN
characters. A work uses the spelling most of its editions carry in the ISBN registry / Open Library
(they spell পথের পাঁচালী "Pather Panchali"; Rokomari's spellings vary more), else work.title_rom, else
text.romanize_bn of the title; people name_rom, publishers name_en, else romanize_bn. On a collision the more popular
entity keeps the plain slug (entities are assigned in popularity order); the other gets a suffix:
works the main author (or publisher), then the year; people their birth year; then -2, -3 …
"""
from __future__ import annotations

import re
import unicodedata

import psycopg

from .text import is_bangla, romanize_bn

MAX_LEN = 60
_NON_SLUG = re.compile(r"[^a-z0-9]+")


def slugify(s: str | None) -> str:
    """'পথের পাঁচালী' → 'pather-panchali'; 'Śrīkānta' → 'srikanta'; '' when nothing Latin survives."""
    if not s:
        return ""
    s = romanize_bn(s)
    s = "".join(c for c in unicodedata.normalize("NFKD", s) if not unicodedata.combining(c)).lower()
    s = _NON_SLUG.sub("-", s.replace("'", "").replace("’", "")).strip("-")
    if len(s) > MAX_LEN:
        cut = s[:MAX_LEN]
        s = cut[: cut.rfind("-")] if "-" in cut[MAX_LEN // 2:] else cut
    return s.strip("-")


# Library (ALA-LC) romanization, e.g. "Jāhānārā Imāma": its written-out inherent vowels make poor
# slugs, so the Bangla original romanized by rule is used instead when there is one.
_ALA = re.compile(r"[āīūṛṝḷśṣṇṅñṭḍṃḥẏ]", re.I)


def _rom(rom: str | None, bangla: str | None) -> str | None:
    if rom and _ALA.search(rom) and bangla and is_bangla(bangla):
        return None
    return rom


def _first(*vals: str | None) -> str:
    for v in vals:
        slug = slugify(v)
        if slug:
            return slug
    return ""


def _assign(taken: set[str], base: str, suffixes: list[str]) -> str:
    """First free candidate: base, base-<suffix> …, then numbered."""
    cands = [base] + [f"{base}-{x}" for x in suffixes if x]
    for c in cands:
        if c and c not in taken:
            return c
    root = cands[1] if len(cands) > 1 else base
    i = 2
    while f"{root}-{i}" in taken:
        i += 1
    return f"{root}-{i}"


def _has(conn: psycopg.Connection, rel: str) -> bool:
    return conn.execute("SELECT to_regclass(%s) IS NOT NULL", (rel,)).fetchone()[0]


_LOOSE = re.compile(r"[\W_]+")


def _loose(s: str | None) -> str:
    return _LOOSE.sub("", unicodedata.normalize("NFC", s or "").lower())


def _registry_spellings(conn: psycopg.Connection) -> dict[str, dict[str, list[tuple[str, str]]]]:
    """work id → loose edition title → [(source, title_rom)] of editions that are not Rokomari's alone."""
    out: dict[str, dict[str, list[tuple[str, str]]]] = {}
    for wid, title, rom, src in conn.execute(
        """SELECT DISTINCT ON (e.id) e.work_id, e.title, e.title_rom, i.scheme
           FROM catalog.edition e
           JOIN catalog.identifier i ON i.entity_type = 'edition' AND i.entity_id = e.id AND i.scheme IN ('nanl', 'ol_edition')
           JOIN clean.record r ON r.source = i.scheme AND r.source_id = i.value AND r.data->>'title_rom' = e.title_rom
           WHERE e.title_rom IS NOT NULL
             AND NOT EXISTS (SELECT 1 FROM catalog.slug s
                             WHERE s.entity_type = 'work' AND s.entity_id = e.work_id AND s.is_primary)"""
    ):
        out.setdefault(str(wid), {}).setdefault(_loose(title), []).append((src, rom))
    return out


def _common_spelling(title: str, spellings: dict[str, list[tuple[str, str]]] | None) -> str:
    """Most frequent slug among editions titled like the work (ties: first seen)."""
    if not spellings:
        return ""
    counts: dict[str, int] = {}
    for _src, rom in spellings.get(_loose(title), []):
        if _ALA.search(rom):
            continue
        slug = slugify(rom)
        if slug:
            counts[slug] = counts.get(slug, 0) + 1
    return max(counts, key=counts.__getitem__) if counts else ""


def _work_rows(conn: psycopg.Connection):
    """(id, base slug, suffixes) for works without a primary slug, most popular first."""
    spellings = _registry_spellings(conn)
    # From the pages themselves: search does not know a new book before its next refresh, and an address is for good.
    serving = _has(conn, "serving.book_search")
    pop = "coalesce(b.popularity, (SELECT count(*) FROM catalog.edition e WHERE e.work_id = w.id))" if serving else "0"
    join = "LEFT JOIN serving.book_search b ON b.work_id = w.id" if serving else ""
    author = (
        "(SELECT CASE WHEN p.name_rom ~ '[āīūṛśṣṇṅñṭḍṃḥẏ]' AND p.name_bn IS NOT NULL THEN p.name_bn"
        " ELSE coalesce(p.name_rom, p.name_bn) END FROM catalog.edition e JOIN catalog.contribution c ON c.edition_id = e.id AND c.role = 'author'"
        " JOIN catalog.person p ON p.id = c.person_id WHERE e.work_id = w.id GROUP BY p.id ORDER BY count(DISTINCT e.id) DESC, min(c.position), p.id LIMIT 1)"
    )
    publisher = (
        "(SELECT coalesce(p.name_en, p.name_bn) FROM catalog.edition e JOIN catalog.publisher p ON p.id = e.publisher_id WHERE e.work_id = w.id"
        " GROUP BY p.id ORDER BY count(*) DESC, p.id LIMIT 1)"
    )
    rows = conn.execute(
        f"""SELECT w.id, w.title, w.title_rom, w.first_year, {author}, {publisher}
            FROM catalog.work w {join}
            WHERE NOT EXISTS (SELECT 1 FROM catalog.slug s
                              WHERE s.entity_type = 'work' AND s.entity_id = w.id AND s.is_primary)
            ORDER BY {pop} DESC, w.first_year NULLS LAST, w.id"""
    ).fetchall()
    for wid, title, title_rom, year, author, publisher in rows:
        latin_title = title if title and not re.search(r"[ঀ-৿]", title) else None
        base = (
            (None if latin_title else _common_spelling(title, spellings.get(str(wid))))
            or _first(_rom(title_rom, title), latin_title, title)
            or f"book-{str(wid)[:8]}"
        )
        yield wid, base, [slugify(author) or slugify(publisher), str(year) if year else ""]


def _person_rows(conn: psycopg.Connection):
    rows = conn.execute(
        """SELECT p.id, p.name_bn, p.name_rom, p.born
           FROM catalog.person p
           LEFT JOIN (SELECT c.person_id, count(DISTINCT c.edition_id) AS n
                      FROM catalog.contribution c GROUP BY c.person_id) c ON c.person_id = p.id
           WHERE NOT EXISTS (SELECT 1 FROM catalog.slug s
                             WHERE s.entity_type = 'person' AND s.entity_id = p.id AND s.is_primary)
           ORDER BY coalesce(c.n, 0) DESC, p.id"""
    ).fetchall()
    for pid, name_bn, name_rom, born in rows:
        base = _first(_rom(name_rom, name_bn), name_bn) or f"author-{str(pid)[:8]}"
        yield pid, base, [str(born) if born else ""]


def _publisher_rows(conn: psycopg.Connection):
    rows = conn.execute(
        """SELECT p.id, p.name_bn, p.name_en
           FROM catalog.publisher p
           LEFT JOIN (SELECT publisher_id, count(*) AS n FROM catalog.edition GROUP BY publisher_id) e
                  ON e.publisher_id = p.id
           WHERE NOT EXISTS (SELECT 1 FROM catalog.slug s
                             WHERE s.entity_type = 'publisher' AND s.entity_id = p.id AND s.is_primary)
           ORDER BY coalesce(e.n, 0) DESC, p.id"""
    ).fetchall()
    for pid, name_bn, name_en in rows:
        base = _first(_rom(name_en, name_bn), name_bn) or f"publisher-{str(pid)[:8]}"
        yield pid, base, []


def _series_rows(conn: psycopg.Connection):
    """Series (sql/004_series.sql) without a slug, biggest first; suffix: the main author's name."""
    if not _has(conn, "catalog.series"):
        return
    rows = conn.execute(
        """SELECT s.id, s.title, s.title_rom,
                  (SELECT coalesce(p.name_rom, p.name_bn) FROM catalog.series_entry se
                   JOIN catalog.edition e ON e.work_id = se.work_id
                   JOIN catalog.contribution c ON c.edition_id = e.id AND c.role = 'author'
                   JOIN catalog.person p ON p.id = c.person_id
                   WHERE se.series_id = s.id GROUP BY p.id ORDER BY count(*) DESC LIMIT 1)
           FROM catalog.series s
           LEFT JOIN (SELECT series_id, count(*) AS n FROM catalog.series_entry GROUP BY series_id) n ON n.series_id = s.id
           WHERE NOT EXISTS (SELECT 1 FROM catalog.slug sl
                             WHERE sl.entity_type = 'series' AND sl.entity_id = s.id AND sl.is_primary)
           ORDER BY coalesce(n.n, 0) DESC, s.id"""
    ).fetchall()
    for sid, title, title_rom, author in rows:
        base = _first(title_rom, title) or f"series-{str(sid)[:8]}"
        yield sid, base, [slugify(_rom(author, None))]


def assign(conn: psycopg.Connection, verbose: bool = True) -> dict[str, int]:
    """Give every work / person / publisher without a primary slug one. Returns counts added."""
    conn.execute(open_sql())
    conn.commit()
    # Fail fast instead of queueing behind somebody's lock.
    conn.execute("SET lock_timeout = '5s'")
    conn.commit()
    added: dict[str, int] = {}
    for etype, rows in (("work", _work_rows), ("person", _person_rows), ("publisher", _publisher_rows),
                        ("series", _series_rows)):
        taken = {r[0] for r in conn.execute("SELECT slug FROM catalog.slug WHERE entity_type = %s", (etype,))}
        out: list[tuple[str, str, object]] = []
        for eid, base, suffixes in rows(conn):
            slug = _assign(taken, base, suffixes)
            taken.add(slug)
            out.append((etype, slug, eid))
        conn.rollback()  # end the read transaction before writing
        with conn.transaction(), conn.cursor() as cur:
            cur.execute("CREATE TEMP TABLE _slug_in (entity_type text, slug text, entity_id uuid) ON COMMIT DROP")
            with cur.copy("COPY _slug_in (entity_type, slug, entity_id) FROM STDIN") as cp:
                for row in out:
                    cp.write_row(row)
            # A concurrent run may have taken a slug meanwhile: skip those rows (next run retries).
            cur.execute(
                """INSERT INTO catalog.slug (entity_type, slug, entity_id, is_primary)
                   SELECT entity_type, slug, entity_id, true FROM _slug_in ON CONFLICT DO NOTHING"""
            )
            added[etype] = cur.rowcount
        if verbose:
            print(f"slugs: {etype:9} +{added[etype]:,}")
    conn.execute("RESET lock_timeout")
    conn.commit()
    return added


def open_sql() -> str:
    from .db import SQL_DIR

    return (SQL_DIR / "003_slugs.sql").read_text(encoding="utf-8")


def resolve(conn: psycopg.Connection, etype: str, slug: str):
    """Slug → current entity id (following merges), or None."""
    row = conn.execute(
        """SELECT coalesce(r.new_id, s.entity_id) FROM catalog.slug s
           LEFT JOIN catalog.redirect r ON r.old_id = s.entity_id
           WHERE s.entity_type = %s AND s.slug = %s""",
        (etype, slug),
    ).fetchone()
    return row[0] if row else None
