-- Clean sources and patches (docs/12-clean-sources.md, README "Clean sources").
-- raw.record → clean.record (one tidy record per source record, rebuilt by `clean <source>`)
-- + clean.patch (one correction to one source record) → build.
-- Persistent: build reads these; only `clean` writes clean.record, people and tools write clean.patch.
CREATE SCHEMA IF NOT EXISTS clean;

CREATE TABLE IF NOT EXISTS clean.record (
  source     text NOT NULL,          -- raw.record source: ol_edition (rokomari, nanl: later)
  source_id  text NOT NULL,
  data       jsonb NOT NULL,         -- the cleaned fields (build.Cand)
  PRIMARY KEY (source, source_id)
);

-- When each source was last cleaned, by which cleaner, from which raw state: build re-cleans a
-- source whose cleaner code or raw records changed since.
CREATE TABLE IF NOT EXISTS clean.source_state (
  source      text PRIMARY KEY,
  cleaner     text NOT NULL,         -- hash of the cleaning code
  raw_state   text NOT NULL,         -- counts and newest fetched_at of the raw sources read
  records     integer NOT NULL,
  stats       jsonb NOT NULL DEFAULT '{}'::jsonb,
  cleaned_at  timestamptz NOT NULL DEFAULT now()
);

--   op  set   field := value (null clears it: a wrong cover)
--       drop  remove value from a list field (one wrong credit)
--       tag   (018) value {name, tag}: that credit is a different person from the same spelling elsewhere
CREATE TABLE IF NOT EXISTS clean.patch (
  id          bigserial PRIMARY KEY,
  source      text NOT NULL,
  source_id   text NOT NULL,
  op          text NOT NULL CHECK (op IN ('set', 'drop')),
  field       text NOT NULL,
  value       jsonb,
  reason      text NOT NULL,
  tag         text NOT NULL,         -- run tag, for revoking a batch
  decided_by  text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  revoked_at  timestamptz,
  revoked_by  text
);
CREATE INDEX IF NOT EXISTS patch_record ON clean.patch (source, source_id) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS patch_tag ON clean.patch (tag);

-- Author ↔ Wikidata matches (D-046, sources/wd_authors.py): one row per author spelling in
-- clean.record that has candidates. Rewritten as a whole by `wd-authors match --apply`; build reads
-- status = 'match' as "this spelling is this Wikidata person" (RULES.md "Backed"). Keyed by the
-- spelling, not a catalog id, so it survives rebuilds, merges and exclusion.
CREATE TABLE IF NOT EXISTS clean.author_match (
  spelling    text PRIMARY KEY,
  qid         text,                  -- null unless status = 'match'
  status      text NOT NULL CHECK (status IN ('match', 'review')),
  rule        text NOT NULL,         -- wikidata work | bn/en wikipedia article | several candidates …
  evidence    jsonb NOT NULL,
  candidates  text[] NOT NULL,
  tag         text NOT NULL,
  matched_at  timestamptz NOT NULL DEFAULT now()
);
