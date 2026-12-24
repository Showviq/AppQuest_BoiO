-- Groups and channels (D-083): one entity; who_posts decides. Reading together replaces the sample book
-- clubs. Catalog work ids have no foreign key (0003); ops.reconcile_community_ids() moves them after a merge.

-- ── groups ─────────────────────────────────────────────────────────────────
-- One table for both kinds: who_posts 'members' = discussion group, 'mods' = channel (always public).
CREATE TABLE community.reading_group (
  id             uuid PRIMARY KEY,
  name           text NOT NULL CHECK (length(btrim(name)) BETWEEN 3 AND 60),
  about          text CHECK (length(about) <= 160),
  who_posts      text NOT NULL DEFAULT 'members' CHECK (who_posts IN ('members', 'mods')),
  is_private     boolean NOT NULL DEFAULT false,
  picture_key    text,
  picture_version int NOT NULL DEFAULT 0,
  member_count   int NOT NULL DEFAULT 0,
  thread_count   int NOT NULL DEFAULT 0,
  last_active_at timestamptz NOT NULL DEFAULT now(),
  created_at     timestamptz NOT NULL DEFAULT now(),
  closed_at      timestamptz,          -- closed by its owner: out of lists, read-only
  hidden_at      timestamptz,          -- several reports: out of lists until staff decide
  CHECK (who_posts = 'members' OR NOT is_private)
);
CREATE INDEX reading_group_active ON community.reading_group (last_active_at DESC) WHERE closed_at IS NULL;

CREATE TABLE community.group_member (
  group_id    uuid NOT NULL REFERENCES community.reading_group ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  role        text NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'mod', 'member')),
  status      text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending', 'banned')),
  muted_until timestamptz,
  joined_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id),
  CHECK (role = 'member' OR status = 'active')
);
CREATE UNIQUE INDEX group_one_owner ON community.group_member (group_id) WHERE role = 'owner';
CREATE INDEX group_member_user ON community.group_member (user_id, status);

-- Reading together: one book at a time, split into weekly parts, each with its own thread.
CREATE TABLE community.group_read (
  id          uuid PRIMARY KEY,
  group_id    uuid NOT NULL REFERENCES community.reading_group ON DELETE CASCADE,
  work_id     uuid NOT NULL,
  starts_on   date NOT NULL,
  started_by  uuid REFERENCES identity.app_user ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE UNIQUE INDEX group_one_read ON community.group_read (group_id) WHERE finished_at IS NULL;
CREATE INDEX group_read_past ON community.group_read (group_id, finished_at DESC);

CREATE TABLE community.group_read_part (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  read_id   uuid NOT NULL REFERENCES community.group_read ON DELETE CASCADE,
  n         int NOT NULL CHECK (n BETWEEN 1 AND 12),
  label     text NOT NULL CHECK (length(btrim(label)) BETWEEN 1 AND 60),
  due_on    date NOT NULL,
  UNIQUE (read_id, n)
);
CREATE TABLE community.group_part_done (
  part_id uuid NOT NULL REFERENCES community.group_read_part ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  done_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (part_id, user_id)
);

CREATE TABLE community.thread (
  id             uuid PRIMARY KEY,
  group_id       uuid NOT NULL REFERENCES community.reading_group ON DELETE CASCADE,
  author_id      uuid REFERENCES identity.app_user ON DELETE SET NULL,
  title          text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 120),
  body           text CHECK (length(body) <= 5000),
  work_id        uuid,
  shelf_id       uuid REFERENCES social.shelf ON DELETE SET NULL,
  log_id         uuid REFERENCES library.log ON DELETE SET NULL,
  video_id       text CHECK (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  part_id        uuid UNIQUE REFERENCES community.group_read_part ON DELETE CASCADE,
  has_spoiler    boolean NOT NULL DEFAULT false,
  pinned_at      timestamptz,
  heart_count    int NOT NULL DEFAULT 0,
  comment_count  int NOT NULL DEFAULT 0,
  created_at     timestamptz NOT NULL DEFAULT now(),
  last_active_at timestamptz NOT NULL DEFAULT now(),
  deleted_at     timestamptz,
  hidden_at      timestamptz
);
CREATE INDEX thread_group ON community.thread (group_id, last_active_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX thread_work ON community.thread (work_id, last_active_at DESC) WHERE deleted_at IS NULL AND work_id IS NOT NULL;

CREATE TABLE community.thread_heart (
  user_id    uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  thread_id  uuid NOT NULL REFERENCES community.thread ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (thread_id, user_id)
);
CREATE INDEX thread_heart_user ON community.thread_heart (user_id);

-- Books members suggest for the next reading, one vote each per book.
CREATE TABLE community.group_suggestion (
  group_id     uuid NOT NULL REFERENCES community.reading_group ON DELETE CASCADE,
  work_id      uuid NOT NULL,
  suggested_by uuid REFERENCES identity.app_user ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, work_id)
);
CREATE TABLE community.group_vote (
  group_id uuid NOT NULL,
  work_id  uuid NOT NULL,
  user_id  uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  voted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, work_id, user_id),
  FOREIGN KEY (group_id, work_id) REFERENCES community.group_suggestion ON DELETE CASCADE ON UPDATE CASCADE
);


