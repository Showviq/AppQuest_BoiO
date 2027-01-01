-- Which source record credited each person on an edition, under which spelling (written with the page,
-- every record of the edition that names a credited person, not only the one whose names were used).
-- Lets the admin panel and the curate tool turn "wrong author" into clean.patch rows (drop that name
-- on those records) without the Python name keys (docs/catalog/overview.md "Source records").
CREATE TABLE IF NOT EXISTS catalog.credit_source (
  edition_id uuid NOT NULL,
  person_id  uuid NOT NULL,
  role       text NOT NULL,              -- author | translator | editor
  source     text NOT NULL,              -- nanl | rokomari | ol_edition (clean.record.source)
  source_id  text NOT NULL,
  name       text NOT NULL               -- the credit as the clean record spells it
);
CREATE INDEX IF NOT EXISTS credit_source_edition ON catalog.credit_source (edition_id, person_id);
