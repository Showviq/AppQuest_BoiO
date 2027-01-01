-- Serving layer: safe to DROP and recreate at any time (it only reads catalog.*).

DROP MATERIALIZED VIEW IF EXISTS serving.search_word;
DROP MATERIALIZED VIEW IF EXISTS serving.book_search;
DROP VIEW IF EXISTS serving.work_backed;
DROP VIEW IF EXISTS serving.work_author;
DROP VIEW IF EXISTS serving.work_translation;

-- Who is the author of a work? Editions disagree: one edition of পথের পাঁচালী credits its
-- editor (আনিসুজ্জামান) as author. Per work, each person credited as author is counted by
-- editions; a person is a MAIN author unless they are credited on a strict minority of the
-- work's author-credited editions while the top-credited person has a strict majority.
-- Minority "authors" are contributors (shown as editors by the app). Real co-authors are
-- credited together on most editions, so they stay main authors.
-- rank: main authors first, then by edition count, then credit position. The app's work page
-- (src/server/catalog/db.ts getWork) reads this view too.
-- The shown title and names (025_shown_titles.sql, titles.py) are read below: the tables must exist first.
CREATE TABLE IF NOT EXISTS catalog.title_shown (work_id uuid PRIMARY KEY, built text NOT NULL, title text NOT NULL, title_rom text, why text NOT NULL, kind text);
CREATE TABLE IF NOT EXISTS catalog.person_script (person_id uuid PRIMARY KEY);

CREATE VIEW serving.work_author AS
WITH c AS (
  SELECT e.work_id, c.person_id, count(DISTINCT e.id) AS editions, min(c.position) AS pos
  FROM catalog.edition e
  JOIN catalog.contribution c ON c.edition_id = e.id AND c.role = 'author'
  GROUP BY e.work_id, c.person_id
), t AS (
  SELECT e.work_id, count(DISTINCT e.id) AS total
  FROM catalog.edition e
  JOIN catalog.contribution c ON c.edition_id = e.id AND c.role = 'author'
  GROUP BY e.work_id
), m AS (
  SELECT c.*, t.total,
         NOT (c.editions * 2 < t.total AND max(c.editions) OVER (PARTITION BY c.work_id) * 2 > t.total) AS main
  FROM c JOIN t USING (work_id)
)
SELECT work_id, person_id, editions, total, main,
       row_number() OVER (PARTITION BY work_id ORDER BY main DESC, editions DESC, pos, person_id)::int AS rank
FROM m;

