-- Boi-O application schema: DRAFT v0 (docs/08-data-architecture.md, D-024 proposed).
-- Everything readers and partners write. The book catalog (schemas raw / catalog / serving)
-- is separate and is replaced by a schema swap on every snapshot load (docs/deploy-catalog.md).
--
-- Conventions
--   * One PostgreSQL database, one schema per bounded context:
--       identity · library · social · community · market · partner · content · play · billing · ops
--   * Ids: uuid. The app generates UUIDv7 (time-ordered, good index locality); the default is a
--     safety net. Postgres 18 has uuidv7() built in.
--   * Catalog references (work_id, person_id, publisher_id, edition_id) are plain uuid columns
--     WITHOUT foreign keys: the catalog tables are swapped monthly. ops.reconcile_catalog_ids()
--     follows catalog.redirect after each load.
--   * Small vocabularies: text + CHECK (easy to extend in a migration), not CREATE TYPE … ENUM.
--   * Ratings: smallint 1..10 = half stars (0.5..5.0). No floats.
--   * Money: integer taka (BDT) for prices users type; numeric(12,2) for charges and ledgers.
--   * Time: timestamptz everywhere; "date" only for calendar facts (finished on, due on).
--   * Public user content is soft-deleted (deleted_at); private rows are hard-deleted.
--   * Counters shown on pages are stored and kept by triggers in the same transaction;
--     ops.recount_* jobs rebuild them nightly to repair drift.
--
-- Validate: psql -v ON_ERROR_STOP=1 -f db/schema/app-v0-draft.sql  (on an empty database)

CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE SCHEMA IF NOT EXISTS identity;
CREATE SCHEMA IF NOT EXISTS library;
CREATE SCHEMA IF NOT EXISTS social;
CREATE SCHEMA IF NOT EXISTS community;
CREATE SCHEMA IF NOT EXISTS market;
CREATE SCHEMA IF NOT EXISTS partner;
CREATE SCHEMA IF NOT EXISTS content;
CREATE SCHEMA IF NOT EXISTS play;
CREATE SCHEMA IF NOT EXISTS billing;
CREATE SCHEMA IF NOT EXISTS ops;

-- ════════════════════════════════════════════════════════════════════════════
-- identity: accounts, login, membership, consent, roles
-- ════════════════════════════════════════════════════════════════════════════

CREATE TABLE identity.app_user (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  handle        citext UNIQUE,                       -- /u/<handle>; NULL until the profile step
  display_name  text,
  bio           text   CHECK (length(bio) <= 300),
  location      text,                                -- free text shown on the profile
  district      text,                                -- optional, for "near you" and partner aggregates (D-025)
  age_band      text CHECK (age_band IN ('13-17', '18-24', '25-34', '35-44', '45-54', '55+')),   -- optional (D-025)
  avatar_key    text,                                -- object-storage key, not a URL
  banner        text,                                -- palette id
  is_private    boolean NOT NULL DEFAULT false,      -- D-018: follow needs approval, counts only
  show_activity boolean NOT NULL DEFAULT true,       -- my logs appear in followers' Activity
  lang          text    NOT NULL DEFAULT 'bn' CHECK (lang IN ('bn', 'en')),
  is_demo       boolean NOT NULL DEFAULT false,      -- seeded demo readers; reset script deletes them
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz,                         -- account closed: profile hidden, data purged by job
  CONSTRAINT handle_format CHECK (handle ~ '^[a-z0-9_.]{3,30}$')
);
CREATE INDEX app_user_search ON identity.app_user
  USING gin ((coalesce(handle::text, '') || ' ' || coalesce(display_name, '')) gin_trgm_ops)
  WHERE deleted_at IS NULL;

-- Old handles keep redirecting for a while after a rename.
CREATE TABLE identity.handle_history (
  handle     citext PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  retired_at timestamptz NOT NULL DEFAULT now()
);

-- Login. Phone is stored only as a hash (plus last 3 digits for display).
CREATE TABLE identity.credential (
  user_id         uuid PRIMARY KEY REFERENCES identity.app_user ON DELETE CASCADE,
  phone_hash      text UNIQUE NOT NULL,              -- sha256 of 8801XXXXXXXXX (later: HMAC with a server key)
  phone_last3     text NOT NULL,
  password_hash   text,                              -- scrypt$salt$key
  session_version int  NOT NULL DEFAULT 0,           -- bump = sign out every device
  updated_at      timestamptz NOT NULL DEFAULT now()
);

-- Carrier / payment-provider membership. Provider-neutral: one row per provider account.
CREATE TABLE identity.membership (
  user_id        uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  provider       text NOT NULL,                      -- 'applink', later others
  subscriber_ref text NOT NULL,                      -- opaque, may be masked
  status         text NOT NULL,                      -- provider status, e.g. REGISTERED
  membership     text NOT NULL CHECK (membership IN ('active', 'pending', 'blocked', 'inactive')),
  status_at      timestamptz NOT NULL DEFAULT now(),
  status_source  text NOT NULL CHECK (status_source IN ('otp', 'notification', 'cancel', 'lookup')),
  PRIMARY KEY (user_id, provider),
  UNIQUE (provider, subscriber_ref)
);

-- Provider notifications, recorded before a user matches (D-020). Keys hashed.
CREATE TABLE identity.provider_event (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  provider       text NOT NULL,
  subscriber_key text NOT NULL,                      -- hash
  status         text NOT NULL,
  provider_ts    text NOT NULL,                      -- as sent; used to drop duplicates / out-of-order
  received_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, subscriber_key, provider_ts, status)
);
CREATE INDEX provider_event_lookup ON identity.provider_event (provider, subscriber_key, received_at DESC);

-- Every opt-in is kept (D-020), append-only. Also SMS offer opt-ins (D-022).
CREATE TABLE identity.consent (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('membership', 'offer_sms', 'terms', 'privacy')),
  granted    boolean NOT NULL,                       -- false = withdrawn
  channel    text NOT NULL,                          -- web | sms
  amount     text,                                   -- charge shown at the time
  frequency  text,
  text_version text,                                 -- which wording the reader saw
  at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX consent_user ON identity.consent (user_id, kind, at DESC);

-- Roles granted by staff (catalog librarian/admin) or by an approved partner application.
CREATE TABLE identity.user_role (
  user_id    uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  role       text NOT NULL CHECK (role IN ('admin', 'librarian', 'moderator', 'author', 'publisher')),
  scope_id   uuid,                                   -- author/publisher: catalog person/publisher id
  granted_by uuid REFERENCES identity.app_user ON DELETE SET NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE NULLS NOT DISTINCT (user_id, role, scope_id)
);

