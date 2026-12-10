-- Readable URL keys for the app: /book/<slug>, /author/<slug>, /publisher/<slug>.
-- Persistent (never truncated by build). Filled by `python -m boio_catalog slugs`, which only
-- INSERTs rows for entities that have no primary slug yet: an existing slug is never changed or
-- reused, so old links keep working. A slug of an entity later merged away still resolves:
-- the app follows catalog.redirect from entity_id to the surviving entity.

CREATE TABLE IF NOT EXISTS catalog.slug (
  entity_type text NOT NULL,                     -- work | person | publisher | series (004_series.sql)
  slug        text NOT NULL,
  entity_id   uuid NOT NULL,
  is_primary  boolean NOT NULL DEFAULT true,     -- the one the app links to
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (entity_type, slug)
);
CREATE INDEX IF NOT EXISTS slug_entity ON catalog.slug (entity_type, entity_id);
CREATE UNIQUE INDEX IF NOT EXISTS slug_one_primary ON catalog.slug (entity_type, entity_id) WHERE is_primary;
