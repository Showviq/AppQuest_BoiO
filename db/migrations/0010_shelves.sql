-- Shelves people want to share (D-079): views, a note per book, a cover (made from the books or the
-- reader's own photo), hearts and comments; and reports (docs/09 §5), first used by shelf covers.

ALTER TABLE social.shelf
  ADD COLUMN view          text NOT NULL DEFAULT 'covers' CHECK (view IN ('covers', 'spines', 'list')),
  ADD COLUMN is_numbered   boolean NOT NULL DEFAULT false,
  ADD COLUMN cover_style   text NOT NULL DEFAULT 'collage' CHECK (cover_style IN ('collage', 'fan', 'spines', 'plain', 'photo')),
  ADD COLUMN photo_key     text,                        -- file name, never a URL
  ADD COLUMN photo_version int NOT NULL DEFAULT 0,      -- cache-busting; bumped on each upload
  ADD COLUMN heart_count   int NOT NULL DEFAULT 0,
  ADD COLUMN comment_count int NOT NULL DEFAULT 0,
  ADD COLUMN hidden_at     timestamptz;                 -- three reports, or staff
ALTER TABLE social.shelf_item ADD COLUMN note text CHECK (length(note) BETWEEN 1 AND 280);

CREATE TABLE social.shelf_heart (
  user_id    uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  shelf_id   uuid NOT NULL REFERENCES social.shelf ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (shelf_id, user_id)
);
CREATE INDEX shelf_heart_user ON social.shelf_heart (user_id, created_at DESC);

CREATE FUNCTION social.shelf_heart_count() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE social.shelf SET heart_count = heart_count + 1 WHERE id = NEW.shelf_id;
  ELSE
    UPDATE social.shelf SET heart_count = heart_count - 1 WHERE id = OLD.shelf_id;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER shelf_heart_count AFTER INSERT OR DELETE ON social.shelf_heart
  FOR EACH ROW EXECUTE FUNCTION social.shelf_heart_count();

-- Comments on shelves: the same two-level threads as reviews.
ALTER TABLE community.comment DROP CONSTRAINT comment_target_type_check;
ALTER TABLE community.comment ADD CONSTRAINT comment_target_type_check CHECK (target_type IN ('log', 'series_review', 'shelf'));

CREATE FUNCTION social.shelf_comment_count() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  was boolean := TG_OP <> 'INSERT' AND OLD.target_type = 'shelf' AND OLD.deleted_at IS NULL AND OLD.hidden_at IS NULL;
  now_ boolean := TG_OP <> 'DELETE' AND NEW.target_type = 'shelf' AND NEW.deleted_at IS NULL AND NEW.hidden_at IS NULL;
BEGIN
  IF was AND NOT now_ THEN
    UPDATE social.shelf SET comment_count = comment_count - 1 WHERE id = OLD.target_id;
  ELSIF now_ AND NOT was THEN
    UPDATE social.shelf SET comment_count = comment_count + 1 WHERE id = NEW.target_id;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER shelf_comment_count AFTER INSERT OR UPDATE OR DELETE ON community.comment
  FOR EACH ROW EXECUTE FUNCTION social.shelf_comment_count();

ALTER TABLE ops.notification DROP CONSTRAINT notification_kind_check;
ALTER TABLE ops.notification ADD CONSTRAINT notification_kind_check
  CHECK (kind IN ('follow_request', 'follow_accepted', 'new_follower', 'heart', 'comment', 'reply', 'shelf_saved', 'highlight_heart',
                  'shelf_heart', 'shelf_comment', 'shelf_reply'));
CREATE UNIQUE INDEX notification_shelf_heart_once ON ops.notification (user_id, actor_id, object_id) WHERE kind = 'shelf_heart';

-- One report per reader and item. Three from different readers hide it until staff decide (docs/09 §5).
CREATE TABLE ops.report (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  target_type text NOT NULL CHECK (target_type IN ('shelf')),
  target_id   uuid NOT NULL,
  reason      text NOT NULL CHECK (reason IN ('spam', 'harassment', 'piracy', 'spoiler', 'other')),
  note        text CHECK (length(note) <= 500),
  created_at  timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by uuid REFERENCES identity.app_user ON DELETE SET NULL,
  resolution  text CHECK (resolution IN ('kept', 'removed')),
  UNIQUE (reporter_id, target_type, target_id)
);
CREATE INDEX report_open ON ops.report (target_type, target_id) WHERE resolved_at IS NULL;
