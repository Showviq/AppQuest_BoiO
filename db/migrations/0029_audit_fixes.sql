-- Fixes from the audit of January 2027: counts that read whole tables, counters that could block each other,
-- and two things a reader could repeat (a follow notification) or escape (a mute). `npm run scale` checks them.

-- ── Indexes for questions that had none ────────────────────────────────────
-- The hourly and daily limits count deleted rows too (delete-and-add must not get round them), which an index
-- without the deleted ones can't answer. The full ones also serve the lists that used the old ones.
CREATE INDEX highlight_user_all ON library.highlight (user_id, created_at DESC);
DROP INDEX library.highlight_user_recent;
CREATE INDEX author_post_user_all ON community.author_post (user_id, created_at DESC);
DROP INDEX community.author_post_user;
-- Counting a poll's answers read every vote once per option.
CREATE INDEX poll_vote_option ON community.poll_vote (poll_id, n);
-- A deleted comment takes its replies with it.
CREATE INDEX comment_parent ON community.comment (parent_id) WHERE parent_id IS NOT NULL;
-- The badge: few are unread, however many a reader has had.
CREATE INDEX notification_unread ON ops.notification (user_id, created_at DESC) WHERE read_at IS NULL;

-- Never the better choice: entry_work_status answers the same question (measured with and without it).
DROP INDEX library.entry_work_reading;

-- ── One follow notification per pair ───────────────────────────────────────
-- Follow, unfollow, follow told the other reader every time. The first one stays.
DELETE FROM ops.notification n USING ops.notification o
 WHERE n.kind IN ('new_follower', 'follow_request') AND o.kind = n.kind AND o.user_id = n.user_id AND o.actor_id = n.actor_id
   AND (o.created_at, o.id) < (n.created_at, n.id);
CREATE UNIQUE INDEX notification_follow_once ON ops.notification (user_id, actor_id, kind) WHERE kind IN ('new_follower', 'follow_request');

-- ── Follow counters ────────────────────────────────────────────────────────
-- Two readers following each other in the same moment locked the two rows in opposite order and one was refused.
-- Now both take them in the order of their ids.
CREATE OR REPLACE FUNCTION social.follow_counters() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  d_acc int := (CASE WHEN TG_OP <> 'DELETE' AND NEW.status = 'accepted' THEN 1 ELSE 0 END)
             - (CASE WHEN TG_OP <> 'INSERT' AND OLD.status = 'accepted' THEN 1 ELSE 0 END);
  d_req int := (CASE WHEN TG_OP <> 'DELETE' AND NEW.status = 'pending' THEN 1 ELSE 0 END)
             - (CASE WHEN TG_OP <> 'INSERT' AND OLD.status = 'pending' THEN 1 ELSE 0 END);
  r record;
BEGIN
  IF TG_OP = 'DELETE' THEN r := OLD; ELSE r := NEW; END IF;
  -- Not on delete: an account being deleted must not get a new row (0004).
  IF TG_OP <> 'DELETE' THEN
    INSERT INTO library.user_stats (user_id)
      SELECT x FROM unnest(ARRAY[r.follower_id, r.followee_id]) x ORDER BY x ON CONFLICT DO NOTHING;
  END IF;
  PERFORM 1 FROM library.user_stats WHERE user_id IN (r.follower_id, r.followee_id) ORDER BY user_id FOR NO KEY UPDATE;
  IF d_acc <> 0 THEN
    UPDATE library.user_stats SET following = following + d_acc WHERE user_id = r.follower_id;
    UPDATE library.user_stats SET followers = followers + d_acc WHERE user_id = r.followee_id;
  END IF;
  IF d_req <> 0 THEN
    UPDATE library.user_stats SET pending_requests = pending_requests + d_req WHERE user_id = r.followee_id;
  END IF;
  RETURN NULL;
END $$;

-- ── Books on a shelf ───────────────────────────────────────────────────────
-- Once per statement, not once per book: 200 books updated the same row 200 times.
CREATE FUNCTION social.shelf_item_count() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE social.shelf s
     SET book_count = s.book_count + CASE WHEN TG_OP = 'INSERT' THEN x.n ELSE -x.n END, updated_at = now()
    FROM (SELECT shelf_id, count(*)::int AS n FROM changed GROUP BY shelf_id) x
   WHERE s.id = x.shelf_id;
  RETURN NULL;
END $$;
DROP TRIGGER shelf_item_counters ON social.shelf_item;
CREATE TRIGGER shelf_item_added AFTER INSERT ON social.shelf_item
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION social.shelf_item_count();
CREATE TRIGGER shelf_item_gone AFTER DELETE ON social.shelf_item
  REFERENCING OLD TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION social.shelf_item_count();

-- ── A mute outlives leaving the group ──────────────────────────────────────
-- It was kept on the membership, so leaving and joining again ended it.
CREATE TABLE community.group_mute (
  group_id uuid NOT NULL REFERENCES community.reading_group ON DELETE CASCADE,
  user_id  uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  until    timestamptz NOT NULL,
  PRIMARY KEY (group_id, user_id)
);
CREATE INDEX group_mute_user ON community.group_mute (user_id);

CREATE FUNCTION community.keep_mute() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- Not when the account or the group itself is being deleted: there is nothing left to point at.
  INSERT INTO community.group_mute (group_id, user_id, until)
  SELECT g.id, u.id, OLD.muted_until FROM community.reading_group g, identity.app_user u
   WHERE g.id = OLD.group_id AND u.id = OLD.user_id
  ON CONFLICT (group_id, user_id) DO UPDATE SET until = EXCLUDED.until;
  RETURN NULL;
END $$;
CREATE TRIGGER group_mute_kept AFTER DELETE ON community.group_member
  FOR EACH ROW WHEN (OLD.muted_until IS NOT NULL) EXECUTE FUNCTION community.keep_mute();

CREATE FUNCTION community.restore_mute() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  kept timestamptz;
BEGIN
  DELETE FROM community.group_mute WHERE group_id = NEW.group_id AND user_id = NEW.user_id RETURNING until INTO kept;
  IF kept > now() THEN NEW.muted_until := kept; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER group_mute_back BEFORE INSERT ON community.group_member
  FOR EACH ROW EXECUTE FUNCTION community.restore_mute();

-- ── Activity ───────────────────────────────────────────────────────────────
-- A channel's newest posts, straight from an index, instead of every post of every channel a reader follows.
CREATE INDEX thread_group_posted ON community.thread (group_id, created_at DESC, id DESC)
  WHERE deleted_at IS NULL AND hidden_at IS NULL AND part_id IS NULL;
