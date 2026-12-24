-- A book page shows the groups reading the book now (D-083); group posts no longer show there.
CREATE INDEX group_read_now ON community.group_read (work_id) WHERE finished_at IS NULL;
