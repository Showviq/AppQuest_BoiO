-- Pieces (poems, short stories, novellas, essays) and anthologies (docs/catalog/pieces.md "Pieces" and
-- "Anthologies"; code: boio_catalog/pieces.py). Idempotent and additive: apply directly with psql
--   docker exec -i boio-catalog-db psql -U boio -d boio_catalog < catalog/sql/010_pieces.sql
--
-- A piece is NOT a catalog work: no editions, ratings or logs. Levels: a book (catalog.work) →
-- a piece listed in a book's Contents (catalog.work_content) → a notable piece with its own page
-- (catalog.piece, /piece/<slug>). A piece that is already a catalog work (its own standalone
-- book: দেবদাস) gets no row: the book page is its page. If such a book appears later, `pieces
-- apply` sets work_id and /piece/<slug> redirects (308) to /book/<slug> for good.
--
-- Permanent: rows are written by `pieces apply` and revoked
-- by `pieces revoke --tag <tag>` (revoked_at set, never deleted). Work and person ids are stored
-- as they were at apply time; readers follow catalog.redirect (a merge keeps the link), and a work
-- that disappeared or is hidden is simply not shown. `pieces apply` in close_session.sh re-links
-- (it is idempotent and keeps ids and slugs).

CREATE TABLE IF NOT EXISTS catalog.piece (
  id             uuid PRIMARY KEY,                -- stable: derived from the Wikidata QID (pieces.piece_id)
  -- URL key (/piece/<slug>): set once, never changed or reused (kept when a piece is revoked)
  slug           text UNIQUE,
  title_bn       text,
  title_en       text,
  kind           text NOT NULL CHECK (kind IN ('poem', 'story', 'novella', 'essay')),
  person_id      uuid NOT NULL,                   -- the author (catalog.person, via catalog.redirect)
  year           int,                             -- first published / written (Wikidata P577 / P571)
  wikidata_qid   text UNIQUE,
  -- Bangla Wikisource page of the text; shown as "Read free" only when public_domain
  wikisource_url text,
  public_domain  boolean NOT NULL DEFAULT false,  -- author died before 1955 (Bangladesh: life + 60), docs/catalog/pieces.md
  sitelinks      int,                             -- Wikimedia sitelinks at fetch time (fame signal, ordering)
  -- set when the piece turned out to be a catalog work of its own: the page redirects to that book
  work_id        uuid,
  source         text NOT NULL,                   -- run tag: wd:pieces-<n> | librarian
  created_at     timestamptz NOT NULL DEFAULT now(),
  revoked_at     timestamptz,
  revoked_by     text
);
CREATE INDEX IF NOT EXISTS piece_person ON catalog.piece (person_id) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS piece_source ON catalog.piece (source);
CREATE INDEX IF NOT EXISTS piece_title_key ON catalog.piece (catalog.title_key(title_bn)) WHERE revoked_at IS NULL;
-- Search (2026-12-12): phonetic keys of the Bangla and English titles (text.title_phon_keys), so a
-- Banglish query ("bidrohi") finds বিদ্রোহী; filled by `pieces apply` and `pieces phon`.
ALTER TABLE catalog.piece ADD COLUMN IF NOT EXISTS phon text[];
CREATE INDEX IF NOT EXISTS piece_phon ON catalog.piece USING gin (phon) WHERE revoked_at IS NULL;

