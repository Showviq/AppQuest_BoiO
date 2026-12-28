-- When two catalog pages become one, readers' rows follow; when that turns out wrong, they go back (D-120).
-- One mover for every table that holds a catalog id, in place of seven functions that forgot what they did.
-- The catalog says what is one now (catalog.redirect); ops.reconcile_catalog_ids() makes the readers' rows agree with it,
-- in both directions. Run it after every catalog change; running it twice changes nothing.

CREATE TABLE ops.id_move (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  entity_type text NOT NULL,
  old_id      uuid NOT NULL,
  new_id      uuid NOT NULL,
  tbl         text NOT NULL,
  col         text NOT NULL,
  what        text NOT NULL CHECK (what IN ('moved', 'dropped', 'changed')),
  key         jsonb NOT NULL,          -- the row's own key without the catalog id
  before      jsonb,                   -- dropped: the whole row; changed: the fields as they were
  at          timestamptz NOT NULL DEFAULT now(),
  back_at     timestamptz
);
CREATE INDEX id_move_live ON ops.id_move (old_id) WHERE back_at IS NULL;

-- Which columns hold catalog ids, and what happens when the reader has a row under both ids.
CREATE TABLE ops.id_ref (
  n           int PRIMARY KEY,         -- the order they move in; back in reverse
  tbl         text NOT NULL,
  col         text NOT NULL,
  entity_type text NOT NULL,
  typed       boolean NOT NULL DEFAULT false,    -- the table has an entity_type column
  both_there  text CHECK (both_there IN ('newer', 'stays', 'leave', 'drop'))
);
INSERT INTO ops.id_ref (n, tbl, col, entity_type, typed, both_there) VALUES
  (1, 'library.entry', 'work_id', 'work', false, 'newer'),
  (2, 'social.shelf_item', 'work_id', 'work', false, 'stays'),
  (3, 'library.log', 'work_id', 'work', false, NULL),
  (4, 'library.reading_session', 'work_id', 'work', false, NULL),
  (5, 'library.note', 'work_id', 'work', false, NULL),
  (6, 'library.highlight', 'work_id', 'work', false, NULL),
  (7, 'social.activity', 'work_id', 'work', false, NULL),
  (8, 'social.shelf', 'cover_work_id', 'work', false, NULL),
  (9, 'community.author_post', 'work_id', 'work', false, NULL),
  (10, 'community.thread_book', 'work_id', 'work', false, 'stays'),
  (11, 'community.group_read', 'work_id', 'work', false, NULL),
  (12, 'community.group_vote', 'work_id', 'work', false, 'stays'),       -- before the suggestion it hangs on
  (13, 'community.group_suggestion', 'work_id', 'work', false, 'stays'),
  (14, 'library.book_character_in', 'entity_id', 'work', true, 'stays'),
  (15, 'library.book_character_in', 'entity_id', 'series', true, 'stays'),
  (16, 'library.series_heart', 'series_id', 'series', false, 'stays'),
  (17, 'library.series_review', 'series_id', 'series', false, NULL),
  (18, 'social.entity_follow', 'entity_id', 'person', true, 'stays'),
  (19, 'social.entity_follow', 'entity_id', 'publisher', true, 'stays'),
  (20, 'social.entity_follow', 'entity_id', 'series', true, 'stays'),
  (21, 'community.author_post', 'person_id', 'person', false, NULL),
  (22, 'community.story', 'person_id', 'person', false, NULL),
  (23, 'billing.tip', 'person_id', 'person', false, NULL),
  (24, 'community.author_post', 'publisher_id', 'publisher', false, NULL),
  (25, 'community.publisher_editor', 'publisher_id', 'publisher', false, 'stays'),
  (26, 'community.publisher_invite', 'publisher_id', 'publisher', false, 'drop'),
  (27, 'community.publisher_page', 'publisher_id', 'publisher', false, 'leave'),
  (28, 'library.entry', 'edition_id', 'edition', false, NULL),
  (29, 'library.log', 'edition_id', 'edition', false, NULL);

