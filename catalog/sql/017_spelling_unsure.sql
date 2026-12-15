-- Spellings the AI passes could not settle (D-051, D-052): the candidates, for a librarian to pick in the review
-- queue (kind 'spelling'). Build turns the most popular ones still missing into review items; the pick is an
-- override (person name_bn / name_rom, work title_rom). Persistent; reloaded by `spelling-review load`.
CREATE TABLE IF NOT EXISTS clean.spelling_unsure (
  entity_type text NOT NULL,             -- person | work
  entity_id   text NOT NULL,             -- the id at export time (build follows nothing: a merged id drops out)
  field       text NOT NULL,             -- name_bn | name_rom | title_rom
  label       text NOT NULL,             -- the name or title as shown now
  candidates  jsonb NOT NULL,            -- ["reading 1", "reading 2", …] (distinct, first reading first)
  rank        integer NOT NULL,          -- popularity order in its export (1 = most works / most popular)
  why         text,
  tag         text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (entity_type, entity_id, field)
);
