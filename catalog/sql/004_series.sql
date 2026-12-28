-- Collections, volumes and series (docs/07-catalog-plan.md part B; rules in catalog/RULES.md).
-- Filled by build (boio_catalog/series.py) from titles, Bangla Wikipedia series lists and Wikidata;
-- `python -m boio_catalog series` recomputes them on the live catalog. All rebuilt each build;
-- series ids are stable through catalog.key_map (entity_type 'series'), slugs in catalog.slug
-- (entity_type 'series').

-- single | collection (সমগ্র, রচনাবলী, অমনিবাস, ভলিউম of an omnibus series, box set …) |
-- part (one volume of a single continuous work: শ্রীকান্ত ১ম পর্ব; a volume of a set of distinct
-- books, স্বরবিতান ১২, is single in its series). Overridable (catalog.override field 'kind').
ALTER TABLE catalog.work ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'single';

-- catalog.work_relation kinds added here:
--   'contains'  work_id = the collection, related_work_id = a work inside it, detail = position (1, 2 …)
--   'part_of'   work_id = the part, related_work_id = the whole work, detail = position text ("১ম পর্ব")

CREATE TABLE IF NOT EXISTS catalog.series (
  id        uuid PRIMARY KEY,
  title     text NOT NULL,                       -- display name (original script)
  title_rom text,
  source    text NOT NULL DEFAULT 'title'        -- wikipedia | title | wikidata | manual
);
-- Search keys (series.py; RULES.md "Series search"). names: every spelling of the name (title,
-- title_rom, configured aliases, Latin spellings from member titles, the name without "সিরিজ"),
-- folded by catalog.series_fold; phon: their phonetic keys (text.title_phon_keys, 4+ letters).
ALTER TABLE catalog.series ADD COLUMN IF NOT EXISTS names text[];
ALTER TABLE catalog.series ADD COLUMN IF NOT EXISTS phon text[];
-- names joined by spaces: what name search matches (substring or trigram word similarity),
-- stored so the query needs no per-row function call
ALTER TABLE catalog.series ADD COLUMN IF NOT EXISTS search text;

-- catalog.norm plus title_key's spelling folds, spaces kept (word boundaries matter for "query
-- starts with the series name"): ী=ি ূ=ু ঈ=ই ঊ=উ ঙ=ং ৎ=ত ণ=ন ষ=স=শ; nukta, chandrabindu, visarga
-- dropped. The app folds the query with the same function.
CREATE OR REPLACE FUNCTION catalog.series_fold(t text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT AS $$
  SELECT nullif(translate(replace(catalog.norm(t), U&'\09BC', ''), 'ীূঈঊঙৎণষসঁঃ', 'িুইউংতনশশ'), '')
$$;

-- Name search (src/server/catalog/db.ts searchSeries): trigram on the stored names, and on the
-- name and its romanization (builds before series.search).
CREATE INDEX IF NOT EXISTS series_search_trgm ON catalog.series USING gin (search public.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS series_title_trgm ON catalog.series
  USING gin (catalog.norm(title) public.gin_trgm_ops, catalog.norm(title_rom) public.gin_trgm_ops);

-- kind 'magazine' (magazines.py): who publishes it, since when, how often
ALTER TABLE catalog.series ADD COLUMN IF NOT EXISTS about jsonb;

CREATE TABLE IF NOT EXISTS catalog.series_entry (
  series_id     uuid NOT NULL,
  work_id       uuid NOT NULL,
  position      text,                            -- as shown: '3', '১০১–১০২', 'ভলিউম ১২', '১ম পর্ব'
  sort_key      numeric,                         -- order inside the series (books and collections apart)
  is_collection boolean NOT NULL DEFAULT false,  -- listed separately on the series page
  source        text NOT NULL DEFAULT 'title',
  PRIMARY KEY (series_id, work_id)
);
CREATE INDEX IF NOT EXISTS series_entry_work ON catalog.series_entry (work_id);

-- What a collection holds, in order, as its source lists it. contained_work_id is set only when
-- the title (catalog.title_key) and an author match exactly one work; otherwise the item is shown
-- as plain text (and ambiguous matches go to review_queue 'contains_link').
CREATE TABLE IF NOT EXISTS catalog.work_content (
  work_id           uuid NOT NULL,               -- the collection
  position          int  NOT NULL,
  title             text NOT NULL,
  author            text,
  contained_work_id uuid,
  source            text NOT NULL,               -- wikipedia | wikisource | openlibrary | owner | manual (decision `holds`)
  PRIMARY KEY (work_id, position)
);
CREATE INDEX IF NOT EXISTS work_content_contained ON catalog.work_content (contained_work_id);

-- "Contained in": the reverse of work_relation 'contains'.
CREATE OR REPLACE VIEW catalog.work_contained_in AS
SELECT related_work_id AS work_id, work_id AS collection_id, detail AS position
FROM catalog.work_relation WHERE kind = 'contains';

-- How a series is laid out (sets.series_kind): story | set | parts | list.
ALTER TABLE catalog.series ADD COLUMN IF NOT EXISTS kind text;
-- Which publisher's set a volume is in, when two publishers number their own (volume 5 of one is not
-- volume 5 of the other); set_tag: a second arrangement by the same publisher ("কালানুক্রমিক").
ALTER TABLE catalog.series_entry ADD COLUMN IF NOT EXISTS set_publisher_id uuid;
ALTER TABLE catalog.series_entry ADD COLUMN IF NOT EXISTS set_tag text;

-- Volumes sold together ("রবীন্দ্র-রচনাবলি (১-৩০খণ্ড)"): no catalog entry (RULES.md "Sets of volumes").
-- The row sends the old page, and a scan of the set's ISBN, to the series.
CREATE TABLE IF NOT EXISTS catalog.set_bundle (
  work_id   uuid PRIMARY KEY,        -- the id the work had, or would have
  series_id uuid,                    -- null: no volume of it is in the catalog
  title     text NOT NULL,
  first_vol int,
  last_vol  int,                     -- null: "all volumes"
  isbns     text[] NOT NULL DEFAULT '{}'
);
ALTER TABLE catalog.set_bundle ADD COLUMN IF NOT EXISTS top_vol int;   -- the highest volume any title of this name and author has
CREATE INDEX IF NOT EXISTS set_bundle_isbn ON catalog.set_bundle USING gin (isbns);