-- The columns that name a row of `tbl` apart from `col`.
CREATE FUNCTION ops.row_key(tbl text, col text) RETURNS text[] LANGUAGE sql STABLE AS $$
  SELECT coalesce(array_agg(a.attname::text ORDER BY a.attnum), '{}') FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey)
  WHERE i.indrelid = tbl::regclass AND i.indisprimary AND a.attname <> col
$$;

-- Every reader's row from one id to another, each step written down.
CREATE FUNCTION ops.move_id(kind text, old uuid, new uuid) RETURNS int LANGUAGE plpgsql AS $$
DECLARE
  r record;
  n int := 0;
  k int;
  keys text[];
  same text;      -- "the same row under the other id"
  mine text;
  said text;
  noted constant text := 'INSERT INTO ops.id_move (entity_type, old_id, new_id, tbl, col, what, key, before) SELECT $3, $1, $2, %L, %L, %L, %s, %s FROM x';
BEGIN
  -- Reviewed under both ids: the newer review is the review, the other becomes an earlier one.
  IF kind = 'work' THEN
    WITH both_ AS (SELECT id, row_number() OVER (PARTITION BY user_id ORDER BY created_at DESC, id DESC) AS nth FROM library.log
                   WHERE work_id IN (old, new) AND review IS NOT NULL AND deleted_at IS NULL AND NOT is_earlier),
         x AS (UPDATE library.log l SET is_earlier = true FROM both_ b WHERE b.id = l.id AND b.nth > 1 RETURNING l.id)
    INSERT INTO ops.id_move (entity_type, old_id, new_id, tbl, col, what, key, before)
      SELECT kind, old, new, 'library.log', 'work_id', 'changed', jsonb_build_object('id', id), '{"is_earlier": false}' FROM x;
  ELSIF kind = 'series' THEN
    WITH both_ AS (SELECT id, row_number() OVER (PARTITION BY user_id ORDER BY updated_at DESC, id DESC) AS nth FROM library.series_review
                   WHERE series_id IN (old, new) AND deleted_at IS NULL),
         x AS (UPDATE library.series_review l SET deleted_at = now() FROM both_ b WHERE b.id = l.id AND b.nth > 1 RETURNING l.id)
    INSERT INTO ops.id_move (entity_type, old_id, new_id, tbl, col, what, key, before)
      SELECT kind, old, new, 'library.series_review', 'series_id', 'changed', jsonb_build_object('id', id), '{"deleted_at": null}' FROM x;
  END IF;

  FOR r IN SELECT * FROM ops.id_ref WHERE entity_type = kind ORDER BY ops.id_ref.n LOOP
    keys := ops.row_key(r.tbl, r.col);
    mine := (SELECT string_agg(format('%L, x.%I', c, c), ', ') FROM unnest(keys) c);
    mine := 'jsonb_build_object(' || mine || ')';
    same := (SELECT coalesce(string_agg(format('o.%I = t.%I', c, c), ' AND '), 'true') FROM unnest(keys) c);
    said := format('t.%I = $1', r.col) || CASE WHEN r.typed THEN ' AND t.entity_type = $3' ELSE '' END;
    -- a vote goes with its suggestion (foreign key), unless the other book is already suggested
    IF r.tbl = 'community.group_vote' THEN
      said := said || ' AND EXISTS (SELECT 1 FROM community.group_suggestion s WHERE s.group_id = t.group_id AND s.work_id = $2)';
    END IF;
    IF r.both_there = 'newer' THEN
      EXECUTE format('WITH x AS (DELETE FROM %s t USING %s o WHERE %s AND o.%I = $2 AND %s AND o.updated_at >= t.updated_at RETURNING t.*) ' || noted,
                     r.tbl, r.tbl, said, r.col, same, r.tbl, r.col, 'dropped', mine, 'to_jsonb(x)') USING old, new, kind;
      EXECUTE format('WITH x AS (DELETE FROM %s t USING %s o WHERE t.%I = $2 AND o.%I = $1 AND %s RETURNING t.*) ' || noted,
                     r.tbl, r.tbl, r.col, r.col, same, r.tbl, r.col, 'dropped', mine, 'to_jsonb(x)') USING old, new, kind;
    ELSIF r.both_there = 'stays' THEN
      EXECUTE format('WITH x AS (DELETE FROM %s t USING %s o WHERE %s AND o.%I = $2 AND %s RETURNING t.*) ' || noted,
                     r.tbl, r.tbl, said, r.col, same, r.tbl, r.col, 'dropped', mine, 'to_jsonb(x)') USING old, new, kind;
    ELSIF r.both_there = 'drop' THEN
      EXECUTE format('WITH x AS (DELETE FROM %s t WHERE %s RETURNING t.*) ' || noted, r.tbl, said, r.tbl, r.col, 'dropped', mine, 'to_jsonb(x)') USING old, new, kind;
    ELSIF r.both_there = 'leave' THEN
      said := said || format(' AND NOT EXISTS (SELECT 1 FROM %s o WHERE o.%I = $2 AND %s)', r.tbl, r.col, same);
    END IF;
    EXECUTE format('WITH x AS (UPDATE %s t SET %I = $2 WHERE %s RETURNING t.*) ' || noted, r.tbl, r.col, said, r.tbl, r.col, 'moved', mine, 'NULL::jsonb') USING old, new, kind;
    GET DIAGNOSTICS k = ROW_COUNT;
    n := n + k;
  END LOOP;
  RETURN n;