-- Translations of a work, Goodreads-style: one work across languages, its editions grouped by
-- (language, translators) = one "translation"; reprints of a translation are its editions.
-- One row per (work_id, lang, translator_ids):
--   lang             edition language (ISO 639-1: bn, en …; 'und' when unknown)
--   translator_ids   uuid[] sorted ('{}' = no translator credited)
--   translators      display names, credit order ("" when none)
--   edition_count    editions in this group; edition_ids newest first
--   first_year / last_year   publication years seen
--   title            most common edition title in the group
--   is_original      no translator AND lang = catalog.work.orig_lang (the untranslated text);
--                    no translator in another language = translator unknown (is_original false)
--   position         display order: original first, then Bangla, then most editions
-- Filter by work_id (the view is computed per work; edition_work index).
-- Backed works (docs/catalog/taking-in.md "Backed"): a second source vouches for the work. The one
-- definition: book_search.backed reads it, and a work not in it gets no page (a person's
-- visibility wins). Any language counts the same.
--   an edition in the ISBN registry (NANL) or Open Library; 2+ editions; a Wikidata item for the
--   work or a main author; an edition from a claimed publisher (catalog.publisher.verified).
-- TODO(verified-works registry): a registry record backs a work too.
-- A known translator or publisher vouches too (user, 2026-12-22), for a book whose credits read right and that is
-- no exam guide, textbook or magazine: docs/catalog/taking-in.md "Backed by a known translator or publisher".
CREATE VIEW serving.work_backed AS
WITH base AS MATERIALIZED (
SELECT DISTINCT e.work_id
FROM catalog.edition e
JOIN catalog.identifier i ON i.entity_type = 'edition' AND i.entity_id = e.id AND i.scheme IN ('nanl', 'ol_edition')
UNION
SELECT e.work_id FROM catalog.edition e   -- 2+ editions; a purok-only one is our own record, not a second source
WHERE NOT EXISTS (SELECT 1 FROM catalog.identifier i WHERE i.entity_type = 'edition' AND i.entity_id = e.id AND i.scheme = 'purok')
GROUP BY e.work_id HAVING count(*) >= 2
UNION
SELECT entity_id FROM catalog.identifier WHERE entity_type = 'work' AND scheme = 'wikidata'
UNION
SELECT wa.work_id FROM serving.work_author wa JOIN catalog.person p ON p.id = wa.person_id
WHERE wa.main AND p.wikidata_qid IS NOT NULL
UNION
SELECT e.work_id FROM catalog.edition e JOIN catalog.publisher pb ON pb.id = e.publisher_id WHERE pb.verified
), known_pub AS (   -- 200+ listed works that the reasons above vouch for: never counts the works it brings in
  SELECT p.id FROM catalog.publisher p
  JOIN catalog.edition e ON e.publisher_id = p.id
  JOIN base b ON b.work_id = e.work_id
  JOIN catalog.work w ON w.id = e.work_id AND w.visibility = 'listed'
  WHERE p.kind IN ('trade', 'institution') AND p.country IN ('BD', 'IN') AND p.visibility = 'listed'
    AND coalesce(p.name_en, '') || ' ' || coalesce(p.name_bn, '') !~*
      ('createspace|independently|notion ?press|partridge|lulu|blurb'       -- self-publishing services
       || '|excel publishing|বাংলামেড|একাডেমিক প্রেস')                          -- mostly exam guides and textbooks
  GROUP BY p.id HAVING count(DISTINCT e.work_id) >= 200
), known_tr AS (
  SELECT c.edition_id FROM catalog.contribution c JOIN catalog.person p ON p.id = c.person_id
  WHERE c.role = 'translator' AND p.wikidata_qid IS NOT NULL
), cand AS (
  SELECT e.work_id AS id, e.id AS edition_id FROM catalog.edition e
  WHERE e.publisher_id IN (SELECT id FROM known_pub) OR e.id IN (SELECT edition_id FROM known_tr)
  EXCEPT SELECT e.work_id, e.id FROM catalog.edition e JOIN base b ON b.work_id = e.work_id
), fact AS (   -- credits and categories in one pass: joining two groups made the planner loop over them
  SELECT x.id, count(*) FILTER (WHERE x.role = 'author') AS authors, count(*) FILTER (WHERE x.role = 'editor') AS editors,
         count(*) FILTER (WHERE x.role = 'translator') AS translators,
         count(x.person_id) - count(DISTINCT x.person_id) AS twice,
         coalesce(bool_or(x.subject ~* 'translat(ed|ion)'), false) AS translation,
         coalesce(bool_or(x.subject ~* '^Department of|Engineering|^Computer Science|Medicine|Medical|Sticker|^Diary and|Notebook|Magazine|Journal\M'), false) AS course
  FROM (SELECT k.id, c.role, c.person_id, NULL::text AS subject
        FROM cand k JOIN catalog.contribution c ON c.edition_id = k.edition_id
        UNION ALL
        SELECT s.work_id, NULL, NULL, s.subject FROM catalog.subject s WHERE s.work_id IN (SELECT id FROM cand)) x
  GROUP BY x.id
)
SELECT work_id FROM base
UNION   -- purok: added on evidence of its own (D-075); outside base, so it never makes a publisher known
SELECT e.work_id FROM catalog.edition e
JOIN catalog.identifier i ON i.entity_type = 'edition' AND i.entity_id = e.id AND i.scheme = 'purok'
JOIN catalog.work w ON w.id = e.work_id AND w.kind_hint IS DISTINCT FROM 'periodical'   -- an issue stands or falls with its magazine
UNION
SELECT w.id FROM catalog.work w JOIN fact f ON f.id = w.id
WHERE w.visibility = 'listed' AND w.kind_hint IS NULL
  AND f.twice = 0 AND f.authors <= 4 AND (f.authors > 0 OR f.editors > 0)   -- nobody in two roles, somebody named
  AND NOT (f.translation AND f.translators = 0)                             -- a translation that names no translator
  AND NOT f.course;