-- Books (catalog works) that contain a piece, or are its own standalone edition.
--   evidence  edition       a Wikidata edition of the piece printed in a book of that title by the author
--   evidence  published_in  Wikidata P1433 "published in" names a work item matched to the work
--             contents      the work's Contents (catalog.work_content) list the title (title_key)
--                           by the same author (the piece's author is a main author of the work)
--   detail    position in the Contents, when known
CREATE TABLE IF NOT EXISTS catalog.piece_in (
  piece_id   uuid NOT NULL,
  work_id    uuid NOT NULL,
  evidence   text NOT NULL CHECK (evidence IN ('published_in', 'contents', 'edition')),
  detail     text,
  source     text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  PRIMARY KEY (piece_id, work_id)
);
CREATE INDEX IF NOT EXISTS piece_in_work ON catalog.piece_in (work_id) WHERE revoked_at IS NULL;

-- Live pieces with their current author id (merges followed). The app reads this view. Each merge is looked up by key:
-- joined, one author's list read every redirect there is.
CREATE OR REPLACE VIEW catalog.piece_live AS
SELECT p.id, p.slug, p.title_bn, p.title_en, p.kind,
       coalesce((SELECT r.new_id FROM catalog.redirect r WHERE r.old_id = p.person_id), p.person_id) AS person_id, p.year,
       p.wikidata_qid, p.wikisource_url, p.public_domain, p.sitelinks,
       coalesce((SELECT r.new_id FROM catalog.redirect r WHERE r.old_id = p.work_id), p.work_id) AS work_id, p.phon
FROM catalog.piece p
WHERE p.revoked_at IS NULL;

-- Live piece → book links with the current work id (merges followed). Hidden or vanished works
-- are filtered by the reader (join catalog.work, visibility <> 'hidden').
CREATE OR REPLACE VIEW catalog.piece_in_live AS
SELECT i.piece_id, coalesce(r.new_id, i.work_id) AS work_id, i.evidence, i.detail
FROM catalog.piece_in i
JOIN catalog.piece p ON p.id = i.piece_id AND p.revoked_at IS NULL
LEFT JOIN catalog.redirect r ON r.old_id = i.work_id
WHERE i.revoked_at IS NULL;

-- Anthologies (docs/catalog/types.md "Anthologies") are computed, not stored: cardinality(serving.book_search.
-- author_ids) >= 4 (main authors) in the app's lists, plus the Contents rule on the book page
-- (src/server/catalog/db.ts ANTHOLOGY, getWork). Nothing to build or migrate for them.

-- 2026-12-11: 'edition' evidence (databases made before it)
ALTER TABLE catalog.piece_in DROP CONSTRAINT IF EXISTS piece_in_evidence_check;
ALTER TABLE catalog.piece_in ADD CONSTRAINT piece_in_evidence_check CHECK (evidence IN ('published_in', 'contents', 'edition'));

-- 2026-12-11: Read inside the site and audio (docs/catalog/pieces.md "Pieces": "Read here", "Listen").
-- Written by `pieces texts` / `pieces audio` (boio_catalog/piece_text.py) from Bangla Wikisource,
-- fetched once (raw.record 'wikisource_piece_page'), never at page-view time. Only for pieces whose
-- text is public domain; the app shows them only while catalog.piece.public_domain is true.
-- html: a sanitized, allow-listed fragment (p, p.v verse stanza, p.c centred, p.r right, h3, br,
-- em, strong, span.i1..i8 indented line); the app re-checks every tag at render time.
CREATE TABLE IF NOT EXISTS catalog.piece_text (
  piece_id    uuid PRIMARY KEY,
  html        text NOT NULL,
  chars       int NOT NULL,                     -- letters of text (no markup)
  source_url  text NOT NULL,                    -- the Wikisource page (credit link)
  revid       bigint,                           -- Wikisource revision the text is from
  source      text NOT NULL,                    -- run tag: ws:texts-<n>
  fetched_at  timestamptz NOT NULL DEFAULT now(),
  revoked_at  timestamptz
);
CREATE INDEX IF NOT EXISTS piece_text_source ON catalog.piece_text (source);

-- Freely licensed recordings (Wikimedia Commons) of a piece, played with <audio preload="none">.
CREATE TABLE IF NOT EXISTS catalog.piece_audio (
  piece_id    uuid NOT NULL,
  file        text NOT NULL,                    -- Commons file name, no "File:" prefix
  url         text NOT NULL,                    -- upload.wikimedia.org original
  mime        text,
  licence     text NOT NULL,                    -- LicenseShortName: Public domain, CC BY-SA 4.0 …
  licence_url text,
  artist      text,                             -- reader / performer (plain text)
  duration_s  real,
  via         text NOT NULL,                    -- wikisource (embedded in the text page) | wikidata (P51)
  source      text NOT NULL,                    -- run tag: ws:audio-<n>
  fetched_at  timestamptz NOT NULL DEFAULT now(),
  revoked_at  timestamptz,
  PRIMARY KEY (piece_id, file)
);
CREATE INDEX IF NOT EXISTS piece_audio_source ON catalog.piece_audio (source);
