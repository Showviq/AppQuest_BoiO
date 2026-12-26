-- Hearts and trait votes on characters. Who the characters are is editorial data in src/lib/characters.ts,
-- so character_id is its text id, without a foreign key. "Met" is not stored: it follows from books read.

CREATE TABLE library.character_heart (
  user_id      uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  character_id text NOT NULL CHECK (character_id ~ '^[a-z0-9-]{2,40}$'),
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (character_id, user_id)
);
CREATE INDEX character_heart_user ON library.character_heart (user_id, created_at DESC);

-- How a reader sees a character: one row per trait picked. How many each may pick is checked by the app.
CREATE TABLE library.character_trait (
  user_id      uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  character_id text NOT NULL CHECK (character_id ~ '^[a-z0-9-]{2,40}$'),
  trait        text NOT NULL CHECK (trait ~ '^[a-z]{2,20}$'),
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (character_id, user_id, trait)
);
CREATE INDEX character_trait_user ON library.character_trait (user_id);
