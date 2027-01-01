"""Reference search query against serving.book_search (the app will run the same SQL)."""
from __future__ import annotations

from .text import isbn13

# Ranking: exact title match first (normalized, romanized, or space/spelling-insensitive
# title_key; NULL counts as no match), then, for queries of 2+ words, titles that have every
# word (as a word start, spelling folds as catalog.series_fold), then text score with a small boost for registry-verified works (VERIFIED_BOOST
# is far below the gap between exact and non-exact, so it only breaks near-ties), then popularity.
# Visibility (docs/catalog/types.md): listed works always; unlisted ones only on an exact match; hidden never.
# An ISBN scan finds everything but hidden works. The app (src/server/catalog/db.ts listWorks)
# also puts the members of a series the query names right after the exact matches, and finds typo
# candidates through serving.search_word / book_search.fuzzy_words instead of the `<%` scan below (docs/catalog/types.md "Search").
SEARCH_SQL = """
WITH q AS (SELECT catalog.norm(%(q)s) AS n, catalog.title_key(%(q)s) AS k,
                  coalesce(regexp_split_to_array(catalog.series_fold(%(q)s), ' '), '{}') AS w),
hits AS (
  SELECT b.*,
         coalesce(b.title_norm = q.n OR b.rom_norm = q.n OR b.title_key = q.k OR (b.title <> b.built_title AND catalog.title_key(b.title) = q.k), false) AS exact,
         coalesce(cardinality(q.w) > 1 AND (SELECT bool_and(h.t LIKE '%% ' || x || '%%') FROM unnest(q.w) x,
                  (SELECT ' ' || catalog.series_fold(concat_ws(' ', b.title_norm, b.rom_norm)) AS t) h), false) AS all_words,
         greatest(similarity(b.title_norm, q.n),
                  similarity(coalesce(b.rom_norm, ''), q.n),
                  similarity(b.title_key, q.k),
                  0.9 * word_similarity(q.n, coalesce(b.author_norm, '')),
                  0.6 * word_similarity(q.n, b.search_text))          AS score
  FROM serving.book_search b, q
  WHERE q.n <%% b.search_text            -- trigram word match (typos, Banglish)
     OR b.search_text LIKE '%%' || q.n || '%%'
     OR b.title_compact LIKE '%%' || q.k || '%%'   -- spaces ignored: পথেরপাঁচালী
)
SELECT work_id, title, title_rom, authors, year, publisher_bn, publisher_en, edition_count, cover_url,
       verified, round(score::numeric, 3) AS score
FROM hits
WHERE visibility = 'listed' OR (visibility = 'unlisted' AND exact)
ORDER BY exact DESC, all_words DESC, score + CASE WHEN verified THEN 0.03 ELSE 0 END DESC, popularity DESC
LIMIT %(limit)s
"""

ISBN_SQL = """
SELECT b.work_id, b.title, b.title_rom, b.authors, b.year, b.publisher_bn, b.publisher_en,
       b.edition_count, b.cover_url, b.verified, 1.0 AS score
FROM serving.book_search b WHERE b.isbns @> ARRAY[%(isbn)s] AND b.visibility <> 'hidden'
ORDER BY b.verified DESC, b.popularity DESC
"""


def search(conn, q: str, limit: int = 10) -> list[dict]:
    isbn = isbn13(q)
    if isbn:
        cur = conn.execute(ISBN_SQL, {"isbn": isbn})
    else:
        conn.execute("SET pg_trgm.word_similarity_threshold = 0.5")
        cur = conn.execute(SEARCH_SQL, {"q": q, "limit": limit})
    cols = [d.name for d in cur.description]
    return [dict(zip(cols, r)) for r in cur.fetchall()]


def refresh_phon(conn) -> int:
    """serving.search_phon: the phonetic key (text.title_phon_keys, main key) of every word of
    serving.search_word, so a Latin query word finds its Bangla and other Latin spellings by sound
    (jafar = জাফর = zafar; app: src/server/catalog/db.ts listWorks, phon.ts). Keys of 3+ letters only."""
    from .text import title_phon_keys
    if conn.execute("SELECT to_regclass('serving.search_word') IS NOT NULL AND to_regclass('serving.search_phon') IS NOT NULL").fetchone()[0] is not True:
        return 0
    words = [w for (w,) in conn.execute("SELECT w FROM serving.search_word")]
    rows = []
    for w in words:
        k = title_phon_keys(w, 3)
        if k:
            rows.append((w, k[0]))
    conn.execute("TRUNCATE serving.search_phon")
    with conn.cursor() as cur, cur.copy("COPY serving.search_phon (w, key) FROM STDIN") as cp:
        for r in rows:
            cp.write_row(r)
    conn.commit()
    conn.execute("ANALYZE serving.search_phon")
    conn.commit()
    return len(rows)


def refresh_serving(conn) -> None:
    """REFRESH serving.book_search without blocking readers (needs its unique index on work_id,
    002_serving.sql). A never-populated view cannot be refreshed concurrently: plain refresh then."""
    populated = conn.execute(
        "SELECT ispopulated FROM pg_matviews WHERE schemaname = 'serving' AND matviewname = 'book_search'").fetchone()
    conn.commit()
    conn.execute("SET max_parallel_workers_per_gather = 0")  # the container's small /dev/shm
    conn.execute("SET jit = off")   # it compiles for longer than it saves here
    conn.execute("SET work_mem = '64MB'")   # one query at a time: its sorts stay in memory
    conn.execute("REFRESH MATERIALIZED VIEW " + ("CONCURRENTLY " if populated and populated[0] else "")
                 + "serving.book_search")
    conn.commit()
    sw = conn.execute("SELECT ispopulated FROM pg_matviews WHERE schemaname = 'serving' AND matviewname = 'search_word'").fetchone()
    if sw:   # the fuzzy-search dictionary (002_serving.sql), after book_search
        conn.commit()
        conn.execute("REFRESH MATERIALIZED VIEW " + ("CONCURRENTLY " if sw[0] else "") + "serving.search_word")
        conn.commit()
        refresh_phon(conn)   # the words' phonetic keys (serving.search_phon)
    conn.execute("ANALYZE serving.book_search")
    for s in ("max_parallel_workers_per_gather", "jit", "work_mem"):
        conn.execute(f"RESET {s}")
    conn.commit()
