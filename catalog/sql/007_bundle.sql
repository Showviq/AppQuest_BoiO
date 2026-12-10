-- Store bundles (catalog/RULES.md "What is a catalog entry"). A retail bundle of separate books
-- ("মিসির আলি অমনিবাস (১ম-৩য় খণ্ড)(রকমারি কালেকশন)", "৫টি বইয়ের কালেকশন", a per-item price list)
-- is not a catalog entry: build drops its records (raw keeps them). One that carries an ISBN is
-- kept here, so an ISBN scan of it can offer the books inside. Rebuilt every build.
--   contains_work_ids: the works its title names (series.bundle_links: volumes of a range, or the
--   one work of that title, by a shared author); empty when they cannot be identified.
CREATE TABLE IF NOT EXISTS catalog.bundle (
  source            text NOT NULL,              -- rokomari | nanl | ol_edition
  source_id         text NOT NULL,
  isbn13            text NOT NULL,
  title             text NOT NULL,
  authors           text[] NOT NULL DEFAULT '{}',  -- as the record credits them
  contains_work_ids uuid[] NOT NULL DEFAULT '{}',
  PRIMARY KEY (source, source_id, isbn13)
);
CREATE INDEX IF NOT EXISTS bundle_isbn ON catalog.bundle (isbn13);
