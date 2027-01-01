-- Stored catalog.title_key() results (text.Normalizer, docs/catalog/overview.md "Source records"): the function is
-- pure and slow (0.5 ms a title), and a build asks for the same 280,000 titles every time. A cache only: safe to
-- empty at any moment. v names the functions that made the key, so a changed rule is never read back.
CREATE SCHEMA IF NOT EXISTS clean;
CREATE TABLE IF NOT EXISTS clean.text_key (
  h  uuid PRIMARY KEY,     -- md5 of the text
  v  uuid NOT NULL,
  k  text                  -- null: the title has no key
);
