-- A thread or channel post can name up to five books, or none (D-083): its books move to their own table,
-- and it shows on each one's page. Weekly threads of a reading keep their one book here too.
CREATE TABLE community.thread_book (
  thread_id uuid NOT NULL REFERENCES community.thread ON DELETE CASCADE,
  work_id   uuid NOT NULL,
  pos       smallint NOT NULL CHECK (pos BETWEEN 1 AND 5),
  PRIMARY KEY (thread_id, work_id)
);
CREATE INDEX thread_book_work ON community.thread_book (work_id);
INSERT INTO community.thread_book (thread_id, work_id, pos) SELECT id, work_id, 1 FROM community.thread WHERE work_id IS NOT NULL;
DROP INDEX community.thread_work;
ALTER TABLE community.thread DROP COLUMN work_id;

CREATE OR REPLACE FUNCTION ops.reconcile_group_ids() RETURNS int LANGUAGE plpgsql AS $$
DECLARE
  n int := 0;
  k int;
BEGIN
  INSERT INTO community.thread_book (thread_id, work_id, pos)
    SELECT b.thread_id, d.new_id, b.pos FROM community.thread_book b
    JOIN catalog.redirect d ON d.entity_type = 'work' AND d.old_id = b.work_id ON CONFLICT DO NOTHING;
  DELETE FROM community.thread_book b USING catalog.redirect d WHERE d.entity_type = 'work' AND d.old_id = b.work_id;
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
