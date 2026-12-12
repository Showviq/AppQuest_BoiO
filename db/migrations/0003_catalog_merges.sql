-- Catalog merges (docs/08 §3.2, §8): app rows hold catalog work ids without a foreign key, and a
-- catalog load may merge a work into another (catalog.redirect). These functions move app rows to
-- the surviving id and rebuild the per-book counters. Run after every snapshot load:
--   SELECT ops.reconcile_catalog_ids();
-- Writes already store the surviving id (src/server/reader/library.ts canonicalWork).

-- Rebuild library.work_stats from the rows themselves (merges, and the nightly drift check).
CREATE FUNCTION library.recount_work_stats() RETURNS int LANGUAGE plpgsql AS $$
DECLARE n int;
BEGIN
  DELETE FROM library.work_stats;
  INSERT INTO library.work_stats (work_id, rating_count, rating_sum, rating_hist, reading_now, read_count, want_count, not_finished_count, review_count)
  SELECT w.work_id,
         coalesce(e.rating_count, 0), coalesce(e.rating_sum, 0), coalesce(e.hist, '{0,0,0,0,0,0,0,0,0,0}'),
         coalesce(e.reading_now, 0), coalesce(e.read_count, 0), coalesce(e.want_count, 0), coalesce(e.nf_count, 0),
         coalesce(l.reviews, 0)
  FROM (SELECT work_id FROM library.entry UNION SELECT work_id FROM library.log WHERE review IS NOT NULL AND deleted_at IS NULL) w
  LEFT JOIN (
    SELECT work_id,
           count(rating)::int AS rating_count, coalesce(sum(rating), 0) AS rating_sum,
           ARRAY(SELECT count(*) FILTER (WHERE x.rating = i)::int FROM library.entry x, generate_series(1, 10) i
                 WHERE x.work_id = e0.work_id GROUP BY i ORDER BY i) AS hist,
           count(*) FILTER (WHERE status = 'reading')::int AS reading_now,
           count(*) FILTER (WHERE status = 'read')::int AS read_count,
           count(*) FILTER (WHERE status = 'want')::int AS want_count,
           count(*) FILTER (WHERE status = 'not_finished')::int AS nf_count
    FROM library.entry e0 GROUP BY work_id
  ) e USING (work_id)
  LEFT JOIN (
    SELECT work_id, count(*)::int AS reviews FROM library.log WHERE review IS NOT NULL AND deleted_at IS NULL GROUP BY work_id
  ) l USING (work_id);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

-- Move every app row from a merged work id to the surviving one. A reader with rows on both keeps
-- the newer entry; a shelf keeps the book once. Returns the number of rows moved.
CREATE FUNCTION ops.reconcile_catalog_ids() RETURNS int LANGUAGE plpgsql AS $$
DECLARE
  n int := 0;
  k int;
BEGIN
  CREATE TEMP TABLE _redir ON COMMIT DROP AS
    SELECT old_id, new_id FROM catalog.redirect WHERE entity_type = 'work';

  DELETE FROM library.entry e USING _redir d, library.entry keep
   WHERE e.work_id = d.old_id AND keep.user_id = e.user_id AND keep.work_id = d.new_id
     AND keep.updated_at >= e.updated_at;
  DELETE FROM library.entry keep USING _redir d, library.entry e
   WHERE e.work_id = d.old_id AND keep.user_id = e.user_id AND keep.work_id = d.new_id;
  UPDATE library.entry e SET work_id = d.new_id FROM _redir d WHERE e.work_id = d.old_id;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;

  DELETE FROM social.shelf_item s USING _redir d, social.shelf_item keep
   WHERE s.work_id = d.old_id AND keep.shelf_id = s.shelf_id AND keep.work_id = d.new_id;
  UPDATE social.shelf_item s SET work_id = d.new_id FROM _redir d WHERE s.work_id = d.old_id;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;

  UPDATE library.log t SET work_id = d.new_id FROM _redir d WHERE t.work_id = d.old_id;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  UPDATE library.reading_session t SET work_id = d.new_id FROM _redir d WHERE t.work_id = d.old_id;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  UPDATE library.note t SET work_id = d.new_id FROM _redir d WHERE t.work_id = d.old_id;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  UPDATE social.activity t SET work_id = d.new_id FROM _redir d WHERE t.work_id = d.old_id;
  UPDATE social.shelf t SET cover_work_id = d.new_id FROM _redir d WHERE t.cover_work_id = d.old_id;

  PERFORM library.recount_work_stats();
  RETURN n;
END $$;
