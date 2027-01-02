-- Boi-O book catalog. Three layers:
--   raw      : source records exactly as fetched (never edited)
--   catalog  : cleaned, linked entities (rebuilt from raw + overrides)
--   serving  : flattened, indexed views for the app (rebuilt from catalog)
-- Canonical IDs stay the same through catalog.key_map; merged IDs go to catalog.redirect.

CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;

CREATE SCHEMA IF NOT EXISTS raw;
CREATE SCHEMA IF NOT EXISTS catalog;
CREATE SCHEMA IF NOT EXISTS serving;

-- ───────────────────────── text helpers (single source of truth) ─────────────────────────
-- Used by the pipeline AND by app queries, so search input and stored keys normalize alike.

CREATE OR REPLACE FUNCTION catalog.unaccent_imm(t text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  AS $$ SELECT public.unaccent('public.unaccent'::regdictionary, t) $$;

CREATE OR REPLACE FUNCTION catalog.norm(t text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT AS $$
  SELECT nullif(btrim(regexp_replace(
    translate(
      replace(
        catalog.unaccent_imm(lower(normalize(t, NFC))),
        E'ত্‍', E'ৎ'),             -- ত্‍ → ৎ
      E'০১২৩৪৫৬৭৮৯​‌‍­﻿',    -- Bangla digits, zero-width chars
      '0123456789'),
    '[^0-9a-zঀ-৿]+', ' ', 'g')), '')
$$;

-- Looser key for "same title?" (work grouping, space-insensitive search). On top of norm():
--   * drops trailing tags, up to two:  paper/size/binding/marketing (সাদা) (নিউজ) (অফসেট) (রঙিন)
--     (ডিমাই) (প্রিমিয়াম) (নিউজপ্রিন্ট) (হোয়াইট) (পেপার ব্যাক), spaces inside the parentheses allowed,
--     the same words after a dash or slash ("- অফসেট", "/সাদা") or right after a parenthesis
--     ("(১-৩ খণ্ড) সাদা"), never bare ("কলঙ্কের রং সাদা"); দাওয়াহ সংস্করণ;
--     (বোর্ড বাঁধাই) (রকমারি কালেকশন) (… পুরস্কারপ্রাপ্ত …); completeness (অখণ্ড) (সম্পূর্ণ)
--     (সকল খণ্ড একত্রে) (শোভন); (অনুবাদ); marketing (… Copies Sold) (Bestseller)
--     (Nobel Prize Winner's); language (বাংলা) (Bengali Edition); edition labels with a known
--     qualifier: (নতুন সংস্করণ) - ২য় সংস্করণ, পরিমার্জিত তৃতীয় সংস্করণ, ", 3rd Edition",
--     "(Asian Edition)". Volume tags like (১ম খণ্ড) are KEPT (they tell works apart), and so are
--     adaptation words (কিশোর সংস্করণ, সংক্ষিপ্ত, Abridged, Graphic Novel: separate works);
--   * article words: দি দ্যা দা(not দা ভিঞ্চি) → দ্য anywhere; a leading দ্য / the / a / an dropped
--     (দি আলকেমিস্ট = দ্য আলকেমিস্ট = আলকেমিস্ট; The Alchemist = Alchemist);
--   * transliterated "of"/"and": অফ অভ → অব, অ্যান্ড এ্যান্ড → এন্ড; খন্ড → খণ্ড; ভলিয়ম ভল্যুম → ভলিউম;
--     a half-volume number keeps its slash (ভলিউম ২/১ is not ভলিউম ২১);
--     প্রথম/দ্বিতীয়/… খণ্ড → ১ম/২য়/… খণ্ড; a word-final hasanta dropped (শাহ্ = শাহ)
--   * removes all spaces            পথেরপাঁচালী = পথের পাঁচালী
--   * removes chandrabindu ঁ, nukta ় and visarga ঃ   (আঁধারে = আধাঁরে, দুঃখ = দুখ, সাঃ = সা.)
--   * folds spelling variants: ী→ি ূ→ু ঈ→ই ঊ→উ, ঙ/ঙ্→ং (সঙ্গীত = সংগীত, রঙ = রং), ৎ→ত,
--     ণ→ন, ষ/স→শ  (আরণ্যক = আরন্যক, স্লোগান = শ্লোগান). Measured on the catalog: these folds
--     only merged true variants in a 40-pair sample, because the key is only ever compared
--     together with a shared author (or publisher), never alone.
-- The app's search uses the same function, so a query spelled either way finds the work.
CREATE OR REPLACE FUNCTION catalog.title_key(t text) RETURNS text
  LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE STRICT AS $fn$
DECLARE
  -- nukta dropped first, so patterns spell য় ড় as য ড
  s text := replace(normalize(t, NFC), U&'\09BC', '');
  -- trailing edition / paper / marketing tags (never adaptation words: কিশোর, সংক্ষিপ্ত, abridged …)
  bn_q constant text := $q$(?:নতুন|দাওযাহ|দাওয়াহ|পরিমার্জিত|পরিবর্ধিত|সংশোধিত|সংশোধিত|ও|সর্বশেষ|অখণ্ড|অখন্ড|রঙিন|ছাত্র|বিশেষ|শোভন|সুলভ|প্রথম|দ্বিতীয|তৃতীয|চতুর্থ|পঞ্চম|ষষ্ঠ|সপ্তম|অষ্টম|নবম|দশম|[০-৯0-9]+(?:ম|য|র্থ|ষ্ঠ|তম)?|[০-৯0-9]+-[০-৯0-9]+)$q$;
  en_q constant text := $q$(?:\d+(?:st|nd|rd|th)?|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|new|revised|updated|international|global|special|deluxe|south|asian?|indian|student|anniversary|bengali|bangla|english|classics?|hardbound|full-colou?r|colou?r|premium|reprint)$q$;
  -- What every tag below ends in. The two patterns that take a tag off try each space of the title, half of the time
  -- a key takes; one title in eight ends like this, so the others do without them. A new tag needs its ending here.
  tag_end constant text := $q$(?:\)|সাদা|নিউজ|নিউজপ্রিন্ট|অফসেট|ডিমাই|প্রিমিযাম|হোযাইট|ব্যাক|সংস্কর[ণন]|edition|অখণ্ড|অখন্ড|সম্পূর্ণ|সম্পুর্ণ)\s*$$q$;
  tag text;
BEGIN
  tag := '(?:\(\s*(?:সাদা|নিউজ|নিউজপ্রিন্ট|অফসেট|ডিমাই|প্রিমিযাম|হোযাইট|পেপার ?ব্যাক|রঙিন|বোর্ড[^)]*|রকমারি কালেকশন|[^)]*পুরস্কারপ্রাপ্ত[^)]*'
      || '|অখণ্ড|অখন্ড|সম্পূর্ণ|সম্পুর্ণ|সকল খণ্ড একত্রে|সকল খন্ড একত্রে|শোভন|hb|বাংলা|bengali|bangla|in bengali'
      || '|complete|unabridged|complete and unabridged|অনুবাদ|অনূদিত|[^)]*copies sold[^)]*|[^)]*best ?sell[^)]*|nobel prize winner.?s'
      || '|(?:' || bn_q || '\s*){1,4}সংস্কর[ণন]|(?:' || en_q || '[\s-]+){1,4}edition'
      || ')\s*\)'
      -- a paper / size / binding word after a dash or slash ("আর রাহীকুল মাখতূম - অফসেট", "খাবনামা/সাদা"),
      -- never bare ("কলঙ্কের রং সাদা", "ব্রেকিং নিউজ" are titles)
      || '|[-–—/]\s*(?:সাদা|নিউজ|নিউজপ্রিন্ট|অফসেট|ডিমাই|প্রিমিযাম|হোযাইট|পেপার ?ব্যাক)'
      || '|(?:[-–—,:|]\s*|\s)(?:' || bn_q || '\s*){1,4}সংস্কর[ণন]'
      || '|(?:[-–—,:|]\s*|\s)(?:' || en_q || '[\s-]+){1,4}edition'
      || '|\s(?:অখণ্ড|অখন্ড|সম্পূর্ণ|সম্পুর্ণ)'
      || ')';
  -- the same words right after a parenthesis: "মোকসুদুল মো’মিনীন (১-৩ খণ্ড) সাদা" = "… (১-৩ খণ্ড) নিউজ"
  s := regexp_replace(s, '\)\s*(?:সাদা|নিউজ|নিউজপ্রিন্ট|অফসেট|ডিমাই|প্রিমিযাম|হোযাইট)\s*$', ')');
  FOR i IN 1..2 LOOP
    IF s ~* tag_end THEN
      s := regexp_replace(s, '^(.*\S)\s*' || tag || '\s*$', '\1', 'i');
    END IF;
    s := regexp_replace(s, '(\S)[\s\-–—,:|]+$', '\1');   -- separator left behind ("X: A Novel - 2nd Edition")
    -- novel tag (same rule as text.strip_subtitle_tag): ": A Novel", "- A Novel", "(Novel)",
    -- "(উপন্যাস)", ": উপন্যাস"; never a bare "… a novel" / "… উপন্যাস", nor after a collection
    -- or volume word (রচনাবলী ১ম খণ্ড (উপন্যাস) names a sub-volume)
    IF s ~* '(?:\)|a novel|উপন্যাস)\s*$' AND s !~* '(?:সমগ্র|রচনাবলী|রচনাবলি|রচনাসমগ্র|সংকলন|অমনিবাস|খণ্ড|খন্ড|collection|omnibus)\S*\s*(?:[:|\-–—]\s*)?\(?\s*উপন্যাস\s*\)?\s*$' THEN
      s := regexp_replace(s, '^(.*\S)\s*(?:\(\s*(?:an? )?novel\s*\)|(?:[:\-–—,|]|\.{2,}|…)\s*a novel|\(\s*উপন্যাস\s*\)'
                          || '|(?:[:|]|\s[-–—])\s*উপন্যাস)\s*$', '\1', 'i');
    END IF;
  END LOOP;
  -- volume 2/1 is not volume 21: norm() drops the slash, so a letter stands in for it
  s := regexp_replace(s, '((?:ভলিউম|ভলিযম|ভল্যুম|\yvol(?:ume)?)[\s\-–—:.]*[০-৯0-9]+)\s*/\s*(?=[০-৯0-9])', '\1x', 'gi');
  s := catalog.norm(s);                    -- lower case, digits, zero-width, punctuation → space
  IF s IS NULL THEN RETURN NULL; END IF;
  s := ' ' || s || ' ';
  s := regexp_replace(s, '্(?= )', '', 'g');                                   -- word-final hasanta
  s := regexp_replace(s, ' (?:দি|দ্যা|দা(?! ভিঞ্চি| ভিন্সি))(?= )', ' দ্য', 'g');  -- "the"
  s := regexp_replace(s, ' (?:অফ|অভ)(?= )', ' অব', 'g');                          -- "of"
  s := regexp_replace(s, ' (?:অ্যান্ড|এ্যান্ড|অ্যাণ্ড|এণ্ড)(?= )', ' এন্ড', 'g');  -- "and"
  s := replace(s, 'খন্ড', 'খণ্ড');
  s := replace(replace(s, 'ভলিযম', 'ভলিউম'), 'ভল্যুম', 'ভলিউম');   -- ভলিয়ম / ভল্যুম = ভলিউম
  s := regexp_replace(s, ' প্রথম(?= (?:খণ্ড|পর্ব|ভাগ) )', ' 1ম', 'g');
  s := regexp_replace(s, ' দ্বিতীয(?= (?:খণ্ড|পর্ব|ভাগ) )', ' 2য', 'g');
  s := regexp_replace(s, ' তৃতীয(?= (?:খণ্ড|পর্ব|ভাগ) )', ' 3য', 'g');
  s := regexp_replace(s, ' চতুর্থ(?= (?:খণ্ড|পর্ব|ভাগ) )', ' 4র্থ', 'g');
  s := regexp_replace(s, ' পঞ্চম(?= (?:খণ্ড|পর্ব|ভাগ) )', ' 5ম', 'g');
  s := regexp_replace(s, '^ (?:দ্য|the|a|an) (?=\S)', ' ');                    -- leading article
  s := replace(replace(s, ' ', ''), 'ঙ্', 'ং');
  s := replace(s, 'য্যা', 'যা');            -- য়্যা = য়া (ভেজিটেরিয়্যান = ভেজিটেরিয়ান; nukta already gone)
  RETURN nullif(translate(s, 'ীূঈঊঙৎণষসঁঃ', 'িুইউংতনশশ'), '');
END
$fn$;

-- Bangla/Latin digits, hyphens, spaces → ISBN-13 (validated), else NULL.
CREATE OR REPLACE FUNCTION catalog.isbn13(t text) RETURNS text
  LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE STRICT AS $$
DECLARE
  s text := upper(regexp_replace(translate(t, '০১২৩৪৫৬৭৮৯', '0123456789'), '[^0-9Xx]', '', 'g'));
  i int; sum int := 0; d int;
BEGIN
  IF length(s) = 10 THEN
    FOR i IN 1..9 LOOP
      IF substr(s, i, 1) !~ '[0-9]' THEN RETURN NULL; END IF;
      sum := sum + (11 - i) * substr(s, i, 1)::int;
    END LOOP;
    d := CASE WHEN substr(s, 10, 1) = 'X' THEN 10 ELSE substr(s, 10, 1)::int END;
    IF (sum + d) % 11 <> 0 THEN RETURN NULL; END IF;
    s := '978' || substr(s, 1, 9);
    sum := 0;
    FOR i IN 1..12 LOOP sum := sum + substr(s, i, 1)::int * CASE WHEN i % 2 = 1 THEN 1 ELSE 3 END; END LOOP;
    RETURN s || ((10 - sum % 10) % 10)::text;
  ELSIF length(s) = 13 AND s ~ '^97[89][0-9]{10}$' THEN
    FOR i IN 1..12 LOOP sum := sum + substr(s, i, 1)::int * CASE WHEN i % 2 = 1 THEN 1 ELSE 3 END; END LOOP;
    IF (10 - sum % 10) % 10 <> substr(s, 13, 1)::int THEN RETURN NULL; END IF;
    RETURN s;
  END IF;
  RETURN NULL;
END $$;

-- ───────────────────────── raw ─────────────────────────

CREATE TABLE IF NOT EXISTS raw.record (
  source        text        NOT NULL,          -- nanl | rokomari | ol_edition | ol_work | ol_author
  source_id     text        NOT NULL,
  data          jsonb       NOT NULL,
  content_hash  text        NOT NULL,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  fetched_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (source, source_id)
);

-- Resumable crawl progress (e.g. last NANL list page done).
CREATE TABLE IF NOT EXISTS raw.crawl_state (
  source     text PRIMARY KEY,
  state      jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ───────────────────────── catalog (worked out from the core) ─────────────────────────

-- Persistent: natural key → stable id. Never truncated.
CREATE TABLE IF NOT EXISTS catalog.key_map (
  entity_type text NOT NULL,                     -- work | edition | person | publisher
  natural_key text NOT NULL,
  id          uuid NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (entity_type, natural_key)
);
CREATE INDEX IF NOT EXISTS key_map_id ON catalog.key_map (id);

-- Persistent: ids retired by a merge keep resolving.
CREATE TABLE IF NOT EXISTS catalog.redirect (
  entity_type text NOT NULL,
  old_id      uuid PRIMARY KEY,
  new_id      uuid NOT NULL,
  reason      text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Persistent: human edits (librarians, publishers). Applied last; always win.
CREATE TABLE IF NOT EXISTS catalog.override (
  id          bigserial PRIMARY KEY,
  entity_type text  NOT NULL,
  entity_id   uuid  NOT NULL,
  field       text  NOT NULL,
  value       jsonb,
  editor      text  NOT NULL,
  note        text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS override_entity ON catalog.override (entity_type, entity_id);

-- Persistent: uncertain matches for a human to decide.
CREATE TABLE IF NOT EXISTS catalog.review_queue (
  id         bigserial PRIMARY KEY,
  kind       text  NOT NULL,                     -- person_link | publisher_link | isbn_conflict
  dedupe_key text  NOT NULL UNIQUE,
  payload    jsonb NOT NULL,
  status     text  NOT NULL DEFAULT 'open',      -- open | accepted | rejected
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_by text,
  decided_at timestamptz
);

-- Worked out from core and the sources (docs/catalog/overview.md): never written by hand ↓

CREATE TABLE IF NOT EXISTS catalog.person (
  id           uuid PRIMARY KEY,
  name_bn      text,
  name_rom     text,
  born         int,
  died         int,
  wikidata_qid text,
  ol_key       text
);

CREATE TABLE IF NOT EXISTS catalog.publisher (
  id      uuid PRIMARY KEY,
  name_bn text,
  name_en text
);

CREATE TABLE IF NOT EXISTS catalog.work (
  id          uuid PRIMARY KEY,
  title       text NOT NULL,                     -- display title, original script
  title_rom   text,
  subtitle    text,
  orig_lang   text,
  orig_title  text,
  first_year  int,
  series      text,
  series_pos  numeric,
  extra       jsonb NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS catalog.edition (
  id           uuid PRIMARY KEY,
  work_id      uuid NOT NULL REFERENCES catalog.work(id) DEFERRABLE INITIALLY DEFERRED,
  isbn13       text UNIQUE,
  title        text NOT NULL,
  title_rom    text,
  subtitle     text,
  publisher_id uuid REFERENCES catalog.publisher(id) DEFERRABLE INITIALLY DEFERRED,
  pub_year     int,
  pub_date     date,
  edition_stmt text,
  pages        int,
  lang         text,                             -- ISO 639-1 where known: bn, en …
  format       text,
  price_bdt    numeric(10,2),
  price_date   date,
  extra        jsonb NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS edition_work ON catalog.edition (work_id);
CREATE INDEX IF NOT EXISTS edition_publisher ON catalog.edition (publisher_id);

CREATE TABLE IF NOT EXISTS catalog.contribution (
  edition_id uuid NOT NULL REFERENCES catalog.edition(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
  person_id  uuid NOT NULL REFERENCES catalog.person(id) DEFERRABLE INITIALLY DEFERRED,
  role       text NOT NULL,                      -- author | translator | editor | illustrator
  position   int  NOT NULL DEFAULT 0,
  PRIMARY KEY (edition_id, person_id, role)
);
CREATE INDEX IF NOT EXISTS contribution_person ON catalog.contribution (person_id);

CREATE TABLE IF NOT EXISTS catalog.alias (
  entity_type text NOT NULL,
  entity_id   uuid NOT NULL,
  text        text NOT NULL,
  norm        text NOT NULL,
  kind        text NOT NULL DEFAULT 'variant',   -- variant | romanized | typo | series
  PRIMARY KEY (entity_type, entity_id, norm)
);
CREATE INDEX IF NOT EXISTS alias_norm_trgm ON catalog.alias USING gin (norm gin_trgm_ops);

CREATE TABLE IF NOT EXISTS catalog.identifier (
  entity_type text NOT NULL,
  entity_id   uuid NOT NULL,
  scheme      text NOT NULL,                     -- nanl | rokomari_id | ol_edition | ol_work | ol_author | wikidata | isbn13_alt | isbn_claimed
  value       text NOT NULL,
  PRIMARY KEY (entity_type, entity_id, scheme, value)
);
CREATE INDEX IF NOT EXISTS identifier_lookup ON catalog.identifier (scheme, value);

CREATE TABLE IF NOT EXISTS catalog.subject (
  work_id uuid NOT NULL,
  subject text NOT NULL,                         -- raw subject/category text; mapped to our genres later
  source  text NOT NULL,
  PRIMARY KEY (work_id, subject, source)
);

-- Genres a book gets beyond its categories, and categories that are wrong for it (genres.py, docs/catalog/types.md "Genres").
-- Permanent; serving.book_search applies the live rows, following merges.
CREATE TABLE IF NOT EXISTS catalog.work_genre (
  work_id    uuid NOT NULL,                      -- catalog.work at write time (follow catalog.redirect)
  action     text NOT NULL CHECK (action IN ('add', 'drop')),
  subject    text NOT NULL,                      -- add: 'Boi-O genre: <slug>'; drop: a raw category, or the marker the rules may not add
  basis      text NOT NULL,                      -- lc | title | author | votes | checked
  tag        text NOT NULL,                      -- run: rule:genres-<n>, or a hand-checked run (ai:…, librarian)
  note       text,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  PRIMARY KEY (work_id, action, subject, tag)
);

CREATE TABLE IF NOT EXISTS catalog.cover (
  edition_id uuid NOT NULL,
  source     text NOT NULL,                      -- openlibrary | rokomari | publisher | user | generated
  url        text NOT NULL,
  rights     text NOT NULL,                      -- open | display_low_res | licensed | user_attested
  PRIMARY KEY (edition_id, source)
);
-- Our stored copy of the cover (key of clean.cover_file, 019_covers.sql); set by covers.apply (D-061).
ALTER TABLE catalog.cover ADD COLUMN IF NOT EXISTS file text;

-- Which source supplied each field value (for audits and re-ranking sources).
CREATE TABLE IF NOT EXISTS catalog.field_source (
  entity_type text NOT NULL,
  entity_id   uuid NOT NULL,
  field       text NOT NULL,
  source      text NOT NULL,
  source_id   text,
  PRIMARY KEY (entity_type, entity_id, field)
);


-- ───────────────────────── additions 2026-12-09 ─────────────────────────
-- The displayed description (chosen from catalog.description by formulas.py). Always shown
-- with "Source: <description_source>" linked to description_url.
ALTER TABLE catalog.work ADD COLUMN IF NOT EXISTS description        text;
ALTER TABLE catalog.work ADD COLUMN IF NOT EXISTS description_source text;   -- openlibrary | wikipedia | publisher | community
ALTER TABLE catalog.work ADD COLUMN IF NOT EXISTS description_url    text;   -- attribution link

-- Every description candidate, one per work and source (remade with the page). Which ones the
-- app shows is decided in formulas.py (DISPLAY_DESCRIPTION_SOURCES) and copied to catalog.work.
CREATE TABLE IF NOT EXISTS catalog.description (
  work_id uuid NOT NULL,
  source  text NOT NULL,                        -- wikipedia | openlibrary | rokomari
  lang    text,
  text    text NOT NULL,
  url     text,                                 -- attribution link (article, work, product page)
  license text,                                 -- e.g. 'CC BY-SA 4.0' for Wikipedia; NULL = unknown/not cleared
  PRIMARY KEY (work_id, source)
);

-- Where to buy + list price per seller (Rokomari for now). Price can be stale: seen_at says when.
CREATE TABLE IF NOT EXISTS catalog.offer (
  edition_id uuid NOT NULL,
  seller     text NOT NULL,                     -- rokomari
  url        text,                              -- product page, NULL if unknown
  price_bdt  numeric(10,2),
  seen_at    date,                              -- date the price was observed (not our load date)
  PRIMARY KEY (edition_id, seller)
);

-- ───────────────────────── additions 2026-12-10 ─────────────────────────
-- Links between works that stay separate (remade with the page). kind 'adaptation_of': work_id is
-- an adaptation (detail: graphic_novel | comic | abridged | young_readers | dramatization) of
-- related_work_id. Translations are NOT here: they are editions of the same work
-- (serving.work_translation groups them).
CREATE TABLE IF NOT EXISTS catalog.work_relation (
  work_id         uuid NOT NULL,
  related_work_id uuid NOT NULL,
  kind            text NOT NULL,                 -- adaptation_of
  detail          text,
  PRIMARY KEY (work_id, related_work_id, kind)
);
CREATE INDEX IF NOT EXISTS work_relation_related ON catalog.work_relation (related_work_id);
-- catalog.work.orig_title / orig_lang (columns above) are worked out with the page.

-- ───────────────────────── additions 2026-12-11 ─────────────────────────
-- Where the app may show a work (docs/catalog/types.md "Visibility"; worked out with the page; a person's value wins):
--   listed   everywhere (Discover, rails, browse, author/publisher lists, search)
--   unlisted search (ranked low) and ISBN scan only: Arabic/Urdu titles, exam guides and textbooks,
--            Open Library-only books with no Bangladeshi ISBN and no Bangla edition
--   hidden   nowhere (book page 404): titles in other scripts (Korean, Chinese …) unless verified + popular
-- kind_hint: the book's type (docs/catalog/taking-in.md "What we list"): NULL = book · scripture · academic (Study) · reference · report · periodical
--            · controversial (author's page only, read in private) · offensive (hidden).
-- quiet: kept out of Discover one by one (a promised cure, an explicit romance, a dispute); search and the author's page still show it.
-- together: one volume of separate works by different writers (docs/catalog/types.md "Anthologies"): nobody's own book.
ALTER TABLE catalog.work ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'listed';
ALTER TABLE catalog.work ADD COLUMN IF NOT EXISTS kind_hint  text;
ALTER TABLE catalog.work ADD COLUMN IF NOT EXISTS quiet      boolean NOT NULL DEFAULT false;
ALTER TABLE catalog.work ADD COLUMN IF NOT EXISTS together   boolean NOT NULL DEFAULT false;
-- Also in 009_publisher_profile.sql; here because 002_serving.sql (run before 009) reads it.
ALTER TABLE catalog.publisher ADD COLUMN IF NOT EXISTS verified boolean NOT NULL DEFAULT false;

-- ───────────────────────── serving ─────────────────────────
-- Defined in 002_serving.sql so it can be dropped/recreated freely.