CREATE VIEW serving.work_translation AS
WITH et AS (
  SELECT e.id, e.work_id, coalesce(e.lang, 'und') AS lang, e.pub_year, e.title,
         coalesce(t.ids, '{}') AS translator_ids, coalesce(t.names, '') AS translators
  FROM catalog.edition e
  LEFT JOIN LATERAL (
    SELECT array_agg(c.person_id ORDER BY c.person_id) AS ids,
           string_agg(coalesce(p.name_bn, p.name_rom), ', ' ORDER BY c.position) AS names
    FROM catalog.contribution c JOIN catalog.person p ON p.id = c.person_id
    WHERE c.edition_id = e.id AND c.role = 'translator'
  ) t ON true
), g AS (
  SELECT et.work_id, et.lang, et.translator_ids,
         min(et.translators)                                         AS translators,
         count(*)::int                                               AS edition_count,
         array_agg(et.id ORDER BY et.pub_year DESC NULLS LAST, et.id) AS edition_ids,
         min(et.pub_year)                                            AS first_year,
         max(et.pub_year)                                            AS last_year,
         mode() WITHIN GROUP (ORDER BY et.title)                     AS title,
         (cardinality(et.translator_ids) = 0 AND et.lang = w.orig_lang) AS is_original
  FROM et JOIN catalog.work w ON w.id = et.work_id
  GROUP BY et.work_id, et.lang, et.translator_ids, w.orig_lang
)
SELECT g.*,
       row_number() OVER (PARTITION BY g.work_id
                          ORDER BY g.is_original DESC, (g.lang = 'bn') DESC, g.edition_count DESC,
                                   g.first_year NULLS LAST, g.translators)::int AS position
FROM g;

