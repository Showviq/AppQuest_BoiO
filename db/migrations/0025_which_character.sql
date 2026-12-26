-- "Which character are you?": who the quiz last said a reader is, for their profile. One row each: taking it
-- again replaces it. The answers are not kept. character_id is a text id without a foreign key, as in 0022.

CREATE TABLE library.which_character (
  user_id      uuid PRIMARY KEY REFERENCES identity.app_user ON DELETE CASCADE,
  character_id text NOT NULL CHECK (character_id ~ '^[a-z0-9-]{2,40}$'),
  -- What the answers and the character had in common: shown on the card.
  traits       text[] NOT NULL DEFAULT '{}' CHECK (cardinality(traits) <= 3),
  taken_at     timestamptz NOT NULL DEFAULT now()
);