-- Per-account preferences that should follow the reader across devices.
CREATE TABLE identity.user_settings (
  user_id    uuid PRIMARY KEY REFERENCES identity.app_user ON DELETE CASCADE,
  prefs      jsonb NOT NULL DEFAULT '{}',            -- theme, a11y, market tab … (UI only, never queried)
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Short-lived security state (OTP flows, rate limits). UNLOGGED: fast, not replicated,
-- emptied on crash, which is acceptable for this data. Replaced by Redis when the app scales out.
CREATE UNLOGGED TABLE identity.ephemeral (
  key        text PRIMARY KEY,                       -- 'otp:<ref>', 'rl:login:<phone_hash>' …
  value      jsonb NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX ephemeral_expiry ON identity.ephemeral (expires_at);

-- ════════════════════════════════════════════════════════════════════════════
-- library: reading status, ratings, logs/reviews, sessions, notes, goals
-- ════════════════════════════════════════════════════════════════════════════

-- One row per reader × work (Goodreads model: everything is per work, never per edition).
-- Source of truth for the reader's CURRENT rating, which is what aggregates count.
-- "work_id" here and in log/highlight is a ratable title: a catalog work OR an audiobook
-- (content.audiobook.id). Both are UUIDs from one space; content.title_item tells them apart.
CREATE TABLE library.entry (
  user_id       uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  work_id       uuid NOT NULL,                       -- catalog.work or content.audiobook (no FK, see header)
  status        text CHECK (status IN ('want', 'reading', 'read', 'not_finished')),   -- NULL = only owned/notes/rating
  current_page  int  NOT NULL DEFAULT 0 CHECK (current_page >= 0),
  last_progress_at timestamptz,                      -- no progress: prompt at 30 days, not_finished at 60 (D-027)
  rating        smallint CHECK (rating BETWEEN 1 AND 10),
  favourite_pos smallint CHECK (favourite_pos BETWEEN 1 AND 10),      -- Favourite 10, in order
  is_owned      boolean NOT NULL DEFAULT false,
  edition_id    uuid,                                -- optional: the copy I read/own
  copy_pages    int CHECK (copy_pages BETWEEN 1 AND 100000),  -- its length: the edition's, or typed by me (D-072)
  started_at    date,
  finished_at   date,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, work_id)
);
CREATE UNIQUE INDEX entry_favourite_slot ON library.entry (user_id, favourite_pos) WHERE favourite_pos IS NOT NULL;
CREATE INDEX entry_user_status ON library.entry (user_id, status, updated_at DESC);
CREATE INDEX entry_work_reading ON library.entry (work_id) WHERE status = 'reading';
CREATE INDEX entry_user_owned ON library.entry (user_id, updated_at DESC) WHERE is_owned;
CREATE INDEX entry_stale_reading ON library.entry (last_progress_at) WHERE status = 'reading';   -- nightly not_finished job

-- A log = "I read it" (Letterboxd diary entry). A review = a log with text. Re-reads add logs.
CREATE TABLE library.log (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  work_id     uuid NOT NULL,
  rating      smallint CHECK (rating BETWEEN 1 AND 10),   -- rating at the time of this log
  review      text CHECK (length(review) <= 5000),
  has_spoiler boolean NOT NULL DEFAULT false,
  is_reread   boolean NOT NULL DEFAULT false,
  finished_on date,                                       -- NULL = no date given
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz,
  hidden_at   timestamptz,                                -- auto-hidden after 3 reports, pending review (D-026)
  heart_count int NOT NULL DEFAULT 0,                     -- popularity; trigger on library.log_heart
  comment_count int NOT NULL DEFAULT 0,                   -- trigger on community.comment (target_type 'log')
  comments_off boolean NOT NULL DEFAULT false,            -- the reviewer can turn comments off
  CONSTRAINT spoiler_needs_text CHECK (NOT has_spoiler OR review IS NOT NULL)
);
CREATE INDEX log_user_recent ON library.log (user_id, created_at DESC, id DESC) WHERE deleted_at IS NULL;
CREATE INDEX log_work_reviews ON library.log (work_id, created_at DESC, id DESC)
  WHERE review IS NOT NULL AND deleted_at IS NULL;
-- Book page, reviews "Most popular": keyset on (heart_count, id).
CREATE INDEX log_work_reviews_popular ON library.log (work_id, heart_count DESC, id DESC)
  WHERE review IS NOT NULL AND deleted_at IS NULL AND hidden_at IS NULL;
CREATE INDEX log_user_finished ON library.log (user_id, finished_on) WHERE deleted_at IS NULL;

-- Highlights: a short quote or passage from a book (D-027). Short by design (D-026):
-- 400 characters and 60 words; at most 50 per reader per book (checked by the app + nightly audit).
CREATE TABLE library.highlight (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  work_id     uuid NOT NULL,
  edition_id  uuid,
  page        int CHECK (page > 0),
  body        text NOT NULL CHECK (length(body) BETWEEN 1 AND 400
                AND cardinality(regexp_split_to_array(btrim(body), '\s+')) <= 60),
  note        text CHECK (length(note) <= 500),
  has_spoiler boolean NOT NULL DEFAULT false,
  source      text NOT NULL DEFAULT 'typed' CHECK (source IN ('typed', 'scan')),   -- scan = on-device text recognition
  -- public: on the profile, the book's page, Browse and Activity (still subject to account privacy
  -- and blocks via social.can_view). private: only the owner sees it; no activity row is written.
  visibility  text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'private')),
  heart_count int NOT NULL DEFAULT 0,                     -- popularity; trigger on library.highlight_heart
  created_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz,
  hidden_at   timestamptz
);
CREATE INDEX highlight_user_recent ON library.highlight (user_id, created_at DESC, id DESC) WHERE deleted_at IS NULL;
-- Other readers' highlights of one book, and the Browse feed: public rows only.
CREATE INDEX highlight_work_recent ON library.highlight (work_id, created_at DESC, id DESC)
  WHERE deleted_at IS NULL AND hidden_at IS NULL AND visibility = 'public';
CREATE INDEX highlight_public_recent ON library.highlight (created_at DESC, id DESC)
  WHERE deleted_at IS NULL AND hidden_at IS NULL AND visibility = 'public';
CREATE INDEX highlight_work_popular ON library.highlight (work_id, heart_count DESC, id DESC)
  WHERE deleted_at IS NULL AND hidden_at IS NULL AND visibility = 'public';

-- Hearts (D-027): one per reader per review or highlight; the counts are the popularity metric.
-- Two small tables with real FKs rather than one polymorphic table. Not on your own items (app check).
CREATE TABLE library.log_heart (
  user_id    uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  log_id     uuid NOT NULL REFERENCES library.log ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (log_id, user_id)
);
CREATE INDEX log_heart_user ON library.log_heart (user_id, created_at DESC);
CREATE TABLE library.highlight_heart (
  user_id      uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  highlight_id uuid NOT NULL REFERENCES library.highlight ON DELETE CASCADE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (highlight_id, user_id)
);
CREATE INDEX highlight_heart_user ON library.highlight_heart (user_id, created_at DESC);

