-- Readers on book pages, and a video on a review (D-079).

-- "Read by" and "Reading now" name readers; this turns it off for one reader.
ALTER TABLE identity.app_user ADD COLUMN show_in_readers boolean NOT NULL DEFAULT true;
CREATE INDEX entry_work_status ON library.entry (work_id, status, updated_at DESC);

-- A YouTube video id, never a URL: the player address is built by us.
ALTER TABLE library.log ADD COLUMN video_id text CHECK (video_id ~ '^[A-Za-z0-9_-]{11}$');
ALTER TABLE library.log ADD CONSTRAINT log_video_needs_text CHECK (video_id IS NULL OR review IS NOT NULL);
