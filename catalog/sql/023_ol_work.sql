-- What was decided about each Open Library work we looked at (D-114, CATALOGING.md 4d), so that no later round reads,
-- asks for or loads it a second time. Evidence for people who curate: the build does not read it.
CREATE TABLE IF NOT EXISTS ref.ol_work (
  ol          text PRIMARY KEY,                 -- OL…W, after Open Library's own redirects
  status      text NOT NULL CHECK (status IN ('held', 'loaded', 'left_out', 'unsure', 'waiting')),
  reason      text NOT NULL,                    -- the rule or the reader's words
  readers     integer,                          -- reading log count in `dump`
  dump        text,                             -- date of the dump the row was judged on
  tag         text,                             -- load tag (purok:…) when loaded
  decided_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ol_work_status_idx ON ref.ol_work (status);
