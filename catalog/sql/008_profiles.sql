-- Author profiles and Boi-O summaries (catalog/RULES.md "Author profiles and AI summaries";
-- code: boio_catalog/enrich.py). Idempotent and additive: apply directly with psql
--   docker exec -i boio-catalog-db psql -U boio -d boio_catalog < catalog/sql/008_profiles.sql
--
-- catalog.enrichment (persistent, never truncated; rows are revoked, never deleted):
--   entity_type/entity_id  person | work (ids followed through catalog.redirect when applied)
--   field                  bio | description (value {"text"}, lang bn|en; tier 1, AI-written from facts)
--                          facts (value = facts box; tier 2)  photo (value {url, page, license …};
--                          tier 2 = public domain / CC0, tier 3 = other licences)
--                          wikipedia_intro (tier 3: stored candidate, never shown)
--   tier                   1 AI-written from facts · 2 open structured data shown as is ·
--                          3 credited sources (CC BY-SA text, photos): stored, never shown
--   facts                  tier 1: the facts each sentence rests on (ids, text, source)
--   check_result           tier 1: the independent check ({"ok", "dropped", "notes"})
--   source                 run tag: ai:enrich-<n> (texts) | open:enrich-<n> (boxes, photos)
-- `enrich apply` (and every build, on its staging tables) copies live tier 1-2 rows into the
-- columns below; field overrides (people, verified owners) are applied after it and win.
CREATE TABLE IF NOT EXISTS catalog.enrichment (
  id           bigserial PRIMARY KEY,
  entity_type  text NOT NULL,
  entity_id    uuid NOT NULL,
  field        text NOT NULL,
  lang         text,
  value        jsonb NOT NULL,
  tier         smallint NOT NULL CHECK (tier IN (1, 2, 3)),
  facts        jsonb,
  check_result jsonb,
  source       text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  revoked_at   timestamptz,
  revoked_by   text
);
CREATE INDEX IF NOT EXISTS enrichment_entity ON catalog.enrichment (entity_type, entity_id) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS enrichment_source ON catalog.enrichment (source);

-- Shown on pages (rebuilt by build / `enrich apply`; NULL / '{}' in builds that predate this file).
--   bio_source: boio (Boi-O summary) | author | librarian (an override: person.bio_bn / bio_en)
--   profile: {"born": {"year", "date", "place": {"bn", "en"}}, "died": {…}, "awards": [{"bn", "en",
--            "year"}], "genres": [{"bn", "en"}], "notable": [{"bn", "en", "work_id"}],
--            "photo": {"url", "page", "license", "artist"}, "living": bool, "qid"}
ALTER TABLE catalog.person ADD COLUMN IF NOT EXISTS bio_bn     text;
ALTER TABLE catalog.person ADD COLUMN IF NOT EXISTS bio_en     text;
ALTER TABLE catalog.person ADD COLUMN IF NOT EXISTS bio_source text;
ALTER TABLE catalog.person ADD COLUMN IF NOT EXISTS profile    jsonb NOT NULL DEFAULT '{}';
-- English text of a two-language description (Boi-O summaries); description holds the Bangla one.
ALTER TABLE catalog.work   ADD COLUMN IF NOT EXISTS description_en text;
