-- Reader lists that stay fast however many readers there are (D-112, docs/08 §5). Every list the app shows is a
-- page read from an index that already holds it in the order shown, so a page costs about the same with a
-- hundred reviews as with ten million. `npm run scale` checks that on a large made-up database.

-- ── Activity ───────────────────────────────────────────────────────────────
-- When a log belongs in Activity: a review on the day it was written; a book finished earlier and noted today
-- on the day it was finished; anything else never (NULL). Worked out once, when the row is written: an
-- expression inside ORDER BY can't use an index. Every step here is immutable, which a stored column needs
-- (timestamptz - interval is not, so the second is taken off before the time zone is applied).
ALTER TABLE library.log ADD COLUMN feed_at timestamptz GENERATED ALWAYS AS (
  CASE
    WHEN review IS NOT NULL THEN created_at
    WHEN state = 'finished' AND finished_on IS NOT NULL
      THEN least(created_at, ((finished_on + 1)::timestamp - interval '1 second') AT TIME ZONE 'Asia/Dhaka')
  END) STORED;
CREATE INDEX log_feed ON library.log (user_id, feed_at DESC, id DESC)
  WHERE feed_at IS NOT NULL AND deleted_at IS NULL AND hidden_at IS NULL;
CREATE INDEX activity_want ON social.activity (actor_id, created_at DESC, id DESC) INCLUDE (work_id)
  WHERE verb = 'want' AND deleted_at IS NULL;
-- Is it still on their list, and which shelves: answered by the index, not by a visit to each row.
CREATE INDEX entry_want ON library.entry (user_id, work_id) WHERE status = 'want';
CREATE INDEX shelf_recent ON social.shelf (owner_id, created_at DESC, id DESC)
  WHERE is_public AND deleted_at IS NULL AND hidden_at IS NULL;

-- ── A profile's "Books read" ───────────────────────────────────────────────
CREATE INDEX log_user_finished ON library.log (user_id, finished_on DESC, id DESC)
  WHERE state = 'finished' AND finished_on IS NOT NULL AND deleted_at IS NULL AND hidden_at IS NULL;

-- ── Community's Reviews and Highlights ─────────────────────────────────────
-- Recent: by date. Popular: by hearts, where items of the last 30 days count four times. That boundary moves
-- every second, so it can't be stored; two orders are merged instead (src/server/reader/browse.ts):
--   *_popular: everything by hearts, for the older items;
--   *_week:    by hearts within each calendar week, for the last 30 days (five or six weeks to look into).
CREATE INDEX review_recent ON library.log (created_at DESC, id DESC)
  WHERE review IS NOT NULL AND deleted_at IS NULL AND hidden_at IS NULL;
CREATE INDEX review_popular ON library.log (heart_count DESC, created_at DESC, id DESC)
  WHERE review IS NOT NULL AND deleted_at IS NULL AND hidden_at IS NULL;
CREATE INDEX review_week ON library.log (date_trunc('week', created_at AT TIME ZONE 'UTC'), heart_count DESC, created_at DESC, id DESC)
  WHERE review IS NOT NULL AND deleted_at IS NULL AND hidden_at IS NULL;
CREATE INDEX review_work_popular ON library.log (work_id, heart_count DESC, created_at DESC, id DESC)
  WHERE review IS NOT NULL AND deleted_at IS NULL AND hidden_at IS NULL;
-- By reader, for "people I follow" and profiles. Hearts are carried along so that the index alone answers: following
-- 500 people must not fetch thousands of rows from all over the table.
CREATE INDEX review_user ON library.log (user_id, created_at DESC, id DESC) INCLUDE (heart_count)
  WHERE review IS NOT NULL AND deleted_at IS NULL AND hidden_at IS NULL;
-- Reviews with a video: the same three orders, in small indexes of their own. One in 300 has a video, so the big ones
-- would read far down to fill a page.
CREATE INDEX review_video ON library.log (created_at DESC, id DESC) INCLUDE (work_id, user_id)
  WHERE video_id IS NOT NULL AND review IS NOT NULL AND deleted_at IS NULL AND hidden_at IS NULL;
CREATE INDEX review_video_popular ON library.log (heart_count DESC, created_at DESC, id DESC)
  WHERE video_id IS NOT NULL AND review IS NOT NULL AND deleted_at IS NULL AND hidden_at IS NULL;
CREATE INDEX review_video_week ON library.log (date_trunc('week', created_at AT TIME ZONE 'UTC'), heart_count DESC, created_at DESC, id DESC)
  WHERE video_id IS NOT NULL AND review IS NOT NULL AND deleted_at IS NULL AND hidden_at IS NULL;