END $$;

-- What moved from these ids goes back, last step first, so every step finds the rows where it left them. What the reader did to a row since stays in it; what they deleted stays deleted.
CREATE FUNCTION ops.move_back(ids uuid[]) RETURNS int LANGUAGE plpgsql AS $$
DECLARE
  m record;
  n int := 0;
  k int;
  spot text;
  was jsonb;
BEGIN
  FOR m IN SELECT * FROM ops.id_move WHERE old_id = ANY(ids) AND back_at IS NULL ORDER BY id DESC LOOP
    spot := (SELECT coalesce(string_agg(format('t.%I::text = $1->>%L', c, c), ' AND '), 'true') FROM jsonb_object_keys(m.key) c);
    BEGIN
      IF m.what = 'moved' THEN
        EXECUTE format('UPDATE %s t SET %I = $2 WHERE %s AND t.%I = $3', m.tbl, m.col, spot, m.col) USING m.key, m.old_id, m.new_id;
        GET DIAGNOSTICS k = ROW_COUNT;
        n := n + k;
      ELSIF m.what = 'changed' THEN
        EXECUTE format('UPDATE %s t SET %s WHERE %s', m.tbl,
                       (SELECT string_agg(format('%I = (jsonb_populate_record(NULL::%s, $2)).%I', c, m.tbl, c), ', ') FROM jsonb_object_keys(m.before) c), spot) USING m.key, m.before;
      ELSE
        was := m.before;
        IF m.tbl = 'library.entry' AND EXISTS (SELECT 1 FROM library.entry e WHERE e.user_id::text = was->>'user_id' AND e.favourite_pos::text = was->>'favourite_pos') THEN
          was := was || '{"favourite_pos": null}';       -- another book has the place now
        END IF;
        EXECUTE format('INSERT INTO %s SELECT (jsonb_populate_record(NULL::%s, $1)).* ON CONFLICT DO NOTHING', m.tbl, m.tbl) USING was;
        GET DIAGNOSTICS k = ROW_COUNT;
        n := n + k;
      END IF;
    EXCEPTION WHEN unique_violation OR foreign_key_violation THEN
      NULL;       -- the reader has something newer in that place: theirs stays
    END;
    UPDATE ops.id_move SET back_at = now() WHERE id = m.id;
  END LOOP;
  RETURN n;
END $$;

