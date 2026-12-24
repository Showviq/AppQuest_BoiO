-- More shelf covers, and the colours of a cover for drawing its book's spine (D-079).
ALTER TABLE social.shelf DROP CONSTRAINT shelf_cover_style_check;
ALTER TABLE social.shelf ADD CONSTRAINT shelf_cover_style_check
  CHECK (cover_style IN ('collage', 'fan', 'spines', 'plain', 'photo', 'spotlight', 'arches', 'stack', 'stripes', 'gallery'));

-- Two colours and a readable text colour, picked once per cover file. The key is a content hash (D-061),
-- so a row never goes out of date; the app fills it the first time a spine is drawn.
CREATE TABLE ops.cover_colour (
  cover_key  text PRIMARY KEY CHECK (cover_key ~ '^[0-9a-f]{2}/[0-9a-f]{20}$'),
  bg         text NOT NULL CHECK (bg ~ '^#[0-9a-f]{6}$'),
  accent     text NOT NULL CHECK (accent ~ '^#[0-9a-f]{6}$'),
  fg         text NOT NULL CHECK (fg ~ '^#[0-9a-f]{6}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);
