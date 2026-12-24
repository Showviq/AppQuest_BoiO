-- Author posts and pieces in the database (D-079). Catalog ids (works, people) have no foreign key:
-- the catalog is swapped on load (0003); ops.reconcile_catalog_ids() moves them after a merge.

-- Notes, updates, excerpts and pieces (D-027, D-059). person_id = the catalog author whose verified
-- page the writer owns; NULL only for demo writers, who are invented and have no catalog page.
CREATE TABLE community.author_post (
  id            uuid PRIMARY KEY,
  user_id       uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  person_id     uuid,
  kind          text NOT NULL CHECK (kind IN ('note', 'excerpt', 'update', 'piece')),
  title         text CHECK (length(title) BETWEEN 1 AND 120),
  body          text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 30000),
  form          text CHECK (form IN ('poem', 'story', 'essay')),
  written_on    date,
  place         text CHECK (length(place) <= 60),
  work_id       uuid,
  pinned_comment_id uuid,
  like_count    int NOT NULL DEFAULT 0,
  dislike_count int NOT NULL DEFAULT 0,               -- shown to the writer only (D-027)
  comment_count int NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz,
  hidden_at     timestamptz,
  CHECK (kind <> 'piece' OR (form IS NOT NULL AND title IS NOT NULL))
);
CREATE INDEX author_post_recent ON community.author_post (created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX author_post_person ON community.author_post (person_id, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX author_post_user ON community.author_post (user_id, created_at DESC) WHERE deleted_at IS NULL;

CREATE TABLE community.author_post_reaction (
  user_id    uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  post_id    uuid NOT NULL REFERENCES community.author_post ON DELETE CASCADE,
  value      smallint NOT NULL CHECK (value IN (-1, 1)),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

-- Following a catalog author (their verified posts reach Activity).
CREATE TABLE social.entity_follow (
  user_id     uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  entity_type text NOT NULL CHECK (entity_type IN ('person')),
  entity_id   uuid NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, entity_type, entity_id)
);
CREATE INDEX entity_follow_entity ON social.entity_follow (entity_type, entity_id);

CREATE FUNCTION community.reaction_count() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    UPDATE community.author_post SET like_count = like_count - (OLD.value = 1)::int, dislike_count = dislike_count - (OLD.value = -1)::int WHERE id = OLD.post_id;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    UPDATE community.author_post SET like_count = like_count + (NEW.value = 1)::int, dislike_count = dislike_count + (NEW.value = -1)::int WHERE id = NEW.post_id;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER author_post_reaction_count AFTER INSERT OR UPDATE OR DELETE ON community.author_post_reaction
  FOR EACH ROW EXECUTE FUNCTION community.reaction_count();


ALTER TABLE community.comment DROP CONSTRAINT comment_target_type_check;
ALTER TABLE community.comment ADD CONSTRAINT comment_target_type_check CHECK (target_type IN ('log', 'series_review', 'shelf', 'author_post'));

CREATE FUNCTION community.author_post_comment_count() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  was boolean := TG_OP <> 'INSERT' AND OLD.target_type = 'author_post' AND OLD.deleted_at IS NULL AND OLD.hidden_at IS NULL;
  now_ boolean := TG_OP <> 'DELETE' AND NEW.target_type = 'author_post' AND NEW.deleted_at IS NULL AND NEW.hidden_at IS NULL;
BEGIN
  IF was AND NOT now_ THEN
    UPDATE community.author_post SET comment_count = comment_count - 1 WHERE id = OLD.target_id;
  ELSIF now_ AND NOT was THEN
    UPDATE community.author_post SET comment_count = comment_count + 1 WHERE id = NEW.target_id;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER author_post_comment_count AFTER INSERT OR UPDATE OR DELETE ON community.comment
  FOR EACH ROW EXECUTE FUNCTION community.author_post_comment_count();

ALTER TABLE ops.report DROP CONSTRAINT report_target_type_check;
ALTER TABLE ops.report ADD CONSTRAINT report_target_type_check CHECK (target_type IN ('shelf', 'author_post'));

ALTER TABLE ops.notification DROP CONSTRAINT notification_kind_check;
ALTER TABLE ops.notification ADD CONSTRAINT notification_kind_check
  CHECK (kind IN ('follow_request', 'follow_accepted', 'new_follower', 'heart', 'comment', 'reply', 'shelf_saved', 'highlight_heart',
                  'shelf_heart', 'shelf_comment', 'shelf_reply', 'author_post', 'post_comment', 'post_reply'));

-- After the catalog merges two records, follow them to the one that stays.
CREATE FUNCTION ops.reconcile_community_ids() RETURNS int LANGUAGE plpgsql AS $$
DECLARE
  n int := 0;
  k int;
BEGIN
  UPDATE community.author_post p SET work_id = d.new_id FROM catalog.redirect d WHERE d.entity_type = 'work' AND d.old_id = p.work_id;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  UPDATE community.author_post p SET person_id = d.new_id FROM catalog.redirect d WHERE d.entity_type = 'person' AND d.old_id = p.person_id;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  INSERT INTO social.entity_follow (user_id, entity_type, entity_id, created_at)
    SELECT f.user_id, f.entity_type, d.new_id, f.created_at FROM social.entity_follow f
    JOIN catalog.redirect d ON d.entity_type = f.entity_type AND d.old_id = f.entity_id ON CONFLICT DO NOTHING;
  DELETE FROM social.entity_follow f USING catalog.redirect d WHERE d.entity_type = f.entity_type AND d.old_id = f.entity_id;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  RETURN n;
END $$;
CREATE OR REPLACE FUNCTION ops.reconcile_catalog_ids() RETURNS int LANGUAGE sql AS $$
  SELECT ops.reconcile_work_ids() + ops.reconcile_series_ids() + ops.reconcile_community_ids()
$$;
