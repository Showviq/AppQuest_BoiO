-- Publisher profile (docs/catalog/publishers.md "Publishers", boio_catalog/publishers.py). Idempotent: build
-- runs this file before staging; or apply directly:
--   docker exec -i boio-catalog-db psql -U boio -d boio_catalog < catalog/sql/009_publisher_profile.sql
-- All columns are worked out with the page (overrides on name_bn, name_en, kind, country, city,
-- distributor, website and visibility win: build.OVERRIDABLE). Sources are never shown on pages.
ALTER TABLE catalog.publisher ADD COLUMN IF NOT EXISTS name_source  text;     -- the most used spelling as a source gave it
ALTER TABLE catalog.publisher ADD COLUMN IF NOT EXISTS distributor  text;     -- "X : paribeśaka Y" → Y
ALTER TABLE catalog.publisher ADD COLUMN IF NOT EXISTS city         text;     -- Dhaka, Chattogram, Kolkata … (name tag, Open Library place)
ALTER TABLE catalog.publisher ADD COLUMN IF NOT EXISTS country      text;     -- BD | IN | other | NULL (unknown)
ALTER TABLE catalog.publisher ADD COLUMN IF NOT EXISTS kind         text;     -- trade | academic | institution | self_published | foreign | unknown
ALTER TABLE catalog.publisher ADD COLUMN IF NOT EXISTS isbn_prefixes text[];  -- registrant blocks it owns in the registry (978984…)
ALTER TABLE catalog.publisher ADD COLUMN IF NOT EXISTS website      text;     -- empty until a publisher or librarian sets it (override)
ALTER TABLE catalog.publisher ADD COLUMN IF NOT EXISTS verified     boolean NOT NULL DEFAULT false;  -- claimed (catalog.owner) at build time
ALTER TABLE catalog.publisher ADD COLUMN IF NOT EXISTS works        int;      -- works with an edition by it
ALTER TABLE catalog.publisher ADD COLUMN IF NOT EXISTS listed_works int;      -- … of them listed
ALTER TABLE catalog.publisher ADD COLUMN IF NOT EXISTS editions     int;
-- listed: publisher directory, Discover, search (5+ listed works, or claimed); unlisted: its page
-- only; hidden: no page (404), an Open Library-only foreign imprint with no listed work, or no edition
ALTER TABLE catalog.publisher ADD COLUMN IF NOT EXISTS visibility   text NOT NULL DEFAULT 'listed';
ALTER TABLE catalog.publisher ADD COLUMN IF NOT EXISTS evidence     jsonb NOT NULL DEFAULT '{}';  -- why country / kind (internal)
-- Each edition's publisher status lives in catalog.edition.extra (no column): publisher_status
-- (confirmed_self | likely_self | unknown_self | suspect_source_error | inferred_from_isbn_block |
-- distributor_only), publisher_source (the value a source gave, when not used), publisher_evidence.
