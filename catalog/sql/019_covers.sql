-- Covers copied to Boi-O's own storage (D-061, catalog/RULES.md "Covers"). Idempotent.
--
-- clean.cover_file: one row per source cover URL, written by `covers mirror` (covers.py). It lives in
-- the clean layer: it is derived from source URLs, survives builds, and is not shipped in snapshots.
-- The files are content-addressed WebP thumbnails: <COVER_DIR>/<key>-<width>.webp.
CREATE SCHEMA IF NOT EXISTS clean;
CREATE TABLE IF NOT EXISTS clean.cover_file (
  url         text PRIMARY KEY,                 -- the source URL (catalog.cover.url)
  source      text NOT NULL,                    -- openlibrary | rokomari
  -- rejected: a person or the curator found it wrong, tilted or a photo of the book (note says which);
  -- revocable by setting it back to ok. Never fetched again while rejected.
  status      text NOT NULL CHECK (status IN ('ok', 'placeholder', 'broken', 'error', 'rejected')),
  key         text,                             -- ab/abcdef…: sha256 of the source bytes (20 hex), set when ok
  width       int,                              -- of the source image
  height      int,
  bytes       int,                              -- the stored WebP files together
  http_status int,
  note        text,                             -- why placeholder / broken / error
  tries       int NOT NULL DEFAULT 1,
  fetched_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cover_file_key ON clean.cover_file (key);

-- The mirrored file of a cover (set by covers.apply after every build and mirror run). The app shows
-- the file; a Rokomari cover is never shown without one (we never hotlink a store's images).
ALTER TABLE catalog.cover ADD COLUMN IF NOT EXISTS file text;