CREATE MATERIALIZED VIEW serving.book_search AS
WITH wa AS MATERIALIZED (SELECT * FROM serving.work_author),
isb AS (   -- every ISBN that should find this work when scanned: own, alternate, contested
  SELECT e.work_id, array_agg(DISTINCT x.isbn) AS isbns
  FROM catalog.edition e
  JOIN LATERAL (
    SELECT e.isbn13 AS isbn WHERE e.isbn13 IS NOT NULL
    UNION ALL
    SELECT i.value FROM catalog.identifier i
    WHERE i.entity_type = 'edition' AND i.entity_id = e.id AND i.scheme IN ('isbn13_alt', 'isbn_claimed')
  ) x ON true
  GROUP BY e.work_id
), ed AS (
  SELECT e.work_id,
         count(*)                                           AS edition_count,
         -- year, publisher and popularity are the printed book's where there is one, not an ebook's or audiobook's (D-115)
         coalesce(min(e.pub_year) FILTER (WHERE p.printed), min(e.pub_year)) AS min_year,
         max(e.pages)                                       AS pages,
         mode() WITHIN GROUP (ORDER BY e.lang)              AS lang,
         coalesce(mode() WITHIN GROUP (ORDER BY e.publisher_id) FILTER (WHERE p.printed),
                  mode() WITHIN GROUP (ORDER BY e.publisher_id)) AS publisher_id,
         string_agg(DISTINCT e.title, ' ')                  AS edition_titles,
         string_agg(DISTINCT e.title_rom, ' ')              AS edition_titles_rom,
         max((e.extra->>'isbn_registered')::date)           AS registered,
         -- a publisher counted once: a store listing one book several times adds nothing
         greatest(count(DISTINCT coalesce(e.publisher_id::text, e.id::text)) FILTER (WHERE p.printed), 1) AS publisher_count
  FROM catalog.edition e
  CROSS JOIN LATERAL (SELECT e.format IS DISTINCT FROM 'ebook' AND e.format IS DISTINCT FROM 'audiobook' AS printed) p
  GROUP BY e.work_id
), ver AS (     -- works with at least one edition in the national ISBN registry (NANL)
  SELECT DISTINCT e.work_id
  FROM catalog.edition e
  JOIN catalog.identifier i ON i.entity_type = 'edition' AND i.entity_id = e.id AND i.scheme = 'nanl'
), wd AS (      -- works with a Wikidata item
  SELECT DISTINCT entity_id AS work_id FROM catalog.identifier WHERE entity_type = 'work' AND scheme = 'wikidata'
), aqid AS (    -- works whose main author has a Wikidata item
  SELECT DISTINCT wa.work_id
  FROM wa JOIN catalog.person p ON p.id = wa.person_id
  WHERE wa.main AND p.wikidata_qid IS NOT NULL
), ta AS (    -- translated authors: 2+ of their Bangla editions credit a translator, and at least 30% do
  SELECT x.person_id
  FROM catalog.edition e JOIN catalog.contribution x ON x.edition_id = e.id AND x.role = 'author'
  CROSS JOIN LATERAL (SELECT EXISTS (SELECT 1 FROM catalog.contribution t
                                     WHERE t.edition_id = e.id AND t.role = 'translator') AS tr) t
  WHERE e.lang = 'bn'
  GROUP BY x.person_id
  HAVING count(DISTINCT e.id) FILTER (WHERE t.tr) >= 2 AND count(DISTINCT e.id) FILTER (WHERE t.tr) * 10 >= count(DISTINCT e.id) * 3
), tr AS (    -- D-058 "Translated": a Bangla edition of a book first written in another language (docs/catalog/types.md)
  SELECT w.id AS work_id
  FROM catalog.work w
  WHERE EXISTS (SELECT 1 FROM catalog.edition e WHERE e.work_id = w.id AND e.lang = 'bn')
    AND NOT EXISTS (SELECT 1 FROM catalog.subject s WHERE s.work_id = w.id AND s.subject ~* 'tafseer')
    AND (
      -- the original language is known and is not Bangla
      (w.orig_lang IS NOT NULL AND w.orig_lang NOT IN ('bn', 'und', 'mul'))
      -- a category saying it was translated into Bangla (not out of it: "Translations into Arabic", "from Bengali");
      -- this outranks a recorded Bangla original, which the build infers from Bangla editions without a translator
      OR EXISTS (SELECT 1 FROM catalog.subject s WHERE s.work_id = w.id AND s.subject ~* 'translat'
                 AND s.subject !~* 'translations? into (?!bengali|bangla)|translations? from bengali|^translators$')
      -- original unknown: a translator on a Bangla edition of a translated author's book, and no Bangla-original category
      OR (w.orig_lang IS NULL
          AND EXISTS (SELECT 1 FROM catalog.edition e JOIN catalog.contribution x ON x.edition_id = e.id AND x.role = 'translator'
                      WHERE e.work_id = w.id AND e.lang = 'bn')
          AND NOT EXISTS (SELECT 1 FROM catalog.subject s WHERE s.work_id = w.id
                          AND s.subject ~* '\m(bangla|bengali)\M' AND s.subject !~* 'translat')
          AND EXISTS (SELECT 1 FROM wa JOIN ta ON ta.person_id = wa.person_id WHERE wa.work_id = w.id AND wa.main))
    )
), lt AS (    -- authors with a Bangla translation whose original we do not know: it may be any of their books
  SELECT DISTINCT wa.person_id
  FROM wa JOIN catalog.work w ON w.id = wa.work_id
  WHERE wa.main AND w.title ~ '[ঀ-৿]' AND w.orig_lang IS DISTINCT FROM 'bn'
    AND (w.orig_title IS NULL OR w.orig_title ~ '[ঀ-৿]')
), nb AS (    -- D-095 "No Bangla edition found": a foreign book we hold in no Bangla edition (docs/catalog/taking-in.md)
  SELECT w.id AS work_id
  FROM catalog.work w
  WHERE w.visibility = 'listed' AND w.orig_lang NOT IN ('bn', 'und', 'mul') AND w.title !~ '[ঀ-৿]'
    AND NOT EXISTS (SELECT 1 FROM catalog.edition e WHERE e.work_id = w.id AND (e.lang = 'bn' OR e.title ~ '[ঀ-৿]'))
    AND NOT EXISTS (SELECT 1 FROM wa JOIN lt ON lt.person_id = wa.person_id WHERE wa.work_id = w.id AND wa.main)
), wg AS (    -- genres added to a work and categories taken off it (catalog.work_genre), merges followed
  SELECT DISTINCT coalesce(r.new_id, g.work_id) AS work_id, g.action, g.subject
  FROM catalog.work_genre g LEFT JOIN catalog.redirect r ON r.old_id = g.work_id
  WHERE g.revoked_at IS NULL
), sub AS (   -- raw subjects, plus derived Boi-O markers (lib/genres.ts mark, GENRE_MARK)
  SELECT work_id, array_agg(DISTINCT subject ORDER BY subject) AS subjects
  FROM (SELECT s.work_id, s.subject FROM catalog.subject s
        WHERE NOT EXISTS (SELECT 1 FROM wg WHERE wg.work_id = s.work_id AND wg.action = 'drop' AND wg.subject = s.subject)
        UNION ALL SELECT work_id, 'Boi-O: translated into Bangla' FROM tr
        UNION ALL SELECT work_id, 'Boi-O: no Bangla edition found' FROM nb
        UNION ALL SELECT work_id, subject FROM wg WHERE action = 'add') x
  GROUP BY work_id
), au AS (    -- main authors, most-credited first (serving.work_author)
  SELECT wa.work_id,
         array_agg(p.id ORDER BY wa.rank)                                  AS author_ids,
         string_agg(CASE WHEN ps.person_id IS NULL THEN coalesce(p.name_bn, p.name_rom) ELSE coalesce(p.name_rom, p.name_bn) END, ', ' ORDER BY wa.rank) AS authors,
         string_agg(coalesce(p.name_rom, p.name_bn), ', ' ORDER BY wa.rank) AS authors_en,
         string_agg(concat_ws(' ', p.name_bn, p.name_rom), ' ' ORDER BY wa.rank) AS author_text
  FROM wa
  JOIN catalog.person p ON p.id = wa.person_id
  LEFT JOIN catalog.person_script ps ON ps.person_id = p.id
  WHERE wa.main
  GROUP BY wa.work_id
), co AS (    -- minority "authors" (usually editors credited as author on one edition)
  SELECT wa.work_id,
         string_agg(coalesce(p.name_bn, p.name_rom), ', ' ORDER BY wa.rank) AS contributors,
         string_agg(concat_ws(' ', p.name_bn, p.name_rom), ' ' ORDER BY wa.rank) AS contributor_text
  FROM wa
  JOIN catalog.person p ON p.id = wa.person_id
  WHERE NOT wa.main
  GROUP BY wa.work_id
), pal AS (
  SELECT wa.work_id, string_agg(DISTINCT a.text, ' ') AS alias_text
  FROM wa
  JOIN catalog.alias a ON a.entity_type = 'person' AND a.entity_id = wa.person_id
  WHERE wa.main
  GROUP BY wa.work_id
), wal AS (
  SELECT entity_id AS work_id, string_agg(text, ' ') AS alias_text
  FROM catalog.alias WHERE entity_type = 'work' GROUP BY entity_id
), wl AS (
  -- The edition language a work shows (D-034; editions are also translations), from ALL its
  -- editions as on the book page: 1 Bangla text, 2 the original language, 3 any other.
  SELECT e.work_id, min(CASE WHEN e.lang = 'bn' THEN 1 WHEN e.lang = w.orig_lang THEN 2 ELSE 3 END) AS lr
  FROM catalog.edition e JOIN catalog.work w ON w.id = e.work_id
  GROUP BY e.work_id
), cvl AS (
  -- Covered editions in that language, with their data level (1 = cover and ISBN, 2 = cover only,
  -- 3 = an ebook's or audiobook's, shown only when no printed edition has one).
  -- A work whose shown language has no cover gets the generated cover, not another language's.
  -- The URL is our stored copy's key when there is one (D-061); only an Open Library cover shows without one.
  -- One volume of a one-book work (D-122, extra.volume) comes after a complete edition, the earliest volume first.
  -- rk: a Rokomari cover (watermarked); any other cover is preferred, per edition and per work (D-061).
  SELECT DISTINCT ON (e.id) e.work_id, e.id AS edition_id, coalesce(c.file, c.url) AS url,
         CASE WHEN e.format IN ('ebook', 'audiobook') THEN 3 WHEN e.extra->>'volume' IS NULL THEN CASE WHEN e.isbn13 IS NOT NULL THEN 1 ELSE 2 END
              ELSE 2.1 + (least(split_part(split_part(e.extra->>'volume', '/', 1), '-', 1)::int, 90) - 1) * 0.005 + CASE WHEN e.isbn13 IS NOT NULL THEN 0 ELSE 0.002 END END AS lvl, (c.source = 'rokomari') AS rk
  FROM catalog.edition e
  JOIN catalog.work w ON w.id = e.work_id
  JOIN wl ON wl.work_id = e.work_id
  JOIN catalog.cover c ON c.edition_id = e.id
  WHERE (CASE WHEN e.lang = 'bn' THEN 1 WHEN e.lang = w.orig_lang THEN 2 ELSE 3 END) = wl.lr
    AND (c.file IS NOT NULL OR c.source = 'openlibrary')
  ORDER BY e.id, c.source = 'rokomari', c.file IS NULL, c.source <> 'publisher', c.url
), cvb AS (
  SELECT work_id, min(lvl) AS lvl FROM cvl GROUP BY work_id
), cvr AS (
  -- within the best data level, Rokomari covers only when no edition there has another cover
  SELECT cvl.work_id, bool_and(cvl.rk) AS rk FROM cvl JOIN cvb ON cvb.work_id = cvl.work_id AND cvb.lvl = cvl.lvl
  GROUP BY cvl.work_id
), cv AS (
  -- The covers of the best level, in a fixed order; the app rotates among them daily (never by
  -- publisher, partner status or popularity). cover_url = the first, for old readers.
  SELECT cvl.work_id, (array_agg(cvl.url ORDER BY cvl.edition_id))[1] AS url, array_agg(cvl.url ORDER BY cvl.edition_id) AS urls
  FROM cvl JOIN cvb ON cvb.work_id = cvl.work_id AND cvb.lvl = cvl.lvl
          JOIN cvr ON cvr.work_id = cvl.work_id AND cvr.rk = cvl.rk
  GROUP BY cvl.work_id
)
SELECT w.id                                  AS work_id,
       coalesce(ts.title, w.title)            AS title,         -- what pages show (D-118); title_key is of the build's title
       CASE WHEN ts.work_id IS NULL THEN w.title_rom ELSE ts.title_rom END AS title_rom,
       w.title                                AS built_title,   -- what books are matched by
       ts.kind                                AS second_kind,   -- what title_rom is: spelling | translation | bangla, NULL unlabelled
       coalesce(w.first_year, ed.min_year)    AS year,
       ed.lang,
       CASE WHEN w.extra ? 'one_book' THEN (w.extra->'one_book'->>'pages')::int ELSE ed.pages END AS pages,    -- of the whole book, never of one volume
       ed.edition_count,
       (ver.work_id IS NOT NULL)              AS verified,
       ed.registered,
       sub.subjects,
       (w.description IS NOT NULL)            AS has_description,
       -- Catalog-only stand-in until reading data exists (docs/catalog/types.md "Popularity"): publishers
       -- that print the work, +3 if it has a Wikidata item, +1 if a main author has one. Being in
       -- the ISBN registry adds nothing: the registry is 2020 onwards, so it favoured new books.
       (ed.publisher_count + CASE WHEN wd.work_id IS NOT NULL THEN 3 ELSE 0 END
                           + CASE WHEN aqid.work_id IS NOT NULL THEN 1 ELSE 0 END)::numeric AS popularity,
       -- serving.work_backed; the build excludes unbacked works, so false only under an override
       (bk.work_id IS NOT NULL)               AS backed,
       isb.isbns,
       au.author_ids,
       au.authors,                            -- as the Bangla view shows them
       au.authors_en,
       co.contributors,
       pb.name_bn                             AS publisher_bn,
       pb.name_en                             AS publisher_en,
       cv.url                                 AS cover_url,
       cv.urls                                AS cover_urls,    -- rotate daily: lib/edition-rule.ts
       catalog.norm(concat_ws(' ',
         w.title, w.title_rom, ts.title, ts.title_rom, w.orig_title, w.subtitle, ed.edition_titles, ed.edition_titles_rom,
         au.author_text, pal.alias_text, co.contributor_text, wal.alias_text, pb.name_bn, pb.name_en)) AS search_text,
       catalog.norm(coalesce(ts.title, w.title))                                  AS title_norm,
       catalog.norm(CASE WHEN ts.work_id IS NULL THEN w.title_rom ELSE ts.title_rom END) AS rom_norm,
       catalog.norm(concat_ws(' ', au.author_text, pal.alias_text))               AS author_norm,
       -- The words of the title, English title and author names, spelling-folded as the app's FOLD_NORMED:
       -- search's typo candidates (src/server/catalog/db.ts listWorks) come from these via serving.search_word,
       -- not from a trigram scan of search_text (long texts: ~350 ms a query).
       array(SELECT DISTINCT x FROM unnest(regexp_split_to_array(translate(replace(
               catalog.norm(concat_ws(' ', w.title, w.title_rom, ts.title, ts.title_rom, au.author_text, pal.alias_text)), U&'\09BC', ''),
               'ীূঈঊঙৎণষসঁঃ', 'িুইউংতনশশ'), ' ')) x WHERE length(x) >= 2) AS fuzzy_words,
       -- space-insensitive title match: same definition as work grouping (catalog.title_key)
       catalog.title_key(w.title)                                                 AS title_key,
       catalog.title_key(concat_ws(' ', w.title, w.title_rom, ts.title, ts.title_rom, ed.edition_titles, ed.edition_titles_rom)) AS title_compact,
       w.orig_title,                          -- original-language title, when known (build._original)
       w.orig_lang,
       w.visibility,                          -- listed | unlisted | hidden (docs/catalog/types.md "Visibility")
       w.kind_hint,                           -- the book's type (001_schema.sql); NULL = book
       w.quiet,                               -- not in Discover
       -- separate works of several writers: on their pages under "Appears in" (docs/catalog/types.md "Anthologies")
       (w.together OR coalesce(cardinality(au.author_ids), 0) >= 4) AS anthology
