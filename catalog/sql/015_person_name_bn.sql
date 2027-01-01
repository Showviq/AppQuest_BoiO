-- Bangla names for people known only by Latin spellings (bn_names.py, docs/catalog/names.md "Bangla names for Latin-only people").
-- Keyed by the Latin spelling (bn_names.spelling_key), not by person id: a join or split of people at the next
-- build keeps the name with the spelling. Used for a person with no Bangla spelling of their own; a
-- name a person set (catalog.override on person.name_bn) still wins. Persistent; `bn-names revoke --tag` undoes.
CREATE TABLE IF NOT EXISTS clean.person_name_bn (
  spelling    text PRIMARY KEY,      -- bn_names.spelling_key(Latin spelling as credited)
  name_bn     text NOT NULL,
  rule        text NOT NULL,         -- wikidata bn name | two readings agree | common name words
  tag         text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  revoked_at  timestamptz
);

-- The mirror: English spellings for people known only in Bangla (en_names.py, docs/catalog/names.md "English spellings for
-- Bangla-only people"), keyed by the Bangla spelling. Used for a person with no Latin spelling.
CREATE TABLE IF NOT EXISTS clean.person_name_en (
  spelling    text PRIMARY KEY,      -- bn_names.spelling_key(Bangla spelling as credited)
  name_en     text NOT NULL,
  rule        text NOT NULL,
  tag         text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  revoked_at  timestamptz
);