CREATE TABLE library.reading_session (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  work_id    uuid NOT NULL,
  read_on    date NOT NULL,                          -- reader's local date (Asia/Dhaka)
  pages      int  NOT NULL DEFAULT 0 CHECK (pages >= 0),
  minutes    int  NOT NULL DEFAULT 0 CHECK (minutes >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX session_user_day ON library.reading_session (user_id, read_on DESC);

CREATE TABLE library.note (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  work_id    uuid NOT NULL,
  page       int,
  body       text NOT NULL CHECK (length(body) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX note_user_work ON library.note (user_id, work_id, created_at DESC);

CREATE TABLE library.goal (
  user_id       uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  year          smallint NOT NULL,
  books         int,
  books_month   int,
  pages         int,
  daily_minutes int,
  PRIMARY KEY (user_id, year)
);

-- Aggregates per work, shown on every book card. Kept by triggers (below).
-- Hot-row note: at high write rates move to delta rows + periodic roll-up (doc §7).
CREATE TABLE library.work_stats (
  work_id       uuid PRIMARY KEY,
  rating_count  int    NOT NULL DEFAULT 0,
  rating_sum    bigint NOT NULL DEFAULT 0,           -- in half stars; avg = sum / count / 2
  rating_hist   int[]  NOT NULL DEFAULT '{0,0,0,0,0,0,0,0,0,0}',  -- index 1..10 = 0.5..5.0
  reading_now   int    NOT NULL DEFAULT 0,
  read_count    int    NOT NULL DEFAULT 0,
  want_count    int    NOT NULL DEFAULT 0,
  review_count  int    NOT NULL DEFAULT 0,
  highlight_count int  NOT NULL DEFAULT 0,
  not_finished_count int NOT NULL DEFAULT 0,
  activity_7d   int    NOT NULL DEFAULT 0,           -- "Popular this week"; set by a job
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX work_stats_popular ON library.work_stats (activity_7d DESC);

-- Per-reader counters for profile headers and leaderboards. Kept by triggers.
CREATE TABLE library.user_stats (
  user_id         uuid PRIMARY KEY REFERENCES identity.app_user ON DELETE CASCADE,
  books_read      int NOT NULL DEFAULT 0,
  reviews         int NOT NULL DEFAULT 0,
  followers       int NOT NULL DEFAULT 0,
  following       int NOT NULL DEFAULT 0,
  pending_requests int NOT NULL DEFAULT 0,           -- bell dot
  streak_days     int NOT NULL DEFAULT 0,            -- set on session insert
  streak_last_day date,
  xp              int NOT NULL DEFAULT 0,
  highlights      int NOT NULL DEFAULT 0,
  quiz_streak     int NOT NULL DEFAULT 0,            -- consecutive daily quizzes
  quiz_last_day   date,
  seller_deals    int NOT NULL DEFAULT 0,
  seller_rating_sum int NOT NULL DEFAULT 0,
  seller_rating_n   int NOT NULL DEFAULT 0
);

-- ════════════════════════════════════════════════════════════════════════════
-- social: follows, blocks, shelves (lists), activity stream
-- ════════════════════════════════════════════════════════════════════════════

CREATE TABLE social.follow (
  follower_id uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  followee_id uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  status      text NOT NULL CHECK (status IN ('pending', 'accepted')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz,
  PRIMARY KEY (follower_id, followee_id),
  CHECK (follower_id <> followee_id)
);
CREATE INDEX follow_followee ON social.follow (followee_id, status, created_at DESC);

CREATE TABLE social.block (
  blocker_id uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);
CREATE INDEX block_blocked ON social.block (blocked_id);

-- Following authors and publishers (catalog entities; no FK).
CREATE TABLE social.entity_follow (
  user_id     uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  entity_type text NOT NULL CHECK (entity_type IN ('person', 'publisher')),
  entity_id   uuid NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, entity_type, entity_id)
);
CREATE INDEX entity_follow_target ON social.entity_follow (entity_type, entity_id);

-- Shelves = Letterboxd lists: ordered, public or private, saved (bookmarked) but never liked.
CREATE TABLE social.shelf (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id      uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  name          text NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  description   text CHECK (length(description) <= 200),
  is_public     boolean NOT NULL DEFAULT true,
  color         text NOT NULL DEFAULT 'indigo',
  cover_work_id uuid,
  book_count    int NOT NULL DEFAULT 0,
  save_count    int NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz,
  hidden_at   timestamptz                            -- auto-hidden after 3 reports (D-026)
);
CREATE INDEX shelf_owner ON social.shelf (owner_id, updated_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX shelf_popular ON social.shelf (save_count DESC, id) WHERE is_public AND deleted_at IS NULL;
CREATE INDEX shelf_search ON social.shelf USING gin ((name || ' ' || coalesce(description, '')) gin_trgm_ops)
  WHERE is_public AND deleted_at IS NULL;

CREATE TABLE social.shelf_item (
  shelf_id uuid NOT NULL REFERENCES social.shelf ON DELETE CASCADE,
  work_id  uuid NOT NULL,
  position numeric NOT NULL,                         -- fractional ranking: insert between two without renumbering
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (shelf_id, work_id)
);
CREATE INDEX shelf_item_order ON social.shelf_item (shelf_id, position);
CREATE INDEX shelf_item_work ON social.shelf_item (work_id);

CREATE TABLE social.shelf_save (
  user_id  uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  shelf_id uuid NOT NULL REFERENCES social.shelf ON DELETE CASCADE,
  saved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, shelf_id)
);
CREATE INDEX shelf_save_shelf ON social.shelf_save (shelf_id);

-- Append-only activity stream: the single source for Activity / "New from friends".
-- Fan-out on read (doc §6). Partition by month once it passes ~50 M rows.
CREATE TABLE social.activity (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id   uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  verb       text NOT NULL CHECK (verb IN ('logged', 'reviewed', 'highlighted', 'want', 'started', 'shelf_created', 'joined_club', 'author_posted')),
  work_id    uuid,
  object_id  uuid,                                   -- log id, shelf id, club id …
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz                             -- set when the object is deleted
);
CREATE INDEX activity_actor_recent ON social.activity (actor_id, created_at DESC, id DESC) WHERE deleted_at IS NULL;

-- Who may see a profile's content (books, reviews, shelves). Used by every list query.
CREATE FUNCTION social.can_view(viewer uuid, owner uuid) RETURNS boolean
  LANGUAGE sql STABLE PARALLEL SAFE AS $$
  SELECT viewer = owner OR (
    NOT EXISTS (SELECT 1 FROM social.block b
                WHERE (b.blocker_id = owner AND b.blocked_id = viewer)
                   OR (b.blocker_id = viewer AND b.blocked_id = owner))
    AND (
      NOT (SELECT u.is_private FROM identity.app_user u WHERE u.id = owner)
      OR EXISTS (SELECT 1 FROM social.follow f
                 WHERE f.follower_id = viewer AND f.followee_id = owner AND f.status = 'accepted')
    ))
$$;

-- ════════════════════════════════════════════════════════════════════════════
-- community: groups, threads, comments, book clubs, moderation
-- ════════════════════════════════════════════════════════════════════════════

CREATE TABLE community.reading_group (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug         citext UNIQUE NOT NULL,
  name         text NOT NULL CHECK (length(name) <= 60),
  about        text CHECK (length(about) <= 160),
  kind         text NOT NULL CHECK (kind IN ('topic', 'genre', 'author', 'place')),
  lit_type     text,                                 -- Fiction | Non-fiction | Poetry | Children & YA
  genre        text,
  subject_id   uuid,                                 -- author group: catalog person; place: district …
  is_private   boolean NOT NULL DEFAULT false,
  pinned       text,
  avatar_key   text,                                 -- group picture in object storage (D-028)
  -- later: cover_key, theme (D-028 keeps customisation for after launch)
  owner_id     uuid REFERENCES identity.app_user ON DELETE SET NULL,
  member_count int NOT NULL DEFAULT 0,
  last_activity_at timestamptz NOT NULL DEFAULT now(),
  created_at   timestamptz NOT NULL DEFAULT now(),
  deleted_at   timestamptz
);
CREATE INDEX group_search ON community.reading_group USING gin ((name || ' ' || coalesce(genre, '') || ' ' || coalesce(about, '')) gin_trgm_ops)
  WHERE deleted_at IS NULL;

CREATE TABLE community.group_member (
  group_id  uuid NOT NULL REFERENCES community.reading_group ON DELETE CASCADE,
  user_id   uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  role      text NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'mod', 'admin')),
  status    text NOT NULL CHECK (status IN ('requested', 'active', 'muted', 'banned')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id)
);
CREATE INDEX group_member_user ON community.group_member (user_id, status);
CREATE INDEX group_member_requests ON community.group_member (group_id, joined_at) WHERE status = 'requested';

CREATE TABLE community.thread (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id     uuid NOT NULL REFERENCES community.reading_group ON DELETE CASCADE,
  author_id    uuid REFERENCES identity.app_user ON DELETE SET NULL,
  title        text NOT NULL CHECK (length(title) <= 120),
  body         text NOT NULL CHECK (length(body) <= 1000),
  has_spoiler  boolean NOT NULL DEFAULT false,
  reply_count  int NOT NULL DEFAULT 0,
  last_reply_at timestamptz NOT NULL DEFAULT now(),
  created_at   timestamptz NOT NULL DEFAULT now(),
  deleted_at   timestamptz,
  hidden_at   timestamptz                            -- auto-hidden after 3 reports (D-026)
);
CREATE INDEX thread_group_recent ON community.thread (group_id, last_reply_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX thread_hot ON community.thread (last_reply_at DESC) WHERE deleted_at IS NULL;

-- Book clubs (D-019): one book on a weekly schedule.
CREATE TABLE community.club (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug          citext UNIQUE NOT NULL,
  name          text NOT NULL CHECK (length(name) <= 60),
  about         text,
  host_id       uuid REFERENCES identity.app_user ON DELETE SET NULL,
  official_type text CHECK (official_type IN ('person', 'publisher')),   -- verified partner's club
  official_id   uuid,
  privacy       text NOT NULL DEFAULT 'open' CHECK (privacy IN ('open', 'request')),
  cap           int CHECK (cap BETWEEN 2 AND 500),
  work_id       uuid NOT NULL,                       -- current book
  round         int  NOT NULL DEFAULT 1,             -- increments when the next book starts
  member_count  int  NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz
);
CREATE INDEX club_work ON community.club (work_id) WHERE deleted_at IS NULL;

CREATE TABLE community.club_member (
  club_id   uuid NOT NULL REFERENCES community.club ON DELETE CASCADE,
  user_id   uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  role      text NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'mod', 'host')),
  status    text NOT NULL CHECK (status IN ('requested', 'active', 'banned')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (club_id, user_id)
);
CREATE INDEX club_member_user ON community.club_member (user_id, status);

CREATE TABLE community.club_section (
  club_id uuid NOT NULL REFERENCES community.club ON DELETE CASCADE,
  round   int  NOT NULL,
  idx     int  NOT NULL,
  unit    text NOT NULL CHECK (unit IN ('ch', 'poem', 'page')),
  from_n  int  NOT NULL,
  to_n    int,                                       -- NULL = to the end
  due_on  date NOT NULL,
  PRIMARY KEY (club_id, round, idx)
);

CREATE TABLE community.club_checkin (
  club_id uuid NOT NULL,
  round   int  NOT NULL,
  idx     int  NOT NULL,
  user_id uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (club_id, round, idx, user_id),
  FOREIGN KEY (club_id, round, idx) REFERENCES community.club_section ON DELETE CASCADE
);

CREATE TABLE community.club_meeting (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id   uuid NOT NULL REFERENCES community.club ON DELETE CASCADE,
  starts_at timestamptz NOT NULL,
  mode      text NOT NULL CHECK (mode IN ('online', 'inperson')),
  place     text,
  going_count int NOT NULL DEFAULT 0
);
CREATE INDEX club_meeting_next ON community.club_meeting (club_id, starts_at);

CREATE TABLE community.meeting_rsvp (
  meeting_id uuid NOT NULL REFERENCES community.club_meeting ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  at         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (meeting_id, user_id)
);

CREATE TABLE community.club_vote (                   -- next-book poll, one changeable vote per member per round
  club_id uuid NOT NULL REFERENCES community.club ON DELETE CASCADE,
  round   int  NOT NULL,
  user_id uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  work_id uuid NOT NULL,
  at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (club_id, round, user_id)
);

CREATE TABLE community.club_read (                   -- past reads
  club_id     uuid NOT NULL REFERENCES community.club ON DELETE CASCADE,
  round       int  NOT NULL,
  work_id     uuid NOT NULL,
  finished_on date,
  PRIMARY KEY (club_id, round)
);

-- Comments on a thread, a club section, an author post or a review (log); two levels
-- (parent_id NULL = top level).
CREATE TABLE community.comment (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_type text NOT NULL CHECK (target_type IN ('thread', 'club_section', 'author_post', 'log')),
  target_id   uuid NOT NULL,                         -- thread, club (club_section), post or log id
  section_key int,                                   -- round * 1000 + idx for club_section
  parent_id   uuid REFERENCES community.comment ON DELETE CASCADE,
  author_id   uuid REFERENCES identity.app_user ON DELETE SET NULL,
  body        text NOT NULL CHECK (length(body) <= 1000),
  created_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz,
  hidden_at   timestamptz                            -- auto-hidden after 3 reports (D-026)
);
CREATE INDEX comment_target ON community.comment (target_type, target_id, section_key, created_at);

-- Reports on any user content; handled by group mods or staff.
CREATE TABLE community.report (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reporter_id uuid REFERENCES identity.app_user ON DELETE SET NULL,
  target_type text NOT NULL CHECK (target_type IN ('log', 'highlight', 'author_post', 'thread', 'comment', 'shelf', 'user', 'listing', 'group', 'club')),
  target_id   uuid NOT NULL,
  scope_group uuid,                                  -- group whose mods handle it; NULL = staff
  reason      text NOT NULL CHECK (reason IN ('spam', 'harassment', 'piracy', 'spoiler', 'other')),
  note        text,
  status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'kept', 'removed')),
  handled_by  uuid REFERENCES identity.app_user ON DELETE SET NULL,
  handled_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX report_open ON community.report (scope_group, created_at) WHERE status = 'open';

-- ════════════════════════════════════════════════════════════════════════════
-- market: used-book listings and deals (D-019, D-015)
-- ════════════════════════════════════════════════════════════════════════════

CREATE TABLE market.area (
  id      text PRIMARY KEY,                          -- 'dhanmondi'
  name_en text NOT NULL,
  name_bn text NOT NULL,
  city    text NOT NULL DEFAULT 'dhaka'
);

CREATE TABLE market.listing (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id   uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  work_id     uuid NOT NULL,
  edition_id  uuid,
  condition   text NOT NULL CHECK (condition IN ('new', 'like_new', 'good', 'acceptable')),
  price_bdt   int  NOT NULL CHECK (price_bdt > 0),
  area_id     text NOT NULL REFERENCES market.area,
  pickup      boolean NOT NULL,
  delivery    boolean NOT NULL,
  note        text CHECK (length(note) <= 200),
  photo_keys  text[] NOT NULL DEFAULT '{}' CHECK (cardinality(photo_keys) <= 4),
  status      text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'reserved', 'sold', 'withdrawn')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  hidden_at   timestamptz,                           -- auto-hidden after 3 reports (D-026)
  CHECK (pickup OR delivery)
);
CREATE INDEX listing_browse ON market.listing (created_at DESC, id DESC) WHERE status = 'active';
CREATE INDEX listing_work ON market.listing (work_id) WHERE status = 'active';
CREATE INDEX listing_area_price ON market.listing (area_id, price_bdt) WHERE status = 'active';
CREATE INDEX listing_seller ON market.listing (seller_id, status);

CREATE TABLE market.deal (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id    uuid NOT NULL REFERENCES market.listing ON DELETE CASCADE,
  buyer_id      uuid REFERENCES identity.app_user ON DELETE SET NULL,
  seller_id     uuid REFERENCES identity.app_user ON DELETE SET NULL,   -- copied: listing may change hands never, but keeps queries one-hop
  kind          text NOT NULL CHECK (kind IN ('buy', 'offer')),
  offer_bdt     int  NOT NULL CHECK (offer_bdt > 0),
  counter_bdt   int  CHECK (counter_bdt > 0),
  agreed_bdt    int,
  method        text NOT NULL CHECK (method IN ('pickup', 'delivery')),
  message       text CHECK (length(message) <= 300),
  reply         text CHECK (length(reply) <= 300),
  status        text NOT NULL DEFAULT 'waiting'
                CHECK (status IN ('waiting', 'countered', 'accepted', 'declined', 'cancelled', 'released', 'completed')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  completed_at  timestamptz
);
-- One accepted deal reserves the listing: the database enforces it.
CREATE UNIQUE INDEX deal_one_accepted ON market.deal (listing_id) WHERE status IN ('accepted', 'completed');
CREATE UNIQUE INDEX deal_one_open_per_buyer ON market.deal (listing_id, buyer_id) WHERE status IN ('waiting', 'countered');
CREATE INDEX deal_seller_inbox ON market.deal (seller_id, status, created_at DESC);
CREATE INDEX deal_buyer ON market.deal (buyer_id, created_at DESC);

CREATE TABLE market.deal_rating (
  deal_id  uuid NOT NULL REFERENCES market.deal ON DELETE CASCADE,
  rater_id uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  ratee_id uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  stars    smallint NOT NULL CHECK (stars BETWEEN 1 AND 5),
  at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (deal_id, rater_id)
);

-- ════════════════════════════════════════════════════════════════════════════
-- partner: author/publisher verification, announcements, promotions (D-013)
-- ════════════════════════════════════════════════════════════════════════════

CREATE TABLE partner.application (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  role         text NOT NULL CHECK (role IN ('author', 'publisher')),
  name         text NOT NULL CHECK (length(name) >= 2),
  link         text NOT NULL CHECK (link ~ '^https?://'),
  proof        text NOT NULL CHECK (length(proof) >= 4),
  entity_id    uuid,                                 -- catalog person/publisher, picked by staff on approval
  status       text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'withdrawn')),
  reason       text,
  decided_by   uuid REFERENCES identity.app_user ON DELETE SET NULL,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  decided_at   timestamptz
);
CREATE UNIQUE INDEX application_one_open ON partner.application (user_id, role) WHERE status = 'pending';