-- Replies in this thread reach me (its writer and people replied to are told anyway).
CREATE TABLE community.thread_follow (
  user_id    uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  thread_id  uuid NOT NULL REFERENCES community.thread ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (thread_id, user_id)
);

-- ── counters ───────────────────────────────────────────────────────────────
CREATE FUNCTION community.thread_heart_count() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE community.thread SET heart_count = heart_count + 1 WHERE id = NEW.thread_id;
  ELSE
    UPDATE community.thread SET heart_count = heart_count - 1 WHERE id = OLD.thread_id;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER thread_heart_count AFTER INSERT OR DELETE ON community.thread_heart FOR EACH ROW EXECUTE FUNCTION community.thread_heart_count();

CREATE FUNCTION community.member_count() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  d int := (TG_OP <> 'DELETE' AND NEW.status = 'active')::int - (TG_OP <> 'INSERT' AND OLD.status = 'active')::int;
BEGIN
  IF d <> 0 THEN
    UPDATE community.reading_group SET member_count = member_count + d
      WHERE id = CASE TG_OP WHEN 'DELETE' THEN OLD.group_id ELSE NEW.group_id END;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER group_member_count AFTER INSERT OR UPDATE OR DELETE ON community.group_member
  FOR EACH ROW EXECUTE FUNCTION community.member_count();

CREATE FUNCTION community.thread_count() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  live_new boolean := TG_OP <> 'DELETE' AND NEW.deleted_at IS NULL AND NEW.hidden_at IS NULL;
  live_old boolean := TG_OP <> 'INSERT' AND OLD.deleted_at IS NULL AND OLD.hidden_at IS NULL;
BEGIN
  IF live_new <> live_old THEN
    UPDATE community.reading_group
      SET thread_count = thread_count + CASE WHEN live_new THEN 1 ELSE -1 END,
          last_active_at = CASE WHEN TG_OP = 'INSERT' THEN greatest(last_active_at, NEW.created_at) ELSE last_active_at END
      WHERE id = CASE TG_OP WHEN 'DELETE' THEN OLD.group_id ELSE NEW.group_id END;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER thread_counted AFTER INSERT OR UPDATE OF deleted_at, hidden_at OR DELETE ON community.thread
  FOR EACH ROW EXECUTE FUNCTION community.thread_count();

ALTER TABLE community.comment DROP CONSTRAINT comment_target_type_check;
ALTER TABLE community.comment ADD CONSTRAINT comment_target_type_check CHECK (target_type IN ('log', 'series_review', 'shelf', 'author_post', 'thread'));

CREATE FUNCTION community.thread_comment_count() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  was int := (TG_OP <> 'INSERT' AND OLD.target_type = 'thread' AND OLD.deleted_at IS NULL AND OLD.hidden_at IS NULL)::int;
  live int := (TG_OP <> 'DELETE' AND NEW.target_type = 'thread' AND NEW.deleted_at IS NULL AND NEW.hidden_at IS NULL)::int;
  gid uuid;
BEGIN
  IF was = live THEN RETURN NULL; END IF;
  UPDATE community.thread SET comment_count = comment_count + live - was,
      last_active_at = CASE WHEN TG_OP = 'INSERT' THEN greatest(last_active_at, NEW.created_at) ELSE last_active_at END
    WHERE id = CASE TG_OP WHEN 'DELETE' THEN OLD.target_id ELSE NEW.target_id END RETURNING group_id INTO gid;
  IF TG_OP = 'INSERT' THEN
    UPDATE community.reading_group SET last_active_at = greatest(last_active_at, NEW.created_at) WHERE id = gid;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER thread_comment_count AFTER INSERT OR UPDATE OR DELETE ON community.comment
  FOR EACH ROW EXECUTE FUNCTION community.thread_comment_count();