FROM catalog.work w
JOIN ed       ON ed.work_id = w.id
LEFT JOIN catalog.title_shown ts ON ts.work_id = w.id AND ts.built = w.title
LEFT JOIN ver ON ver.work_id = w.id
LEFT JOIN serving.work_backed bk ON bk.work_id = w.id
LEFT JOIN wd  ON wd.work_id = w.id
LEFT JOIN aqid ON aqid.work_id = w.id
LEFT JOIN sub ON sub.work_id = w.id
LEFT JOIN isb ON isb.work_id = w.id
LEFT JOIN au  ON au.work_id = w.id
LEFT JOIN co  ON co.work_id = w.id
LEFT JOIN pal ON pal.work_id = w.id
LEFT JOIN wal ON wal.work_id = w.id
LEFT JOIN cv  ON cv.work_id = w.id
LEFT JOIN catalog.publisher pb ON pb.id = ed.publisher_id;

-- book_search_pk (unique) is required by REFRESH MATERIALIZED VIEW CONCURRENTLY.
CREATE UNIQUE INDEX book_search_pk     ON serving.book_search (work_id);
CREATE INDEX book_search_text_trgm     ON serving.book_search USING gin (search_text gin_trgm_ops);
CREATE INDEX book_search_title_trgm    ON serving.book_search USING gin (title_norm gin_trgm_ops);
CREATE INDEX book_search_title_eq      ON serving.book_search (title_norm);
CREATE INDEX book_search_rom_eq        ON serving.book_search (rom_norm);
CREATE INDEX book_search_key_eq        ON serving.book_search (title_key);
CREATE INDEX book_search_compact_trgm  ON serving.book_search USING gin (title_compact gin_trgm_ops);
CREATE INDEX book_search_isbns         ON serving.book_search USING gin (isbns);
CREATE INDEX book_search_authors       ON serving.book_search USING gin (author_ids);
CREATE INDEX book_search_subjects      ON serving.book_search USING gin (subjects);
CREATE INDEX book_search_fuzzy_words   ON serving.book_search USING gin (fuzzy_words);
-- /browse with no query (popular and newest; DISCOVERABLE in src/server/catalog/db.ts): an index in the list's own
-- order reads 21 rows instead of sorting every listed work (2.7 s on the 1 GB server, 2026-12-22).
CREATE INDEX book_search_popular ON serving.book_search
  ((authors IS NOT NULL) DESC, popularity DESC NULLS LAST, edition_count DESC, (cover_url IS NOT NULL) DESC, year DESC NULLS LAST)
  WHERE visibility = 'listed' AND kind_hint IS DISTINCT FROM 'reference' AND kind_hint IS DISTINCT FROM 'academic'
    AND kind_hint IS DISTINCT FROM 'scripture' AND NOT quiet AND backed;
