-- Chunk B (D-036): the review-and-discussion layer (D-035). From db/schema/app-v0-draft.sql, with:
--  * entry.status uses the app's own words ('want','reading','read','not_finished'); rating in half stars 1–10.
--  * entry.auto_not_finished_at: the app moved it (notice + undo).
--  * log.edition_id / edition_rating (D-034).
--  * app_user.profile: optional profile extras shown on /u/<handle> (location, genres, languages, authors, badges).
--  * Demo readers are app_user.is_demo; their rows are removed with the user (ON DELETE CASCADE).

CREATE SCHEMA IF NOT EXISTS library;
CREATE SCHEMA IF NOT EXISTS social;

ALTER TABLE identity.app_user ADD COLUMN profile jsonb NOT NULL DEFAULT '{}';

-- ── library ────────────────────────────────────────────────────────────────

CREATE TABLE library.entry (
  user_id       uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  work_id       uuid NOT NULL,                       -- catalog work id (no FK: the catalog is swapped)
  status        text CHECK (status IN ('want', 'reading', 'read', 'not_finished')),   -- NULL = owned/notes only
  current_page  int  NOT NULL DEFAULT 0 CHECK (current_page BETWEEN 0 AND 100000),
  last_progress_at timestamptz,
  auto_not_finished_at timestamptz,
  rating        smallint CHECK (rating BETWEEN 1 AND 10),
  favourite_pos smallint CHECK (favourite_pos BETWEEN 1 AND 10),
  is_owned      boolean NOT NULL DEFAULT false,
  for_sale      boolean NOT NULL DEFAULT false,
  edition_id    uuid,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, work_id)
);
CREATE UNIQUE INDEX entry_favourite_slot ON library.entry (user_id, favourite_pos) WHERE favourite_pos IS NOT NULL;
CREATE INDEX entry_user_status ON library.entry (user_id, status, updated_at DESC);
CREATE INDEX entry_work_reading ON library.entry (work_id) WHERE status = 'reading';

CREATE TABLE library.log (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  work_id     uuid NOT NULL,
  rating      smallint CHECK (rating BETWEEN 1 AND 10),
  review      text CHECK (length(review) BETWEEN 1 AND 5000),
  has_spoiler boolean NOT NULL DEFAULT false,
  is_reread   boolean NOT NULL DEFAULT false,
  edition_id  uuid,
  edition_rating smallint CHECK (edition_rating BETWEEN 1 AND 5),
  finished_on date,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz,
  hidden_at   timestamptz,
  heart_count int NOT NULL DEFAULT 0,
  comment_count int NOT NULL DEFAULT 0,
  comments_off boolean NOT NULL DEFAULT false,
  CONSTRAINT spoiler_needs_text CHECK (NOT has_spoiler OR review IS NOT NULL)
);
CREATE INDEX log_user_recent ON library.log (user_id, created_at DESC, id DESC) WHERE deleted_at IS NULL;
CREATE INDEX log_work_reviews ON library.log (work_id, created_at DESC, id DESC)
  WHERE review IS NOT NULL AND deleted_at IS NULL;

CREATE TABLE library.log_heart (
  user_id    uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  log_id     uuid NOT NULL REFERENCES library.log ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (log_id, user_id)
);
CREATE INDEX log_heart_user ON library.log_heart (user_id, created_at DESC);

CREATE TABLE library.reading_session (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  work_id    uuid NOT NULL,
  read_at    timestamptz NOT NULL DEFAULT now(),
  pages      int  NOT NULL DEFAULT 0 CHECK (pages BETWEEN 0 AND 10000),
  minutes    int  NOT NULL DEFAULT 0 CHECK (minutes BETWEEN 0 AND 1440)
);
CREATE INDEX session_user_recent ON library.reading_session (user_id, read_at DESC);

