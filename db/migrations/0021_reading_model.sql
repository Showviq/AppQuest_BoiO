-- The reading model (D-092, docs/14-reading-model.md). library.log is one reading of a book: under way,
-- finished or stopped. It may carry the reader's review; a reader has one review per book.
--  * entry.read_before: read at least once before what `status` says now (re-reading, or on the
--    Reading list again). Such a book still counts as read.
--  * log.is_earlier: a review from before "one review per book", kept with its hearts and comments.
--  * finished_on is the day the reading ended (also when stopped); NULL = not known or still open.

ALTER TABLE library.entry ADD COLUMN read_before boolean NOT NULL DEFAULT false;
ALTER TABLE library.log
  ADD COLUMN state text NOT NULL DEFAULT 'finished' CHECK (state IN ('reading', 'finished', 'stopped')),
  ADD COLUMN started_on date,
  ADD COLUMN stopped_page int CHECK (stopped_page BETWEEN 0 AND 100000),
  ADD COLUMN is_earlier boolean NOT NULL DEFAULT false;

UPDATE library.log l SET is_earlier = true
 WHERE l.review IS NOT NULL AND l.deleted_at IS NULL AND EXISTS (
   SELECT 1 FROM library.log n WHERE n.user_id = l.user_id AND n.work_id = l.work_id AND n.review IS NOT NULL
     AND n.deleted_at IS NULL AND (n.created_at, n.id) > (l.created_at, l.id));
CREATE UNIQUE INDEX log_one_review ON library.log (user_id, work_id)
  WHERE review IS NOT NULL AND deleted_at IS NULL AND NOT is_earlier;
CREATE INDEX log_user_work ON library.log (user_id, work_id) WHERE deleted_at IS NULL;

-- One rating per book: the one on the book page, which the averages already count.
UPDATE library.log l SET rating = e.rating FROM library.entry e
 WHERE e.user_id = l.user_id AND e.work_id = l.work_id AND l.deleted_at IS NULL AND NOT l.is_earlier
   AND l.rating IS DISTINCT FROM e.rating;
UPDATE library.entry e SET read_before = true
 WHERE e.status IN ('want', 'reading') AND EXISTS (
   SELECT 1 FROM library.log l WHERE l.user_id = e.user_id AND l.work_id = e.work_id AND l.deleted_at IS NULL);

-- Counters: a book read before counts as read whatever its status is now.
CREATE OR REPLACE FUNCTION library.entry_counters() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.work_id = NEW.work_id
     AND OLD.rating IS NOT DISTINCT FROM NEW.rating
     AND OLD.status IS NOT DISTINCT FROM NEW.status
     AND OLD.read_before = NEW.read_before THEN
    RETURN NULL;
  END IF;
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    PERFORM library.bump_work(OLD.work_id, OLD.rating, OLD.status, -1);
    IF OLD.read_before AND OLD.status IS DISTINCT FROM 'read' THEN
      UPDATE library.work_stats SET read_count = read_count - 1 WHERE work_id = OLD.work_id;
    END IF;
    IF OLD.status = 'read' OR OLD.read_before THEN
      UPDATE library.user_stats SET books_read = books_read - 1 WHERE user_id = OLD.user_id;
    END IF;
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    PERFORM library.bump_work(NEW.work_id, NEW.rating, NEW.status, 1);
    IF NEW.read_before AND NEW.status IS DISTINCT FROM 'read' THEN
      UPDATE library.work_stats SET read_count = read_count + 1 WHERE work_id = NEW.work_id;
    END IF;
    IF NEW.status = 'read' OR NEW.read_before THEN
      INSERT INTO library.user_stats (user_id, books_read) VALUES (NEW.user_id, 1)
      ON CONFLICT (user_id) DO UPDATE SET books_read = library.user_stats.books_read + 1;
    END IF;
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION library.recount_work_stats() RETURNS int LANGUAGE plpgsql AS $$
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
           count(*) FILTER (WHERE status = 'read' OR read_before)::int AS read_count,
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

-- Merged books: as in 0006, with one review per reader left on the surviving id.
CREATE OR REPLACE FUNCTION ops.reconcile_catalog_ids() RETURNS int LANGUAGE plpgsql AS $$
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

  -- Reviewed under both ids: the newer review is the review, the other becomes an earlier one.
  UPDATE library.log l SET is_earlier = true
   WHERE l.review IS NOT NULL AND l.deleted_at IS NULL AND NOT l.is_earlier
     AND (l.work_id IN (SELECT old_id FROM _redir) OR l.work_id IN (SELECT new_id FROM _redir))
     AND EXISTS (
       SELECT 1 FROM library.log n
        WHERE n.user_id = l.user_id AND n.id <> l.id AND n.review IS NOT NULL AND n.deleted_at IS NULL AND NOT n.is_earlier
          AND coalesce((SELECT new_id FROM _redir WHERE old_id = n.work_id LIMIT 1), n.work_id)
            = coalesce((SELECT new_id FROM _redir WHERE old_id = l.work_id LIMIT 1), l.work_id)
          AND (n.created_at, n.id) > (l.created_at, l.id));
  UPDATE library.log t SET work_id = d.new_id FROM _redir d WHERE t.work_id = d.old_id;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  UPDATE library.reading_session t SET work_id = d.new_id FROM _redir d WHERE t.work_id = d.old_id;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  UPDATE library.note t SET work_id = d.new_id FROM _redir d WHERE t.work_id = d.old_id;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  UPDATE library.highlight t SET work_id = d.new_id FROM _redir d WHERE t.work_id = d.old_id;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  UPDATE social.activity t SET work_id = d.new_id FROM _redir d WHERE t.work_id = d.old_id;
  UPDATE social.shelf t SET cover_work_id = d.new_id FROM _redir d WHERE t.cover_work_id = d.old_id;

  PERFORM library.recount_work_stats();
  RETURN n;
END $$;