CREATE INDEX book_search_newest ON serving.book_search (registered DESC NULLS LAST, year DESC NULLS LAST)
  WHERE visibility = 'listed' AND kind_hint IS DISTINCT FROM 'reference' AND kind_hint IS DISTINCT FROM 'academic'
    AND kind_hint IS DISTINCT FROM 'scripture' AND NOT quiet AND backed AND registered IS NOT NULL;

-- Every fuzzy word and how many works have it: a query word's close spellings are looked up here
-- (a 16 MB trigram index over short words), then works are found by fuzzy_words.
CREATE MATERIALIZED VIEW serving.search_word AS
SELECT x AS w, count(*)::int AS n FROM serving.book_search, unnest(fuzzy_words) x GROUP BY x;
CREATE UNIQUE INDEX search_word_pk   ON serving.search_word (w);
CREATE INDEX search_word_trgm        ON serving.search_word USING gin (w gin_trgm_ops);

-- The phonetic key of each of those words (search.refresh_phon, after each refresh): a Latin query word
-- finds the words that sound the same (jafar = জাফর = zafar), which trigrams miss.
DROP TABLE IF EXISTS serving.search_phon;
CREATE TABLE serving.search_phon (w text PRIMARY KEY, key text NOT NULL);
CREATE INDEX search_phon_key ON serving.search_phon (key);

-- The app's search query lives in src/server/catalog/db.ts (queryWorks); catalog/boio_catalog/search.py is the tools' own.

-- The edition rule's daily rotation (D-034, docs/catalog/editions.md "Which edition comes first"): 1-based index into n
-- tied items, from a key and today's date in Dhaka. The same for everyone on a given day, so the
-- book page (src/server/catalog/db.ts todaysEdition) and Discover covers agree.
CREATE OR REPLACE FUNCTION serving.daily_pick(key text, n int) RETURNS int
LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN n IS NULL OR n < 1 THEN NULL
              ELSE 1 + ((hashtext(key || ':' || to_char((now() AT TIME ZONE 'Asia/Dhaka')::date, 'YYYY-MM-DD')) % n) + n) % n END
$$;

-- Today's cover of a work: book_search.cover_urls (best-level editions' covers, by edition id).
CREATE OR REPLACE FUNCTION serving.daily_cover(w uuid, urls text[], fallback text) RETURNS text
LANGUAGE sql STABLE AS $$
  SELECT coalesce(urls[serving.daily_pick(w::text, cardinality(urls))], fallback)
$$;
