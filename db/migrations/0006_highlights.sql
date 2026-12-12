-- Highlights (D-027, D-040): short passages a reader keeps from a book, public (default) or private,
-- with hearts. Limits match src/lib/limits.ts (400 characters, 60 words, 500-character note).

CREATE TABLE library.highlight (
  id          uuid PRIMARY KEY,                       -- client-made: a retried save is one highlight
  user_id     uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  work_id     uuid NOT NULL,
  page        int CHECK (page > 0 AND page <= 100000),
  body        text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 400
                AND cardinality(regexp_split_to_array(btrim(body), '\s+')) <= 60),
  note        text CHECK (length(note) <= 500),
  has_spoiler boolean NOT NULL DEFAULT false,
  source      text NOT NULL DEFAULT 'typed' CHECK (source IN ('typed', 'scan')),
  -- public: profile, book page, Browse, Activity (still subject to account privacy and blocks);
  -- private: the owner only.
  visibility  text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'private')),
  heart_count int NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz,
  hidden_at   timestamptz
);
CREATE INDEX highlight_user_recent ON library.highlight (user_id, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX highlight_work_recent ON library.highlight (work_id, created_at DESC)
  WHERE deleted_at IS NULL AND hidden_at IS NULL AND visibility = 'public';

CREATE TABLE library.highlight_heart (
  user_id      uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  highlight_id uuid NOT NULL REFERENCES library.highlight ON DELETE CASCADE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (highlight_id, user_id)
);
CREATE INDEX highlight_heart_user ON library.highlight_heart (user_id, created_at DESC);

CREATE FUNCTION library.highlight_heart_count() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE library.highlight SET heart_count = heart_count + CASE WHEN TG_OP = 'INSERT' THEN 1 ELSE -1 END
   WHERE id = CASE WHEN TG_OP = 'INSERT' THEN NEW.highlight_id ELSE OLD.highlight_id END;
  RETURN NULL;
END $$;
CREATE TRIGGER highlight_heart_count AFTER INSERT OR DELETE ON library.highlight_heart
  FOR EACH ROW EXECUTE FUNCTION library.highlight_heart_count();

ALTER TABLE ops.notification DROP CONSTRAINT notification_kind_check;
ALTER TABLE ops.notification ADD CONSTRAINT notification_kind_check
  CHECK (kind IN ('follow_request', 'follow_accepted', 'new_follower', 'heart', 'comment', 'reply', 'shelf_saved', 'highlight_heart'));
CREATE UNIQUE INDEX notification_highlight_heart_once ON ops.notification (user_id, actor_id, object_id) WHERE kind = 'highlight_heart';

-- Merged books: highlights follow the surviving work id too (0003).
CREATE OR REPLACE FUNCTION ops.reconcile_catalog_ids() RETURNS int LANGUAGE plpgsql AS $$
DECLARE
  n int := 0;
  k int;
BEGIN
  CREATE TEMP TABLE _redir ON COMMIT DROP AS
    SELECT old_id, new_id FROM catalog.redirect WHERE entity_type = 'work';

  DELETE FROM library.entry e USING _redir d, library.entry keep
   WHERE e.work_id = d.old_id AND keep.user_id = e.user_id AND keep.work_id = d.new_id
     AND keep.updated_at >= e.updated_at;
  DELETE FROM library.entry keep USING _redir d, library.entry e
   WHERE e.work_id = d.old_id AND keep.user_id = e.user_id AND keep.work_id = d.new_id;
  UPDATE library.entry e SET work_id = d.new_id FROM _redir d WHERE e.work_id = d.old_id;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;

  DELETE FROM social.shelf_item s USING _redir d, social.shelf_item keep
   WHERE s.work_id = d.old_id AND keep.shelf_id = s.shelf_id AND keep.work_id = d.new_id;
  UPDATE social.shelf_item s SET work_id = d.new_id FROM _redir d WHERE s.work_id = d.old_id;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;

  UPDATE library.log t SET work_id = d.new_id FROM _redir d WHERE t.work_id = d.old_id;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  UPDATE library.reading_session t SET work_id = d.new_id FROM _redir d WHERE t.work_id = d.old_id;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  UPDATE library.note t SET work_id = d.new_id FROM _redir d WHERE t.work_id = d.old_id;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  UPDATE library.highlight t SET work_id = d.new_id FROM _redir d WHERE t.work_id = d.old_id;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  UPDATE social.activity t SET work_id = d.new_id FROM _redir d WHERE t.work_id = d.old_id;
  UPDATE social.shelf t SET cover_work_id = d.new_id FROM _redir d WHERE t.cover_work_id = d.old_id;

  PERFORM library.recount_work_stats();
  RETURN n;
END $$;
