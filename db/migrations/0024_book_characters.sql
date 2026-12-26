-- Everyone else worth remembering in a well-known book or series: a name, a line, and where they are (D-107).
-- The leads with a page of their own stay in src/lib/characters.ts. The rows come from db/characters/*.tsv
-- (npm run db:characters); hearts are in library.character_heart, under the same id.
CREATE TABLE library.book_character (
  id       text PRIMARY KEY CHECK (id ~ '^[a-z0-9-]{2,40}$'),
  bn       text NOT NULL CHECK (length(bn) BETWEEN 1 AND 60),
  en       text NOT NULL CHECK (length(en) BETWEEN 1 AND 60),
  aka      text NOT NULL DEFAULT '',
  line_bn  text NOT NULL CHECK (length(line_bn) <= 100),
  line_en  text NOT NULL CHECK (length(line_en) <= 110),
  source   text NOT NULL,
  -- What search reads: |name|name|…, so a name's start can be asked for. Without the invisible joiners (ফগর‍্যা…).
  names    text GENERATED ALWAYS AS (lower(translate('|' || bn || '|' || en || '|' || aka || '|', U&'\200C\200D', ''))) STORED
);
CREATE INDEX book_character_names ON library.book_character USING gin (names gin_trgm_ops);

-- A work or a series of the catalog; ids have no foreign key there (0003).
CREATE TABLE library.book_character_in (
  entity_type  text NOT NULL CHECK (entity_type IN ('work', 'series')),
  entity_id    uuid NOT NULL,
  character_id text NOT NULL REFERENCES library.book_character ON DELETE CASCADE,
  pos          smallint NOT NULL,
  PRIMARY KEY (entity_type, entity_id, character_id)
);
CREATE INDEX book_character_in_character ON library.book_character_in (character_id);

-- After the catalog merges two records, follow them to the one that stays.
CREATE FUNCTION ops.reconcile_character_ids() RETURNS int LANGUAGE plpgsql AS $$
DECLARE n int;
BEGIN
  INSERT INTO library.book_character_in (entity_type, entity_id, character_id, pos)
    SELECT i.entity_type, d.new_id, i.character_id, i.pos FROM library.book_character_in i
    JOIN catalog.redirect d ON d.entity_type = i.entity_type AND d.old_id = i.entity_id ON CONFLICT DO NOTHING;
  DELETE FROM library.book_character_in i USING catalog.redirect d WHERE d.entity_type = i.entity_type AND d.old_id = i.entity_id;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

-- 0021 put the books' step under the name of the whole chain, so a merge no longer moved series hearts,
-- posts, groups and publisher pages. The books' step gets its own name back, and the chain is whole again.
DROP FUNCTION ops.reconcile_work_ids();
ALTER FUNCTION ops.reconcile_catalog_ids() RENAME TO reconcile_work_ids;
CREATE FUNCTION ops.reconcile_catalog_ids() RETURNS int LANGUAGE sql AS $$
  SELECT ops.reconcile_work_ids() + ops.reconcile_series_ids() + ops.reconcile_community_ids() + ops.reconcile_group_ids()
       + ops.reconcile_publisher_ids() + ops.reconcile_publisher_pages() + ops.reconcile_character_ids()
$$;