CREATE OR REPLACE FUNCTION ops.reconcile_catalog_ids() RETURNS int LANGUAGE plpgsql AS $$
DECLARE
  n int := 0;
  r record;
BEGIN
  -- Moved because two pages were one, which they are no longer (or one is now part of a third). Everything joined to them,
  -- directly or through others, steps back too; what is still one is joined again below.
  WITH RECURSIVE off AS (
         SELECT DISTINCT m.old_id, m.new_id FROM ops.id_move m
         LEFT JOIN catalog.redirect a ON a.old_id = m.old_id LEFT JOIN catalog.redirect b ON b.old_id = m.new_id
         WHERE m.back_at IS NULL AND a.new_id IS DISTINCT FROM coalesce(b.new_id, m.new_id)
           AND (a.new_id IS NOT NULL
                OR EXISTS (SELECT 1 FROM catalog.work x WHERE x.id = m.old_id) OR EXISTS (SELECT 1 FROM catalog.person x WHERE x.id = m.old_id)
                OR EXISTS (SELECT 1 FROM catalog.publisher x WHERE x.id = m.old_id) OR EXISTS (SELECT 1 FROM catalog.series x WHERE x.id = m.old_id)
                OR EXISTS (SELECT 1 FROM catalog.edition x WHERE x.id = m.old_id))),
       live AS (SELECT DISTINCT old_id, new_id FROM ops.id_move WHERE back_at IS NULL),
       chain(id) AS (SELECT unnest(ARRAY[old_id, new_id]) FROM off
                     UNION SELECT unnest(ARRAY[l.old_id, l.new_id]) FROM chain c JOIN live l ON c.id IN (l.old_id, l.new_id))
  SELECT ops.move_back(array_agg(id)) INTO n FROM chain;
  n := coalesce(n, 0);

  CREATE TEMP TABLE IF NOT EXISTS _held (id uuid, kind text) ON COMMIT DROP;
  TRUNCATE _held;
  FOR r IN SELECT * FROM ops.id_ref LOOP
    EXECUTE format('INSERT INTO _held SELECT DISTINCT t.%I, %L FROM %s t WHERE t.%I IS NOT NULL %s', r.col, r.entity_type, r.tbl, r.col,
                   CASE WHEN r.typed THEN format('AND t.entity_type = %L', r.entity_type) ELSE '' END);
  END LOOP;
  FOR r IN SELECT DISTINCT d.entity_type, d.old_id, d.new_id FROM catalog.redirect d JOIN _held h ON h.id = d.old_id AND h.kind = d.entity_type ORDER BY d.old_id LOOP
    n := n + ops.move_id(r.entity_type, r.old_id, r.new_id);
  END LOOP;

  -- A page split in two: a reader who named their edition goes where that edition is now.
  UPDATE library.entry e SET work_id = c.now FROM (SELECT c.id, coalesce(d.new_id, c.work_id) AS now FROM catalog.edition c
                                                  LEFT JOIN catalog.redirect d ON d.old_id = c.work_id) c
   WHERE c.id = e.edition_id AND c.now <> e.work_id
     AND NOT EXISTS (SELECT 1 FROM library.entry o WHERE o.user_id = e.user_id AND o.work_id = c.now);
  UPDATE library.log l SET work_id = c.now FROM (SELECT c.id, coalesce(d.new_id, c.work_id) AS now FROM catalog.edition c
                                                LEFT JOIN catalog.redirect d ON d.old_id = c.work_id) c
   WHERE c.id = l.edition_id AND c.now <> l.work_id
     AND NOT EXISTS (SELECT 1 FROM library.log o WHERE o.user_id = l.user_id AND o.work_id = c.now AND o.id <> l.id);

  PERFORM library.recount_work_stats();
  RETURN n;
END $$;

DROP FUNCTION ops.reconcile_work_ids(), ops.reconcile_series_ids(), ops.reconcile_community_ids(), ops.reconcile_group_ids(),
              ops.reconcile_publisher_ids(), ops.reconcile_publisher_pages(), ops.reconcile_character_ids();