-- Author and publisher posts (D-027): notes, excerpts of their own work, short updates.
-- The one place with reactions: likes are public, dislikes are shown only to the author.
CREATE TABLE partner.post (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type   text NOT NULL CHECK (entity_type IN ('person', 'publisher')),
  entity_id     uuid NOT NULL,                       -- catalog person / publisher (verified owner)
  author_id     uuid REFERENCES identity.app_user ON DELETE SET NULL,
  kind          text NOT NULL CHECK (kind IN ('note', 'excerpt', 'update')),
  title         text CHECK (length(title) <= 120),
  body          text NOT NULL CHECK (length(body) <= 10000),
  work_id       uuid,                                -- excerpt: which book (own work only)
  comments_on   boolean NOT NULL DEFAULT true,
  like_count    int NOT NULL DEFAULT 0,
  dislike_count int NOT NULL DEFAULT 0,              -- never shown publicly
  comment_count int NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  edited_at     timestamptz,
  deleted_at    timestamptz,
  hidden_at     timestamptz,
  CONSTRAINT update_is_short CHECK (kind <> 'update' OR length(body) <= 280)
);
CREATE INDEX post_entity_recent ON partner.post (entity_type, entity_id, created_at DESC) WHERE deleted_at IS NULL;

CREATE TABLE partner.post_reaction (
  post_id uuid NOT NULL REFERENCES partner.post ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  value   smallint NOT NULL CHECK (value IN (-1, 1)),   -- 1 like, -1 dislike; changeable
  at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

-- Publisher page opens with Staff picks (D-027).
CREATE TABLE partner.staff_pick (
  publisher_id uuid NOT NULL,                        -- catalog publisher
  work_id      uuid NOT NULL,
  position     numeric NOT NULL,
  note         text CHECK (length(note) <= 200),
  added_by     uuid REFERENCES identity.app_user ON DELETE SET NULL,
  added_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (publisher_id, work_id)
);
CREATE INDEX staff_pick_order ON partner.staff_pick (publisher_id, position);

-- Studio Insights: audience aggregates per work, rebuilt nightly from reader profiles (D-025).
-- Buckets with fewer than 10 readers are stored as NULL and shown as "fewer than 10".
CREATE TABLE partner.work_audience (
  work_id    uuid NOT NULL,
  dimension  text NOT NULL CHECK (dimension IN ('age_band', 'district', 'month_read')),   -- one at a time, never crossed
  bucket     text NOT NULL,
  readers    int CHECK (readers IS NULL OR readers >= 10),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (work_id, dimension, bucket)
);
-- Studio "Request to add a work" / "Request removal" go to catalog.suggestion (the catalog's
-- review queue, staff decide there); no app table needed.

CREATE TABLE partner.promotion (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  publisher_id uuid NOT NULL,                        -- catalog publisher
  requested_by uuid REFERENCES identity.app_user ON DELETE SET NULL,
  plan         text NOT NULL CHECK (plan IN ('boost', 'spotlight')),
  work_id      uuid,                                 -- boost: one book
  fair_id      uuid,                                 -- spotlight: one fair
  price_bdt    int  NOT NULL,
  status       text NOT NULL DEFAULT 'requested'
               CHECK (status IN ('requested', 'invoiced', 'paid', 'active', 'ended', 'cancelled')),
  invoice_no   text UNIQUE,
  starts_at    timestamptz,
  ends_at      timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX promotion_live ON partner.promotion (plan, ends_at) WHERE status = 'active';

-- ════════════════════════════════════════════════════════════════════════════
-- content: editorial data (CMS) and the reader state attached to it
-- ════════════════════════════════════════════════════════════════════════════

CREATE TABLE content.tag (                           -- Boi-O genres (moods removed, D-027; D-028)
  id       text PRIMARY KEY,                         -- 'genre:thriller'
  kind     text NOT NULL CHECK (kind IN ('genre')),
  slug     text UNIQUE NOT NULL,                     -- URL: /genre/thriller
  label_en text NOT NULL,
  label_bn text NOT NULL,
  parent   text REFERENCES content.tag,              -- sub-genre → genre (two levels)
  sort     smallint NOT NULL DEFAULT 0
);

-- How raw catalog subjects (seller categories such as 'Poem- Bangla') map to Boi-O genres.
-- A nightly job turns these rules into content.work_tag rows with source 'subject_map'.
CREATE TABLE content.genre_subject (
  tag_id  text NOT NULL REFERENCES content.tag ON DELETE CASCADE,
  subject text NOT NULL,                             -- exact raw subject text from catalog.subject
  PRIMARY KEY (subject, tag_id)
);

CREATE TABLE content.work_tag (
  work_id uuid NOT NULL,
  tag_id  text NOT NULL REFERENCES content.tag ON DELETE CASCADE,
  source  text NOT NULL CHECK (source IN ('editorial', 'subject_map', 'crowd')),
  weight  real NOT NULL DEFAULT 1,
  PRIMARY KEY (work_id, tag_id, source)
);
CREATE INDEX work_tag_tag ON content.work_tag (tag_id, weight DESC);

-- Editorial slots: Book of the week, Boi Mela new titles, featured reviews …
CREATE TABLE content.pick (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slot      text NOT NULL,                           -- 'book_of_week', 'mela_new', 'boost'
  work_id   uuid,
  object_id uuid,
  position  int NOT NULL DEFAULT 0,
  starts_at timestamptz NOT NULL,
  ends_at   timestamptz
);
CREATE INDEX pick_slot_live ON content.pick (slot, starts_at DESC);

CREATE TABLE content.magazine_article (              -- Magazine (BN সাময়িকী, D-027)
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug         citext UNIQUE NOT NULL,
  section      text NOT NULL CHECK (section IN ('essays', 'interviews', 'lists', 'fair_diary')),
  title        jsonb NOT NULL,                       -- {"bn": …, "en": …}
  dek          jsonb,
  author_name  jsonb,
  body         jsonb NOT NULL,                       -- {"bn": [paragraphs], "en": [...]}
  minutes      int,
  published_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX article_published ON content.magazine_article (section, published_at DESC) WHERE published_at IS NOT NULL;

-- Bookmarks on editorial things: Magazine articles, publisher offers, events.
CREATE TABLE content.saved_item (
  user_id   uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  item_type text NOT NULL CHECK (item_type IN ('magazine_article', 'offer', 'event')),
  item_id   uuid NOT NULL,
  saved_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, item_type, item_id)
);

CREATE TABLE content.narrator (
  id   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name jsonb NOT NULL,
  bio  jsonb
);

-- An audiobook is its own ratable title (D-027), linked to the original work like an adaptation.
-- One recording = one row; a work can have several (e.g. public-domain classics read by
-- different narrators). Its id lives in the same id space as catalog works, so library.entry,
-- library.log, library.highlight and library.work_stats take it as work_id unchanged.
CREATE TABLE content.audiobook (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  original_work_id uuid NOT NULL,                    -- catalog work it is a recording of
  slug             citext UNIQUE NOT NULL,           -- /audio/<slug>
  title            text NOT NULL,                    -- as released; usually the original title
  relation         text NOT NULL DEFAULT 'full' CHECK (relation IN ('full', 'abridged', 'dramatised')),
  lang             text NOT NULL DEFAULT 'bn',
  publisher_id     uuid,                             -- catalog publisher, if any
  released_on      date,
  total_secs       int  NOT NULL CHECK (total_secs > 0),
  rights           text NOT NULL CHECK (rights IN ('public_domain', 'licensed', 'own')),
  status           text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'live', 'withdrawn')),
  is_demo          boolean NOT NULL DEFAULT false,   -- sample entries for the demo
  listener_count   int  NOT NULL DEFAULT 0,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audiobook_original ON content.audiobook (original_work_id) WHERE status = 'live';

CREATE TABLE content.audiobook_narrator (
  audiobook_id uuid NOT NULL REFERENCES content.audiobook ON DELETE CASCADE,
  narrator_id  uuid NOT NULL REFERENCES content.narrator ON DELETE CASCADE,
  position     int  NOT NULL DEFAULT 0,
  PRIMARY KEY (audiobook_id, narrator_id)
);
CREATE INDEX audiobook_narrator_narrator ON content.audiobook_narrator (narrator_id);

CREATE TABLE content.audio_chapter (
  audiobook_id uuid NOT NULL REFERENCES content.audiobook ON DELETE CASCADE,
  idx          int  NOT NULL,
  title        text NOT NULL,
  secs         int  NOT NULL CHECK (secs > 0),
  media_key    text NOT NULL,                        -- object storage key (S3); streamed, never in the DB
  PRIMARY KEY (audiobook_id, idx)
);

CREATE TABLE content.audio_progress (
  user_id      uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  audiobook_id uuid NOT NULL REFERENCES content.audiobook ON DELETE CASCADE,
  pos_secs     int  NOT NULL DEFAULT 0,
  speed        real NOT NULL DEFAULT 1,
  bookmarks    jsonb NOT NULL DEFAULT '[]',          -- [{at, label}], small, read whole
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, audiobook_id)
);
CREATE INDEX audio_continue ON content.audio_progress (user_id, updated_at DESC);