CREATE INDEX highlight_recent ON library.highlight (created_at DESC, id DESC)
  WHERE visibility = 'public' AND deleted_at IS NULL AND hidden_at IS NULL;
CREATE INDEX highlight_popular ON library.highlight (heart_count DESC, created_at DESC, id DESC)
  WHERE visibility = 'public' AND deleted_at IS NULL AND hidden_at IS NULL;
CREATE INDEX highlight_week ON library.highlight (date_trunc('week', created_at AT TIME ZONE 'UTC'), heart_count DESC, created_at DESC, id DESC)
  WHERE visibility = 'public' AND deleted_at IS NULL AND hidden_at IS NULL;
CREATE INDEX highlight_user ON library.highlight (user_id, created_at DESC, id DESC) INCLUDE (heart_count)
  WHERE visibility = 'public' AND deleted_at IS NULL AND hidden_at IS NULL;
CREATE INDEX highlight_work_popular ON library.highlight (work_id, heart_count DESC, created_at DESC, id DESC)
  WHERE visibility = 'public' AND deleted_at IS NULL AND hidden_at IS NULL;

-- How many items each week has. Without it PostgreSQL guesses a few hundred, whatever the truth, and prefers to sort
-- the whole week to following the index (it doesn't use the numbers it keeps for a partial index).
CREATE STATISTICS library.log_week ON (date_trunc('week', created_at AT TIME ZONE 'UTC')) FROM library.log;
CREATE STATISTICS library.highlight_week_n ON (date_trunc('week', created_at AT TIME ZONE 'UTC')) FROM library.highlight;

-- ── Search in public shelves ───────────────────────────────────────────────
CREATE INDEX shelf_search ON social.shelf USING gin ((name || ' ' || coalesce(description, '')) gin_trgm_ops)
  WHERE is_public AND deleted_at IS NULL;

-- ── "Which book?" filter of those two lists ────────────────────────────────
-- The books with most reviews or highlights, from counters instead of counting every row each time.
ALTER TABLE library.work_stats ADD COLUMN highlight_count int NOT NULL DEFAULT 0;
CREATE INDEX work_stats_reviews ON library.work_stats (review_count DESC, work_id) WHERE review_count > 0;
CREATE INDEX work_stats_highlights ON library.work_stats (highlight_count DESC, work_id) WHERE highlight_count > 0;

CREATE FUNCTION library.highlight_counter() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' AND OLD.visibility = 'public' AND OLD.deleted_at IS NULL AND OLD.hidden_at IS NULL THEN
    UPDATE library.work_stats SET highlight_count = highlight_count - 1 WHERE work_id = OLD.work_id;
  END IF;
  IF TG_OP <> 'DELETE' AND NEW.visibility = 'public' AND NEW.deleted_at IS NULL AND NEW.hidden_at IS NULL THEN
    INSERT INTO library.work_stats (work_id, highlight_count) VALUES (NEW.work_id, 1)
    ON CONFLICT (work_id) DO UPDATE SET highlight_count = library.work_stats.highlight_count + 1;
  END IF;
  RETURN NULL;
END $$;
-- Named columns only: a heart on a highlight must not touch the book's row.
CREATE TRIGGER highlight_counter AFTER INSERT OR DELETE OR UPDATE OF visibility, deleted_at, hidden_at, work_id ON library.highlight
  FOR EACH ROW EXECUTE FUNCTION library.highlight_counter();

-- The full recount (after a catalog merge) empties work_stats and fills it again: it counts highlights now too.
ALTER FUNCTION library.recount_work_stats() RENAME TO recount_work_stats_before_highlights;
CREATE FUNCTION library.recount_work_stats() RETURNS int LANGUAGE plpgsql AS $$
DECLARE n int;
BEGIN
  n := library.recount_work_stats_before_highlights();
  INSERT INTO library.work_stats (work_id, highlight_count)
  SELECT work_id, count(*) FROM library.highlight
   WHERE visibility = 'public' AND deleted_at IS NULL AND hidden_at IS NULL GROUP BY work_id
  ON CONFLICT (work_id) DO UPDATE SET highlight_count = EXCLUDED.highlight_count;
  RETURN n;
END $$;
SELECT library.recount_work_stats();

-- The new column, statistics and expression indexes know nothing until the tables are looked at.
ANALYZE library.log;
ANALYZE library.highlight;
ANALYZE library.work_stats;
