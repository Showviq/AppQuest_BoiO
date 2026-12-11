-- External links that failed for a reader or the checker (docs/11 §9, RULES.md "External links").
-- Persistent: build never touches it. Written by the app (/api/catalog/link-issue, only for URLs
-- the catalog stores) and by `python -m boio_catalog links check|sweep`.
--   status  reported   a reader's browser failed to load it (not yet re-tested)
--           confirmed  the checker failed too (HTTP 4xx/5xx or no answer, twice) → staff / curation fix it
--           ok         the checker loaded it (a passing glitch); reopened by a new report
--           fixed      replaced or retired (resolution says how)
CREATE TABLE IF NOT EXISTS catalog.link_issue (
  url          text PRIMARY KEY,
  kind         text NOT NULL CHECK (kind IN ('cover', 'photo', 'audio', 'text', 'link')),
  entity_type  text,
  entity_id    uuid,
  status       text NOT NULL DEFAULT 'reported' CHECK (status IN ('reported', 'confirmed', 'ok', 'fixed')),
  reports      integer NOT NULL DEFAULT 1,
  first_seen   timestamptz NOT NULL DEFAULT now(),
  last_seen    timestamptz NOT NULL DEFAULT now(),
  checked_at   timestamptz,
  http_status  integer,
  fails        integer NOT NULL DEFAULT 0,
  resolution   text,
  source       text NOT NULL DEFAULT 'reader'
);
CREATE INDEX IF NOT EXISTS link_issue_status ON catalog.link_issue (status, last_seen DESC);