CREATE TABLE content.character (
  id       text PRIMARY KEY,                          -- 'himu'
  universe text NOT NULL,
  data     jsonb NOT NULL,                            -- names, tagline, traits, background, quotes (bn/en)
  aliases  text[] NOT NULL DEFAULT '{}'               -- search: one character type (merges the two mock types)
);
CREATE TABLE content.character_work (
  character_id text NOT NULL REFERENCES content.character ON DELETE CASCADE,
  work_id      uuid NOT NULL,
  PRIMARY KEY (character_id, work_id)
);
CREATE INDEX character_work_work ON content.character_work (work_id);
CREATE TABLE content.character_relation (
  from_id text NOT NULL REFERENCES content.character ON DELETE CASCADE,
  to_id   text NOT NULL REFERENCES content.character ON DELETE CASCADE,
  label   jsonb NOT NULL,
  PRIMARY KEY (from_id, to_id)
);

-- Illustrated Classics (was Stories, D-027): illustration and light animation around a classic work.
CREATE TABLE content.illustrated_classic (
  id           text PRIMARY KEY,                      -- slug
  work_id      uuid NOT NULL,                         -- the classic it tells
  title        jsonb NOT NULL,
  scenes       jsonb NOT NULL,                        -- [{id, scene, text{bn,en}, art_key}], read whole
  published_at timestamptz,
  position     int NOT NULL DEFAULT 0                 -- order of the Home rail
);
CREATE INDEX illustrated_classic_work ON content.illustrated_classic (work_id);

