-- Pictures of publishers' own sites that we matched (sources/publisher_sites.py), and covers taken down for whoever holds the rights (covers.py).
CREATE TABLE IF NOT EXISTS clean.publisher_media (
  site        text NOT NULL,                  -- SITES key
  kind        text NOT NULL CHECK (kind IN ('photo', 'cover')),
  source_id   text NOT NULL,                  -- the site's author or book id
  entity_type text NOT NULL,                  -- person | edition
  entity_id   uuid NOT NULL,
  url         text NOT NULL,                  -- the site's image
  page        text,                           -- where it is shown on the site
  note        text,                           -- how it matched
  PRIMARY KEY (site, kind, source_id, entity_id)
);
CREATE TABLE IF NOT EXISTS clean.cover_takedown (
  id serial PRIMARY KEY, scope text NOT NULL CHECK (scope IN ('url', 'work', 'publisher', 'site')), value text NOT NULL,
  reason text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), revoked_at timestamptz
);
