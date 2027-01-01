-- The title and the names a page shows (titles.py, docs/catalog/names.md "Shown titles", D-118). Written by close_session.sh.
-- catalog.work.title stays what the build wrote: books are matched by it.
CREATE TABLE IF NOT EXISTS catalog.title_shown (
  work_id   uuid PRIMARY KEY,
  built     text NOT NULL,      -- catalog.work.title it was made from: after an edit the row no longer counts
  title     text NOT NULL,
  title_rom text,               -- the second line
  why       text NOT NULL,      -- wikidata | original | english edition | english title held | said | bangla edition | built
  kind      text                -- what the second line is: spelling | translation | bangla
);
-- Titles read and written down where no source settles them (persistent, like clean.work_title_en).
CREATE TABLE IF NOT EXISTS clean.work_title_shown (
  work_id    uuid NOT NULL,
  what       text NOT NULL CHECK (what IN ('title', 'second')),
  text       text NOT NULL,
  tag        text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  PRIMARY KEY (work_id, what)
);
-- Writers shown in English letters in both languages: they do not write in Bangla.
CREATE TABLE IF NOT EXISTS catalog.person_script (person_id uuid PRIMARY KEY);