-- Book fairs all year (D-027): Ekushey Boi Mela, district and campus boi melas.
CREATE TABLE content.fair (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug          citext UNIQUE NOT NULL,
  name          jsonb NOT NULL,
  kind          text NOT NULL CHECK (kind IN ('ekushey', 'district', 'campus', 'publisher', 'other')),
  district      text NOT NULL,
  venue         text,
  organizer     text,
  starts_on     date NOT NULL,
  ends_on       date NOT NULL CHECK (ends_on >= starts_on),
  has_stall_map boolean NOT NULL DEFAULT false,
  is_featured   boolean NOT NULL DEFAULT false        -- shown on Home while it runs
);
CREATE INDEX fair_dates ON content.fair (ends_on, starts_on);
CREATE INDEX fair_district ON content.fair (district, starts_on);

CREATE TABLE content.event (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title       jsonb NOT NULL,
  type        text NOT NULL CHECK (type IN ('fair', 'launch', 'meetup', 'workshop', 'signing', 'club')),
  fair_id     uuid REFERENCES content.fair ON DELETE CASCADE,   -- events inside a fair
  starts_at   timestamptz NOT NULL,
  ends_at     timestamptz,
  venue       text,
  district    text,
  area_id     text REFERENCES market.area,
  map_x       real, map_y real,                      -- NULL = online
  host_type   text CHECK (host_type IN ('publisher', 'person', 'group', 'club', 'user')),
  host_id     uuid,
  seats       int,
  going_count int NOT NULL DEFAULT 0,
  price_bdt   int NOT NULL DEFAULT 0,
  about       jsonb
);
CREATE INDEX event_upcoming ON content.event (starts_at);
CREATE INDEX event_district ON content.event (district, starts_at);
CREATE INDEX event_fair ON content.event (fair_id, starts_at);

CREATE TABLE content.event_registration (
  event_id uuid NOT NULL REFERENCES content.event ON DELETE CASCADE,
  user_id  uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  status   text NOT NULL CHECK (status IN ('going', 'waitlist', 'cancelled')),
  at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, user_id)
);

CREATE TABLE content.fair_stall (
  fair_id      uuid NOT NULL REFERENCES content.fair ON DELETE CASCADE,
  publisher_id uuid NOT NULL,                        -- catalog publisher
  stall_no     text NOT NULL,
  zone         text NOT NULL,
  map_x        real, map_y real,
  PRIMARY KEY (fair_id, publisher_id)
);
CREATE INDEX fair_stall_no ON content.fair_stall (fair_id, stall_no);
CREATE TABLE content.fair_signing (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fair_id      uuid NOT NULL REFERENCES content.fair ON DELETE CASCADE,
  person_id    uuid,
  work_id      uuid,
  publisher_id uuid,
  at           timestamptz NOT NULL
);
CREATE TABLE content.fair_crowd (                    -- crowd reports, newest wins
  fair_id uuid NOT NULL REFERENCES content.fair ON DELETE CASCADE,
  zone    text NOT NULL,
  level   text NOT NULL CHECK (level IN ('low', 'medium', 'high')),
  at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fair_crowd_latest ON content.fair_crowd (fair_id, zone, at DESC);
CREATE TABLE content.fair_wishlist (
  user_id    uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  fair_id    uuid NOT NULL REFERENCES content.fair ON DELETE CASCADE,
  budget_bdt int,
  items      jsonb NOT NULL DEFAULT '[]',            -- [{work_id, price, qty}], small, read whole
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, fair_id)
);

-- ════════════════════════════════════════════════════════════════════════════
-- play: quizzes, XP, badges, leaderboards
-- ════════════════════════════════════════════════════════════════════════════

CREATE TABLE play.quiz (
  id        text PRIMARY KEY,
  title     jsonb NOT NULL,
  category  text NOT NULL,
  xp        int  NOT NULL,
  seconds   int,                                     -- per question when timed
  questions jsonb NOT NULL,                          -- read whole; answers never sent to the client
  daily_on  date UNIQUE                              -- the day it is the daily quiz (D-027)
);
CREATE INDEX quiz_archive ON play.quiz (daily_on DESC) WHERE daily_on IS NOT NULL;   -- past quizzes (Pro)

CREATE TABLE play.quiz_attempt (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  quiz_id    text NOT NULL REFERENCES play.quiz,
  score      int NOT NULL,
  total      int NOT NULL,
  timed      boolean NOT NULL,
  xp         int NOT NULL,
  at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, quiz_id)                          -- one attempt per quiz (D-027); Pro access to past quizzes checked by the app
);
CREATE INDEX quiz_attempt_user ON play.quiz_attempt (user_id, at DESC);

-- XP is a ledger: every grant has a source, so it can be audited, recomputed and never double-paid.
CREATE TABLE play.xp_event (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id   uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  source    text NOT NULL,                           -- 'quiz', 'log', 'review', 'streak', 'badge'
  source_id text NOT NULL,
  amount    int  NOT NULL,
  at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, source, source_id)
);
CREATE INDEX xp_event_recent ON play.xp_event (at, user_id);

CREATE TABLE play.badge (
  id    text PRIMARY KEY,
  name  jsonb NOT NULL,
  how   jsonb NOT NULL,
  icon  text NOT NULL,
  rule  jsonb NOT NULL                               -- {"metric": "books_read", "gte": 1} evaluated by a job
);
CREATE TABLE play.user_badge (
  user_id   uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  badge_id  text NOT NULL REFERENCES play.badge,
  earned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, badge_id)
);

-- Precomputed boards (global, weekly) refreshed by a job; "friends" is computed live from follows.
CREATE TABLE play.leaderboard (
  board   text NOT NULL,                             -- 'global', 'weekly:2026-W50'
  rank    int  NOT NULL,
  user_id uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  xp      int  NOT NULL,
  PRIMARY KEY (board, rank)
);
CREATE UNIQUE INDEX leaderboard_user ON play.leaderboard (board, user_id);

-- ════════════════════════════════════════════════════════════════════════════
-- billing: every money movement (membership, tips, promotions)
-- ════════════════════════════════════════════════════════════════════════════

CREATE TABLE billing.charge (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid REFERENCES identity.app_user ON DELETE SET NULL,
  kind            text NOT NULL CHECK (kind IN ('membership', 'tip', 'promotion')),
  amount_bdt      numeric(12,2) NOT NULL CHECK (amount_bdt > 0),
  provider        text NOT NULL,                     -- carrier billing, invoice, later a wallet
  provider_ref    text,
  idempotency_key text UNIQUE NOT NULL,              -- retries never charge twice
  status          text NOT NULL CHECK (status IN ('pending', 'succeeded', 'failed', 'refunded')),
  recipient_type  text CHECK (recipient_type IN ('person', 'publisher')),   -- tips
  recipient_id    uuid,
  fee_bdt         numeric(12,2),                     -- platform share (tips: 15 %)
  created_at      timestamptz NOT NULL DEFAULT now(),
  settled_at      timestamptz,
  UNIQUE (provider, provider_ref)
);
CREATE INDEX charge_user ON billing.charge (user_id, created_at DESC);
CREATE INDEX charge_pending ON billing.charge (created_at) WHERE status = 'pending';

-- ════════════════════════════════════════════════════════════════════════════
-- ops: notifications, outbox/jobs, audit
-- ════════════════════════════════════════════════════════════════════════════

