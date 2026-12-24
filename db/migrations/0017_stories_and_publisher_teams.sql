-- Stories in parts, a writer's pinned piece, publisher posts and publisher teams (D-087). Catalog ids
-- (people, publishers) have no foreign key (0003); ops.reconcile_community_ids() moves them after a merge.

-- A story or essay published in parts. Its parts are author posts of kind 'piece'.
CREATE TABLE community.story (
  id          uuid PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  person_id   uuid,                                 -- the author page it stands on; NULL = the writer's profile
  title       text NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  form        text NOT NULL CHECK (form IN ('story', 'essay')),
  finished_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz
);
CREATE INDEX story_user ON community.story (user_id) WHERE deleted_at IS NULL;
CREATE INDEX story_person ON community.story (person_id) WHERE deleted_at IS NULL;

CREATE TABLE community.story_follow (
  user_id    uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  story_id   uuid NOT NULL REFERENCES community.story ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, story_id)
);
CREATE INDEX story_follow_story ON community.story_follow (story_id);

ALTER TABLE community.author_post
  ADD COLUMN story_id uuid REFERENCES community.story ON DELETE CASCADE,
  ADD COLUMN part_no int CHECK (part_no > 0),
  ADD COLUMN pinned_at timestamptz,                 -- first on the writer's page
  ADD COLUMN publisher_id uuid,                     -- posted for a publisher by one of its team
  ADD CHECK ((story_id IS NULL) = (part_no IS NULL)),
  ADD CHECK (story_id IS NULL OR kind = 'piece'),
  ADD CHECK (publisher_id IS NULL OR (person_id IS NULL AND kind = 'update'));
CREATE INDEX author_post_story ON community.author_post (story_id, part_no) WHERE story_id IS NOT NULL;
CREATE INDEX author_post_publisher ON community.author_post (publisher_id, created_at DESC) WHERE publisher_id IS NOT NULL;

ALTER TABLE social.entity_follow DROP CONSTRAINT entity_follow_entity_type_check;
ALTER TABLE social.entity_follow ADD CONSTRAINT entity_follow_entity_type_check CHECK (entity_type IN ('person', 'publisher'));

-- A publisher's team: its admins are the verified owners (catalog.owner); its editors are here.
CREATE TABLE community.publisher_editor (
  publisher_id uuid NOT NULL,
  user_id      uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  added_by     uuid REFERENCES identity.app_user ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (publisher_id, user_id)
);
CREATE INDEX publisher_editor_user ON community.publisher_editor (user_id);
CREATE TABLE community.publisher_invite (
  publisher_id uuid NOT NULL,
  user_id      uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  role         text NOT NULL CHECK (role IN ('admin', 'editor')),
  invited_by   uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (publisher_id, user_id)
);

ALTER TABLE ops.notification DROP CONSTRAINT notification_kind_check;
ALTER TABLE ops.notification ADD CONSTRAINT notification_kind_check
  CHECK (kind IN ('follow_request', 'follow_accepted', 'new_follower', 'heart', 'comment', 'reply', 'shelf_saved', 'highlight_heart',
                  'shelf_heart', 'shelf_comment', 'shelf_reply', 'author_post', 'post_comment', 'post_reply',
                  'thread_heart', 'thread_comment', 'thread_reply', 'group_request', 'group_approved', 'group_role', 'group_read',
                  'story_part', 'publisher_post', 'team_invite', 'team_role', 'page_removed'));

-- After the catalog merges two records, follow them to the one that stays.
CREATE FUNCTION ops.reconcile_publisher_ids() RETURNS int LANGUAGE plpgsql AS $$
DECLARE
  n int := 0;
  k int;
BEGIN
  UPDATE community.story s SET person_id = d.new_id FROM catalog.redirect d WHERE d.entity_type = 'person' AND d.old_id = s.person_id;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  UPDATE community.author_post p SET publisher_id = d.new_id FROM catalog.redirect d WHERE d.entity_type = 'publisher' AND d.old_id = p.publisher_id;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  INSERT INTO community.publisher_editor (publisher_id, user_id, added_by, created_at)
    SELECT d.new_id, e.user_id, e.added_by, e.created_at FROM community.publisher_editor e
    JOIN catalog.redirect d ON d.entity_type = 'publisher' AND d.old_id = e.publisher_id ON CONFLICT DO NOTHING;
  DELETE FROM community.publisher_editor e USING catalog.redirect d WHERE d.entity_type = 'publisher' AND d.old_id = e.publisher_id;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  DELETE FROM community.publisher_invite i USING catalog.redirect d WHERE d.entity_type = 'publisher' AND d.old_id = i.publisher_id;
  RETURN n;
END $$;
CREATE OR REPLACE FUNCTION ops.reconcile_catalog_ids() RETURNS int LANGUAGE sql AS $$
  SELECT ops.reconcile_work_ids() + ops.reconcile_series_ids() + ops.reconcile_community_ids() + ops.reconcile_group_ids() + ops.reconcile_publisher_ids()
$$;