-- An owner whose account goes: the longest-serving moderator takes over. With none, the group is
-- read-only (the app refuses posts), never open to whoever comes first.
CREATE FUNCTION community.owner_gone() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.role = 'owner' THEN
    UPDATE community.group_member SET role = 'owner'
      WHERE group_id = OLD.group_id AND user_id = (
        SELECT user_id FROM community.group_member
        WHERE group_id = OLD.group_id AND role = 'mod' AND status = 'active' ORDER BY joined_at, user_id LIMIT 1);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER group_owner_gone AFTER DELETE ON community.group_member FOR EACH ROW EXECUTE FUNCTION community.owner_gone();
-- A closed account is marked, not deleted: it leaves its groups then.
CREATE FUNCTION community.account_closed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM community.group_member WHERE user_id = NEW.id;
  RETURN NULL;
END $$;
CREATE TRIGGER account_closed_groups AFTER UPDATE OF deleted_at ON identity.app_user
  FOR EACH ROW WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL) EXECUTE FUNCTION community.account_closed();

-- ── reports and notifications ──────────────────────────────────────────────
ALTER TABLE ops.report DROP CONSTRAINT report_target_type_check;
ALTER TABLE ops.report ADD CONSTRAINT report_target_type_check CHECK (target_type IN ('shelf', 'author_post', 'thread', 'comment', 'group'));
-- Set: the group's owner and moderators decide it (docs/09 §5). The group itself goes to staff.
ALTER TABLE ops.report ADD COLUMN group_id uuid REFERENCES community.reading_group ON DELETE CASCADE;
CREATE INDEX report_group ON ops.report (group_id, created_at) WHERE resolved_at IS NULL AND group_id IS NOT NULL;

ALTER TABLE ops.notification DROP CONSTRAINT notification_kind_check;
ALTER TABLE ops.notification ADD CONSTRAINT notification_kind_check
  CHECK (kind IN ('follow_request', 'follow_accepted', 'new_follower', 'heart', 'comment', 'reply', 'shelf_saved', 'highlight_heart',
                  'shelf_heart', 'shelf_comment', 'shelf_reply', 'author_post', 'post_comment', 'post_reply',
                  'thread_heart', 'thread_comment', 'thread_reply', 'group_request', 'group_approved', 'group_role', 'group_read'));
CREATE UNIQUE INDEX notification_thread_heart_once ON ops.notification (user_id, actor_id, object_id) WHERE kind = 'thread_heart';
CREATE UNIQUE INDEX notification_group_request_once ON ops.notification (user_id, actor_id, object_id) WHERE kind = 'group_request';

-- Invited to open groups and channels (until groups open to everyone; channels always need it).
ALTER TABLE identity.app_user ADD COLUMN may_host boolean NOT NULL DEFAULT false;

-- ── catalog merges ─────────────────────────────────────────────────────────
CREATE FUNCTION ops.reconcile_group_ids() RETURNS int LANGUAGE plpgsql AS $$
DECLARE
  n int := 0;
  k int;
BEGIN
  UPDATE community.thread t SET work_id = d.new_id FROM catalog.redirect d WHERE d.entity_type = 'work' AND d.old_id = t.work_id;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  UPDATE community.group_read r SET work_id = d.new_id FROM catalog.redirect d WHERE d.entity_type = 'work' AND d.old_id = r.work_id;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  INSERT INTO community.group_suggestion (group_id, work_id, suggested_by, created_at)
    SELECT s.group_id, d.new_id, s.suggested_by, s.created_at FROM community.group_suggestion s
    JOIN catalog.redirect d ON d.entity_type = 'work' AND d.old_id = s.work_id ON CONFLICT DO NOTHING;
  INSERT INTO community.group_vote (group_id, work_id, user_id, voted_at)
    SELECT v.group_id, d.new_id, v.user_id, v.voted_at FROM community.group_vote v
    JOIN catalog.redirect d ON d.entity_type = 'work' AND d.old_id = v.work_id ON CONFLICT DO NOTHING;
  DELETE FROM community.group_suggestion s USING catalog.redirect d WHERE d.entity_type = 'work' AND d.old_id = s.work_id;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  RETURN n;
END $$;
CREATE OR REPLACE FUNCTION ops.reconcile_catalog_ids() RETURNS int LANGUAGE sql AS $$
  SELECT ops.reconcile_work_ids() + ops.reconcile_series_ids() + ops.reconcile_community_ids() + ops.reconcile_group_ids()
$$;
