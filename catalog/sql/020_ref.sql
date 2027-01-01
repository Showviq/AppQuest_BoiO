-- Boi-O reference registry (docs/catalog/reference.md): what outside sources and checked readers say
-- about people, works and awards, one claim per row with its source and a verbatim quote. Internal only: never
-- shipped in a snapshot, never read by the app. Independent of builds: keyed by its own ids and outside ids, so a
-- rebuild of catalog.* never breaks it. `verify` compares the catalog with it.

CREATE SCHEMA IF NOT EXISTS ref;

-- A citable document: one Wikidata item, one Wikipedia revision, one award list, one AI run, one staff check.
-- origin = who curated the text (wikidata, wikipedia_bn, wikipedia_en, wikisource, nanl, openlibrary, rokomari,
-- publisher, book, staff, ai). Claims from two origins agreeing count as corroborated; `grp` ties origins that copy
-- each other (wikimedia), so confirmed needs two groups.
CREATE TABLE IF NOT EXISTS ref.source (
    id          text PRIMARY KEY,               -- 'wd:Q7241', 'bnwiki:রবীন্দ্রনাথ ঠাকুর@8812345', 'award:enwiki:…@rev'
    origin      text NOT NULL,
    grp         text NOT NULL,                  -- wikimedia | registry | library | trade | publisher | staff | ai
    title       text,
    url         text,
    licence     text,
    revision    text,
    retrieved   date,
    raw_source  text,                           -- raw.record (source, source_id) it was read from, when it was
    raw_id      text,
    added_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ref.entity (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    kind        text NOT NULL CHECK (kind IN ('person', 'work', 'award', 'publisher', 'series')),
    label_bn    text,                           -- convenience labels for reading; the facts are claims
    label_en    text,
    retired_at  timestamptz,                    -- merged or wrong: kept, never deleted
    merged_into uuid REFERENCES ref.entity(id),
    added_by    text NOT NULL,
    added_at    timestamptz NOT NULL DEFAULT now()
);

-- Outside ids. Stable schemes (wikidata, ol, viaf, isni) are unique; catalog_* ids are this build's ids and are
-- re-linked by `ref link` in close_session.sh (through a stable scheme), so they are not unique.
CREATE TABLE IF NOT EXISTS ref.external (
    entity_id   uuid NOT NULL REFERENCES ref.entity(id),
    scheme      text NOT NULL,
    value       text NOT NULL,
    added_by    text NOT NULL,
    added_at    timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (entity_id, scheme, value)
);
-- author_title: a work with no outside id, keyed by its registry author and title key (ref authorship)
DROP INDEX IF EXISTS ref.external_stable;
CREATE UNIQUE INDEX external_stable ON ref.external (scheme, value)
    WHERE scheme IN ('wikidata', 'ol', 'viaf', 'isni', 'author_title');
CREATE INDEX IF NOT EXISTS external_value ON ref.external (scheme, value);

-- One fact from one source. prop is from ref.prop; value is jsonb (a year, a name, an entity id). quote is the
-- source's own words that state it (checked literally present in the stored text when the text is stored);
-- structured sources (Wikidata) give the property path instead (locator 'P569').
CREATE TABLE IF NOT EXISTS ref.claim (
    id          bigserial PRIMARY KEY,
    entity_id   uuid NOT NULL REFERENCES ref.entity(id),
    prop        text NOT NULL,
    value       jsonb NOT NULL,
    source_id   text NOT NULL REFERENCES ref.source(id),
    locator     text,
    quote       text,
    tag         text NOT NULL,                  -- run that wrote it: 'seed:awards', 'extract:bnwiki-1', 'staff:…'
    added_at    timestamptz NOT NULL DEFAULT now(),
    revoked_at  timestamptz,                    -- revoke by tag; never deleted
    UNIQUE (entity_id, prop, value, source_id)
);
CREATE INDEX IF NOT EXISTS claim_entity ON ref.claim (entity_id, prop) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS claim_tag ON ref.claim (tag);

-- Properties: single = one true value (born_year), else a set (alt names, awards, works).
CREATE TABLE IF NOT EXISTS ref.prop (
    prop        text PRIMARY KEY,
    applies_to  text NOT NULL,
    single      boolean NOT NULL,
    note        text
);
INSERT INTO ref.prop (prop, applies_to, single, note) VALUES
    ('name_bn',        'person', false, 'a Bangla spelling of the name'),
    ('name_en',        'person', false, 'an English spelling of the name'),
    ('alias',          'person', false, 'another name the source lists: a spelling, nickname or title (কবিগুরু)'),
    ('pen_name',       'person', false, 'a pen name (Wikidata P742, "ছদ্মনাম")'),
    ('born_year',      'person', true,  'Gregorian year of birth'),
    ('died_year',      'person', true,  'Gregorian year of death'),
    ('living',         'person', true,  'false when a death is stated'),
    ('occupation',     'person', false, 'Wikidata occupation QID'),
    ('award',          'person', false, '{"award": <ref entity id>, "year": int}'),
    ('notable_work',   'person', false, '{"title": text, "work": <ref entity id or null>}'),
    ('title_bn',       'work',   false, 'a Bangla title'),
    ('title_en',       'work',   false, 'an English title'),
    ('author',         'work',   false, 'ref person entity id'),
    ('first_pub_year', 'work',   true,  'year of first publication'),
    ('orig_language',  'work',   true,  'ISO 639-1 code of the language it was written in'),
    ('name',           'award',  false, 'name of the award')
ON CONFLICT (prop) DO UPDATE SET applies_to = EXCLUDED.applies_to, single = EXCLUDED.single, note = EXCLUDED.note;

-- Status of each (entity, prop, value):
--   disputed     a single-valued prop with another live value from any source
--   confirmed    two source groups agree (e.g. Wikidata + the national library)
--   corroborated two origins agree inside one group (Wikidata + Bangla Wikipedia's text)
--   single       one origin
DROP VIEW IF EXISTS ref.claim_status;
CREATE VIEW ref.claim_status AS
WITH agg AS (
    SELECT c.entity_id, c.prop, c.value,
           count(DISTINCT s.origin) AS origins, count(DISTINCT s.grp) AS groups,
           array_agg(DISTINCT s.origin ORDER BY s.origin) AS origin_list
    FROM ref.claim c JOIN ref.source s ON s.id = c.source_id
    WHERE c.revoked_at IS NULL
    GROUP BY 1, 2, 3
), counted AS (
    SELECT agg.*, count(*) OVER (PARTITION BY entity_id, prop) AS n_values FROM agg
)
SELECT x.entity_id, x.prop, x.value, x.origins, x.groups, x.origin_list,
       CASE WHEN p.single AND x.n_values > 1 THEN 'disputed'
            WHEN x.groups >= 2 THEN 'confirmed'
            WHEN x.origins >= 2 THEN 'corroborated'
            ELSE 'single' END AS status
FROM counted x JOIN ref.prop p ON p.prop = x.prop;

-- Our own books (docs/catalog/reference.md "Books"): one row per catalog work that two or more independent source groups know, the
-- value we stand by for each fact, and who says so. Rebuilt whole by `ref books` from the clean layer; the AI and
-- staff checks (ref.book_check) are kept across rebuilds. Catalog work ids are stable (redirects are followed).
CREATE TABLE IF NOT EXISTS ref.book (
    work_id     uuid PRIMARY KEY,
    title       text NOT NULL,
    grade       text NOT NULL CHECK (grade IN ('confirmed', 'partial', 'disputed')),
    groups      text[] NOT NULL,                -- source groups that hold a record of it
    filled      int NOT NULL,                   -- how many of the wanted facts we have (richness), of `wanted`
    wanted      int NOT NULL,
    popularity  real,
    seen        text NOT NULL,                  -- hash of title, authors, translators and original title shown to readers
    built_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ref.book_fact (
    work_id     uuid NOT NULL REFERENCES ref.book(work_id) ON DELETE CASCADE,
    prop        text NOT NULL,                  -- title_bn title_en author translator editor orig_title orig_language first_year genre about edition
    value       jsonb NOT NULL,
    status      text NOT NULL CHECK (status IN ('confirmed', 'single', 'disputed', 'unsourced')),
    groups      text[] NOT NULL,
    said        jsonb NOT NULL,                 -- [{source, id, words}]: the record and its own words
    PRIMARY KEY (work_id, prop, value)
);
-- One reader's look at one book. A book is verified when its grade is confirmed and the latest round has two
-- readers who each found nothing wrong, or one staff check. Never deleted; revoked by tag.
CREATE TABLE IF NOT EXISTS ref.book_check (
    id          bigserial PRIMARY KEY,
    work_id     uuid NOT NULL,
    reader      text NOT NULL,                  -- 'ai:<round>:a' | 'ai:<round>:b' | 'staff:<name>'
    seen        text NOT NULL,                  -- hash of the facts shown: a check says nothing about later facts
    verdict     text NOT NULL CHECK (verdict IN ('ok', 'wrong', 'unknown')),
    issues      jsonb NOT NULL DEFAULT '[]',    -- [{prop, problem, should_be}]
    tag         text NOT NULL,
    checked_at  timestamptz NOT NULL DEFAULT now(),
    revoked_at  timestamptz,
    UNIQUE (work_id, reader, seen)
);
CREATE INDEX IF NOT EXISTS book_check_work ON ref.book_check (work_id) WHERE revoked_at IS NULL;
-- The books we stand by: graded confirmed, and their latest facts checked by two readers who both found nothing
-- wrong, or by staff. A check made on other facts (seen) does not count.
CREATE OR REPLACE VIEW ref.book_verified AS
SELECT b.work_id, b.title, b.filled, b.wanted, b.popularity
FROM ref.book b JOIN ref.book_check c ON c.work_id = b.work_id AND c.seen = b.seen AND c.revoked_at IS NULL
WHERE b.grade = 'confirmed'
GROUP BY b.work_id
HAVING bool_and(c.verdict = 'ok') AND (count(DISTINCT c.reader) >= 2 OR bool_or(c.reader LIKE 'staff:%'));