CREATE TABLE library.note (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  work_id    uuid NOT NULL,
  page       int CHECK (page >= 0),
  body       text NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX note_user_work ON library.note (user_id, work_id, created_at DESC);

CREATE TABLE library.work_stats (
  work_id       uuid PRIMARY KEY,
  rating_count  int    NOT NULL DEFAULT 0,
  rating_sum    bigint NOT NULL DEFAULT 0,                          -- half stars; avg = sum / count / 2
  rating_hist   int[]  NOT NULL DEFAULT '{0,0,0,0,0,0,0,0,0,0}',    -- [1..10] = 0.5..5.0
  reading_now   int    NOT NULL DEFAULT 0,
  read_count    int    NOT NULL DEFAULT 0,
  want_count    int    NOT NULL DEFAULT 0,
  not_finished_count int NOT NULL DEFAULT 0,
  review_count  int    NOT NULL DEFAULT 0,
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE library.user_stats (
  user_id          uuid PRIMARY KEY REFERENCES identity.app_user ON DELETE CASCADE,
  books_read       int NOT NULL DEFAULT 0,
  reviews          int NOT NULL DEFAULT 0,
  followers        int NOT NULL DEFAULT 0,
  following        int NOT NULL DEFAULT 0,
  pending_requests int NOT NULL DEFAULT 0
);

-- ── social ─────────────────────────────────────────────────────────────────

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

CREATE TABLE social.shelf (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id      uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  name          text NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  description   text CHECK (length(description) <= 300),
  is_public     boolean NOT NULL DEFAULT true,
  color         text NOT NULL DEFAULT '#2e3192' CHECK (color ~ '^#[0-9a-fA-F]{6}$'),
  cover_work_id uuid,
  book_count    int NOT NULL DEFAULT 0,
  save_count    int NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz
);
CREATE INDEX shelf_owner ON social.shelf (owner_id, created_at) WHERE deleted_at IS NULL;
CREATE INDEX shelf_popular ON social.shelf (save_count DESC, id) WHERE is_public AND deleted_at IS NULL;

CREATE TABLE social.shelf_item (
  shelf_id uuid NOT NULL REFERENCES social.shelf ON DELETE CASCADE,
  work_id  uuid NOT NULL,
  position numeric NOT NULL,
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (shelf_id, work_id)
);
CREATE INDEX shelf_item_order ON social.shelf_item (shelf_id, position);

CREATE TABLE social.shelf_save (
  user_id  uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  shelf_id uuid NOT NULL REFERENCES social.shelf ON DELETE CASCADE,
  saved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, shelf_id)
);

-- Append-only; Activity is read from it (fan-out on read, docs/08 §6).
CREATE TABLE social.activity (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id   uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  verb       text NOT NULL CHECK (verb IN ('logged', 'reviewed', 'want', 'started', 'shelf_created')),
  work_id    uuid,
  object_id  uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX activity_actor_recent ON social.activity (actor_id, created_at DESC, id DESC) WHERE deleted_at IS NULL;
CREATE INDEX activity_recent ON social.activity (created_at DESC, id DESC) WHERE deleted_at IS NULL;

-- Who may see a reader's books, reviews and shelves.
CREATE FUNCTION social.can_view(viewer uuid, owner uuid) RETURNS boolean
  LANGUAGE sql STABLE PARALLEL SAFE AS $$
  SELECT viewer IS NOT DISTINCT FROM owner OR (
    NOT EXISTS (SELECT 1 FROM social.block b
                WHERE (b.blocker_id = owner AND b.blocked_id = viewer)
                   OR (b.blocker_id = viewer AND b.blocked_id = owner))
    AND (
      NOT (SELECT u.is_private FROM identity.app_user u WHERE u.id = owner)
      OR EXISTS (SELECT 1 FROM social.follow f
                 WHERE f.follower_id = viewer AND f.followee_id = owner AND f.status = 'accepted')
    ))
$$;

-- ── ops ────────────────────────────────────────────────────────────────────

CREATE SCHEMA IF NOT EXISTS ops;
CREATE TABLE ops.notification (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('follow_request', 'follow_accepted', 'new_follower')),
  actor_id   uuid REFERENCES identity.app_user ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at    timestamptz
);
CREATE INDEX notification_inbox ON ops.notification (user_id, created_at DESC);

-- ── counters, kept in the same transaction ────────────────────────────────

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
    UPDATE library.work_stats SET rating_hist[p_rating] = rating_hist[p_rating] + p_sign WHERE work_id = p_work;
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

CREATE FUNCTION library.log_counters() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  was boolean := TG_OP <> 'INSERT' AND OLD.review IS NOT NULL AND OLD.deleted_at IS NULL;
  now_ boolean := TG_OP <> 'DELETE' AND NEW.review IS NOT NULL AND NEW.deleted_at IS NULL;
BEGIN
  IF was AND NOT now_ THEN
    UPDATE library.work_stats SET review_count = review_count - 1 WHERE work_id = OLD.work_id;
    UPDATE library.user_stats SET reviews = reviews - 1 WHERE user_id = OLD.user_id;
  ELSIF now_ AND NOT was THEN
    INSERT INTO library.work_stats (work_id, review_count) VALUES (NEW.work_id, 1)
    ON CONFLICT (work_id) DO UPDATE SET review_count = library.work_stats.review_count + 1;
    INSERT INTO library.user_stats (user_id, reviews) VALUES (NEW.user_id, 1)
    ON CONFLICT (user_id) DO UPDATE SET reviews = library.user_stats.reviews + 1;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER log_counters AFTER INSERT OR UPDATE OR DELETE ON library.log
  FOR EACH ROW EXECUTE FUNCTION library.log_counters();

CREATE FUNCTION library.log_heart_count() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE library.log SET heart_count = heart_count + CASE WHEN TG_OP = 'INSERT' THEN 1 ELSE -1 END
  WHERE id = CASE WHEN TG_OP = 'INSERT' THEN NEW.log_id ELSE OLD.log_id END;
  RETURN NULL;
END $$;
CREATE TRIGGER log_heart_count AFTER INSERT OR DELETE ON library.log_heart
  FOR EACH ROW EXECUTE FUNCTION library.log_heart_count();

CREATE FUNCTION social.follow_counters() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  d_acc int := (CASE WHEN TG_OP <> 'DELETE' AND NEW.status = 'accepted' THEN 1 ELSE 0 END)
             - (CASE WHEN TG_OP <> 'INSERT' AND OLD.status = 'accepted' THEN 1 ELSE 0 END);
  d_req int := (CASE WHEN TG_OP <> 'DELETE' AND NEW.status = 'pending' THEN 1 ELSE 0 END)
             - (CASE WHEN TG_OP <> 'INSERT' AND OLD.status = 'pending' THEN 1 ELSE 0 END);
  r record;
BEGIN
  IF TG_OP = 'DELETE' THEN r := OLD; ELSE r := NEW; END IF;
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
