-- English-letter titles for Bangla books (en_titles.py, docs/catalog/names.md "English titles for Bangla books", D-052).
-- Keyed by work id (ids are stable across builds; a work merged into another keeps the surviving id's title).
-- Build shows it as work.title_rom and keeps the source's Latin title as a search alias. Persistent.
CREATE TABLE IF NOT EXISTS clean.work_title_en (
  work_id     uuid PRIMARY KEY,
  title_en    text NOT NULL,
  rule        text NOT NULL,         -- matches a source title | two readings agree | two readings and common words
  tag         text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  revoked_at  timestamptz
);
