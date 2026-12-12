-- Review talk (D-028, D-039): comments on reviews (two levels, ≤ 1,000 characters, the reviewer can turn
-- them off), and notifications for hearts, comments and replies. Hearts (library.log_heart) and saved
-- shelves (social.shelf_save) were created in 0002; this adds what reads them.

CREATE SCHEMA IF NOT EXISTS community;

-- Comments on a review (target_type 'log'); thread, club and author-post comments come with those
-- features (the draft's other target types). parent_id NULL = top level; replies are one level deep.
CREATE TABLE community.comment (
  id          uuid PRIMARY KEY,                      -- client-made, so a retried post is one comment
  target_type text NOT NULL CHECK (target_type IN ('log')),
  target_id   uuid NOT NULL,
  parent_id   uuid REFERENCES community.comment ON DELETE CASCADE,
  author_id   uuid REFERENCES identity.app_user ON DELETE SET NULL,
  body        text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 1000),
  created_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz,
  hidden_at   timestamptz
);
CREATE INDEX comment_target ON community.comment (target_type, target_id, created_at);
CREATE INDEX comment_author ON community.comment (author_id, created_at DESC);

-- library.log.comment_count: live comments only.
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

-- Notifications: hearts, comments and replies point at the review (object_id = log id).
ALTER TABLE ops.notification DROP CONSTRAINT notification_kind_check;
ALTER TABLE ops.notification ADD CONSTRAINT notification_kind_check
  CHECK (kind IN ('follow_request', 'follow_accepted', 'new_follower', 'heart', 'comment', 'reply', 'shelf_saved'));
ALTER TABLE ops.notification ADD COLUMN object_id uuid;
-- One heart notification per reader and review (heart, unheart, heart again: still one).
CREATE UNIQUE INDEX notification_heart_once ON ops.notification (user_id, actor_id, object_id) WHERE kind = 'heart';
CREATE UNIQUE INDEX notification_save_once ON ops.notification (user_id, actor_id, object_id) WHERE kind = 'shelf_saved';