CREATE TABLE ops.notification (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  kind         text NOT NULL,                        -- follow_request, follow_accepted, deal_request, deal_accepted, group_request, club_reminder …
  actor_id     uuid REFERENCES identity.app_user ON DELETE CASCADE,
  subject_type text,
  subject_id   uuid,
  data         jsonb NOT NULL DEFAULT '{}',
  created_at   timestamptz NOT NULL DEFAULT now(),
  read_at      timestamptz
);
CREATE INDEX notification_inbox ON ops.notification (user_id, created_at DESC);
CREATE INDEX notification_unread ON ops.notification (user_id) WHERE read_at IS NULL;

-- Transactional outbox: written in the same transaction as the change; a worker delivers it
-- (notifications fan-out, counters roll-up, search index, SMS). At-least-once: handlers are idempotent.
CREATE TABLE ops.outbox (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  topic        text  NOT NULL,
  payload      jsonb NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  available_at timestamptz NOT NULL DEFAULT now(),
  attempts     int   NOT NULL DEFAULT 0,
  done_at      timestamptz,
  last_error   text
);
CREATE INDEX outbox_ready ON ops.outbox (available_at, id) WHERE done_at IS NULL;

-- Staff and moderator actions (D-013 asks for an audit log).
CREATE TABLE ops.audit_log (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id    uuid,
  action      text NOT NULL,                         -- 'partner.approve', 'report.remove', 'user.ban' …
  target_type text NOT NULL,
  target_id   text NOT NULL,
  data        jsonb NOT NULL DEFAULT '{}',
  at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_target ON ops.audit_log (target_type, target_id, at DESC);

-- Enforcement ladder (D-026): warning → mute 24 h → suspend 7 days → ban, each with a reason.
CREATE TABLE ops.sanction (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('warning', 'mute', 'suspend', 'ban')),
  reason     text NOT NULL,
  report_id  bigint REFERENCES community.report ON DELETE SET NULL,
  issued_by  uuid REFERENCES identity.app_user ON DELETE SET NULL,
  starts_at  timestamptz NOT NULL DEFAULT now(),
  ends_at    timestamptz,                             -- NULL = permanent (ban) or not timed (warning)
  revoked_at timestamptz
);
CREATE INDEX sanction_active ON ops.sanction (user_id, ends_at) WHERE revoked_at IS NULL;

CREATE TABLE ops.appeal (                             -- one appeal per sanction, decided by different staff
  sanction_id uuid PRIMARY KEY REFERENCES ops.sanction ON DELETE CASCADE,
  body        text NOT NULL CHECK (length(body) <= 1000),
  status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'upheld', 'overturned')),
  decided_by  uuid REFERENCES identity.app_user ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  decided_at  timestamptz
);

-- Every table that stores a catalog work id, for ops.reconcile_catalog_ids().
CREATE TABLE ops.work_ref (
  table_name  text NOT NULL,                          -- schema-qualified
  column_name text NOT NULL,
  PRIMARY KEY (table_name, column_name)
);
INSERT INTO ops.work_ref VALUES
  ('library.log', 'work_id'), ('library.highlight', 'work_id'), ('library.reading_session', 'work_id'),
  ('library.note', 'work_id'), ('social.activity', 'work_id'), ('social.shelf', 'cover_work_id'),
  ('community.club', 'work_id'), ('community.club_read', 'work_id'), ('community.club_vote', 'work_id'),
  ('market.listing', 'work_id'), ('partner.promotion', 'work_id'), ('partner.post', 'work_id'),
  ('content.pick', 'work_id'), ('content.illustrated_classic', 'work_id'),
  ('content.audiobook', 'original_work_id'), ('content.fair_signing', 'work_id');
-- Tables keyed by work id (entry, shelf_item, staff_pick, work_tag, character_work, work_stats,
-- work_audience) need a merge, not an update, and are handled one by one in the function.

-- ════════════════════════════════════════════════════════════════════════════
-- Triggers: counters kept in the same transaction
-- ════════════════════════════════════════════════════════════════════════════

CREATE FUNCTION library.bump_work(p_work uuid, p_rating smallint, p_status text, p_sign int)
  RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO library.work_stats (work_id) VALUES (p_work) ON CONFLICT DO NOTHING;
  UPDATE library.work_stats SET
    rating_count = rating_count + CASE WHEN p_rating IS NULL THEN 0 ELSE p_sign END,
    rating_sum   = rating_sum + coalesce(p_rating, 0) * p_sign,
    reading_now  = reading_now + CASE WHEN p_status = 'reading' THEN p_sign ELSE 0 END,
    read_count   = read_count  + CASE WHEN p_status = 'read'    THEN p_sign ELSE 0 END,
    want_count   = want_count  + CASE WHEN p_status = 'want'    THEN p_sign ELSE 0 END,
    not_finished_count = not_finished_count + CASE WHEN p_status = 'not_finished' THEN p_sign ELSE 0 END,
    updated_at   = now()
  WHERE work_id = p_work;
  IF p_rating IS NOT NULL THEN
    UPDATE library.work_stats SET rating_hist[p_rating] = rating_hist[p_rating] + p_sign
    WHERE work_id = p_work;
  END IF;
END $$;

CREATE FUNCTION library.entry_counters() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.work_id = NEW.work_id
     AND OLD.rating IS NOT DISTINCT FROM NEW.rating
     AND OLD.status IS NOT DISTINCT FROM NEW.status THEN
    RETURN NULL;
  END IF;
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    PERFORM library.bump_work(OLD.work_id, OLD.rating, OLD.status, -1);
    IF OLD.status = 'read' THEN
      UPDATE library.user_stats SET books_read = books_read - 1 WHERE user_id = OLD.user_id;
    END IF;
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    PERFORM library.bump_work(NEW.work_id, NEW.rating, NEW.status, 1);
    IF NEW.status = 'read' THEN
      INSERT INTO library.user_stats (user_id, books_read) VALUES (NEW.user_id, 1)
      ON CONFLICT (user_id) DO UPDATE SET books_read = library.user_stats.books_read + 1;
    END IF;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER entry_counters AFTER INSERT OR UPDATE OR DELETE ON library.entry
  FOR EACH ROW EXECUTE FUNCTION library.entry_counters();

-- A row counts as a review when it has text and is not deleted.
CREATE FUNCTION library.log_counters() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  was boolean := TG_OP <> 'INSERT' AND OLD.review IS NOT NULL AND OLD.deleted_at IS NULL;
  now_ boolean := TG_OP <> 'DELETE' AND NEW.review IS NOT NULL AND NEW.deleted_at IS NULL;
BEGIN
  IF was AND NOT now_ OR (was AND now_ AND OLD.work_id <> NEW.work_id) THEN
    UPDATE library.work_stats SET review_count = review_count - 1 WHERE work_id = OLD.work_id;
    UPDATE library.user_stats SET reviews = reviews - 1 WHERE user_id = OLD.user_id;
  END IF;
  IF now_ AND NOT was OR (was AND now_ AND OLD.work_id <> NEW.work_id) THEN
    INSERT INTO library.work_stats (work_id, review_count) VALUES (NEW.work_id, 1)
    ON CONFLICT (work_id) DO UPDATE SET review_count = library.work_stats.review_count + 1;
    INSERT INTO library.user_stats (user_id, reviews) VALUES (NEW.user_id, 1)
    ON CONFLICT (user_id) DO UPDATE SET reviews = library.user_stats.reviews + 1;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER log_counters AFTER INSERT OR UPDATE OR DELETE ON library.log
  FOR EACH ROW EXECUTE FUNCTION library.log_counters();

CREATE FUNCTION social.follow_counters() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  d_acc int := (CASE WHEN TG_OP <> 'DELETE' AND NEW.status = 'accepted' THEN 1 ELSE 0 END)
             - (CASE WHEN TG_OP <> 'INSERT' AND OLD.status = 'accepted' THEN 1 ELSE 0 END);
  d_req int := (CASE WHEN TG_OP <> 'DELETE' AND NEW.status = 'pending' THEN 1 ELSE 0 END)
             - (CASE WHEN TG_OP <> 'INSERT' AND OLD.status = 'pending' THEN 1 ELSE 0 END);
  r record := CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
BEGIN
  INSERT INTO library.user_stats (user_id) VALUES (r.follower_id), (r.followee_id) ON CONFLICT DO NOTHING;
  IF d_acc <> 0 THEN
    UPDATE library.user_stats SET following = following + d_acc WHERE user_id = r.follower_id;
    UPDATE library.user_stats SET followers = followers + d_acc WHERE user_id = r.followee_id;
  END IF;
  IF d_req <> 0 THEN
    UPDATE library.user_stats SET pending_requests = pending_requests + d_req WHERE user_id = r.followee_id;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER follow_counters AFTER INSERT OR UPDATE OR DELETE ON social.follow
  FOR EACH ROW EXECUTE FUNCTION social.follow_counters();

