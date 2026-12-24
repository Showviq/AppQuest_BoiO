-- A publisher's own page background (D-091). NULL = Boi-O's.
ALTER TABLE community.publisher_page
  ADD COLUMN background text CHECK (background ~ '^#[0-9a-f]{6}$'),
  ADD CHECK (background IS NULL OR colour IS NOT NULL);