CREATE FUNCTION social.shelf_counters() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'shelf_save' THEN
    UPDATE social.shelf SET save_count = save_count + CASE WHEN TG_OP = 'INSERT' THEN 1 ELSE -1 END
    WHERE id = CASE WHEN TG_OP = 'INSERT' THEN NEW.shelf_id ELSE OLD.shelf_id END;
  ELSE
    UPDATE social.shelf SET book_count = book_count + CASE WHEN TG_OP = 'INSERT' THEN 1 ELSE -1 END,
                            updated_at = now()
    WHERE id = CASE WHEN TG_OP = 'INSERT' THEN NEW.shelf_id ELSE OLD.shelf_id END;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER shelf_save_counters AFTER INSERT OR DELETE ON social.shelf_save
  FOR EACH ROW EXECUTE FUNCTION social.shelf_counters();
CREATE TRIGGER shelf_item_counters AFTER INSERT OR DELETE ON social.shelf_item
  FOR EACH ROW EXECUTE FUNCTION social.shelf_counters();

-- The reader's count covers all their live highlights; the book's count only public ones,
-- so it never reveals private highlights. Visibility changes move the book count.
CREATE FUNCTION library.highlight_counters() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  was boolean := TG_OP <> 'INSERT' AND OLD.deleted_at IS NULL;
  now_ boolean := TG_OP <> 'DELETE' AND NEW.deleted_at IS NULL;
  was_pub boolean := was AND OLD.visibility = 'public';
  now_pub boolean := now_ AND NEW.visibility = 'public';
BEGIN
  IF was AND NOT now_ THEN
    UPDATE library.user_stats SET highlights = highlights - 1 WHERE user_id = OLD.user_id;
  ELSIF now_ AND NOT was THEN
    INSERT INTO library.user_stats (user_id, highlights) VALUES (NEW.user_id, 1)
    ON CONFLICT (user_id) DO UPDATE SET highlights = library.user_stats.highlights + 1;
  END IF;
  IF was_pub AND NOT now_pub THEN
    UPDATE library.work_stats SET highlight_count = highlight_count - 1 WHERE work_id = OLD.work_id;
  ELSIF now_pub AND NOT was_pub THEN
    INSERT INTO library.work_stats (work_id, highlight_count) VALUES (NEW.work_id, 1)
    ON CONFLICT (work_id) DO UPDATE SET highlight_count = library.work_stats.highlight_count + 1;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER highlight_counters AFTER INSERT OR UPDATE OR DELETE ON library.highlight
  FOR EACH ROW EXECUTE FUNCTION library.highlight_counters();

-- Comment count on reviews (target_type 'log'); live comments only.
CREATE FUNCTION library.log_comment_count() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  was boolean := TG_OP <> 'INSERT' AND OLD.target_type = 'log' AND OLD.deleted_at IS NULL AND OLD.hidden_at IS NULL;
  now_ boolean := TG_OP <> 'DELETE' AND NEW.target_type = 'log' AND NEW.deleted_at IS NULL AND NEW.hidden_at IS NULL;
BEGIN
  IF was AND NOT now_ THEN
    UPDATE library.log SET comment_count = comment_count - 1 WHERE id = OLD.target_id;
  ELSIF now_ AND NOT was THEN
    UPDATE library.log SET comment_count = comment_count + 1 WHERE id = NEW.target_id;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER log_comment_count AFTER INSERT OR UPDATE OR DELETE ON community.comment
  FOR EACH ROW EXECUTE FUNCTION library.log_comment_count();

-- Heart counts on reviews and highlights.
CREATE FUNCTION library.log_heart_count() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE library.log SET heart_count = heart_count + 1 WHERE id = NEW.log_id;
  ELSE
    UPDATE library.log SET heart_count = heart_count - 1 WHERE id = OLD.log_id;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER log_heart_count AFTER INSERT OR DELETE ON library.log_heart
  FOR EACH ROW EXECUTE FUNCTION library.log_heart_count();
CREATE FUNCTION library.highlight_heart_count() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE library.highlight SET heart_count = heart_count + 1 WHERE id = NEW.highlight_id;
  ELSE
    UPDATE library.highlight SET heart_count = heart_count - 1 WHERE id = OLD.highlight_id;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER highlight_heart_count AFTER INSERT OR DELETE ON library.highlight_heart
  FOR EACH ROW EXECUTE FUNCTION library.highlight_heart_count();

-- Likes and dislikes on author posts (a reader can switch between them).
CREATE FUNCTION partner.reaction_counters() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  o smallint := CASE WHEN TG_OP = 'INSERT' THEN 0 ELSE OLD.value END;
  n smallint := CASE WHEN TG_OP = 'DELETE' THEN 0 ELSE NEW.value END;
  pid uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.post_id ELSE NEW.post_id END;
BEGIN
  UPDATE partner.post SET
    like_count    = like_count    + (n = 1)::int  - (o = 1)::int,
    dislike_count = dislike_count + (n = -1)::int - (o = -1)::int
  WHERE id = pid;
  RETURN NULL;
END $$;
CREATE TRIGGER reaction_counters AFTER INSERT OR UPDATE OR DELETE ON partner.post_reaction
  FOR EACH ROW EXECUTE FUNCTION partner.reaction_counters();

-- Same pattern (not written out in the draft): group/club member_count, thread reply_count,
-- meeting going_count, event going_count, seller stats from deal_rating, user_stats.xp from xp_event.

-- ════════════════════════════════════════════════════════════════════════════
-- Catalog merges: follow catalog.redirect after each snapshot load
-- ════════════════════════════════════════════════════════════════════════════
-- Called by `snapshot activate` right after the swap, in its own transaction.
-- Rewrites old work ids to their merge target. Rows keyed by (user, work) are merged:
-- the newer row wins, so a reader never ends up with two entries for one book.
CREATE FUNCTION ops.reconcile_catalog_ids() RETURNS int LANGUAGE plpgsql AS $$
DECLARE
  r record;
  n int := 0;
  k int;
BEGIN
  CREATE TEMP TABLE IF NOT EXISTS _redir ON COMMIT DROP AS
    SELECT old_id, new_id FROM catalog.redirect WHERE entity_type = 'work';

  FOR r IN SELECT table_name, column_name FROM ops.work_ref LOOP
    EXECUTE format('UPDATE %s t SET %I = d.new_id FROM _redir d WHERE t.%I = d.old_id',
                   r.table_name, r.column_name, r.column_name);
    GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  END LOOP;

  -- library.entry: keep the newer of the two rows for the same reader.
  DELETE FROM library.entry e USING _redir d, library.entry keep
   WHERE e.work_id = d.old_id AND keep.user_id = e.user_id AND keep.work_id = d.new_id
     AND keep.updated_at >= e.updated_at;
  DELETE FROM library.entry keep USING _redir d, library.entry e
   WHERE e.work_id = d.old_id AND keep.user_id = e.user_id AND keep.work_id = d.new_id;
  UPDATE library.entry e SET work_id = d.new_id FROM _redir d WHERE e.work_id = d.old_id;

  -- shelf items: drop the duplicate, keep the existing position.
  DELETE FROM social.shelf_item s USING _redir d, social.shelf_item keep
   WHERE s.work_id = d.old_id AND keep.shelf_id = s.shelf_id AND keep.work_id = d.new_id;
  UPDATE social.shelf_item s SET work_id = d.new_id FROM _redir d WHERE s.work_id = d.old_id;

  -- publisher staff picks: same rule as shelf items.
  DELETE FROM partner.staff_pick s USING _redir d, partner.staff_pick keep
   WHERE s.work_id = d.old_id AND keep.publisher_id = s.publisher_id AND keep.work_id = d.new_id;
  UPDATE partner.staff_pick s SET work_id = d.new_id FROM _redir d WHERE s.work_id = d.old_id;

  -- Derived per-work rows: drop the old ones; nightly jobs rebuild the merged totals.
  DELETE FROM library.work_stats w USING _redir d WHERE w.work_id = d.old_id;
  DELETE FROM partner.work_audience w USING _redir d WHERE w.work_id = d.old_id;
  RETURN n;
END $$;
