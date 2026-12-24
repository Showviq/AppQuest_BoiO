-- A publisher's own look and sections on its page (D-089). publisher_id is a catalog id: no foreign key (0003).
CREATE TABLE community.publisher_page (
  publisher_id  uuid PRIMARY KEY,
  colour        text CHECK (colour ~ '^#[0-9a-f]{6}$'),       -- NULL = Boi-O's own colours
  colour_2      text CHECK (colour_2 ~ '^#[0-9a-f]{6}$'),
  cover_key     text,                                         -- file under .data/publisher-pictures
  logo_key      text,
  picture_version int NOT NULL DEFAULT 0,
  sections      jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(sections) = 'array'),
  version       int NOT NULL DEFAULT 0,                       -- goes up with each save: two editors can't undo each other unseen
  updated_by    uuid REFERENCES identity.app_user ON DELETE SET NULL,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CHECK ((colour IS NULL) = (colour_2 IS NULL))
);

-- After a merge the kept publisher's own page wins; the other's moves only when there is none.
CREATE FUNCTION ops.reconcile_publisher_pages() RETURNS int LANGUAGE plpgsql AS $$
DECLARE
  n int;
BEGIN
  UPDATE community.publisher_page p SET publisher_id = d.new_id
    FROM (SELECT DISTINCT ON (r.new_id) r.old_id, r.new_id FROM catalog.redirect r
          JOIN community.publisher_page x ON x.publisher_id = r.old_id
          WHERE r.entity_type = 'publisher' ORDER BY r.new_id, x.updated_at DESC) d
    WHERE d.old_id = p.publisher_id AND NOT EXISTS (SELECT 1 FROM community.publisher_page k WHERE k.publisher_id = d.new_id);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
CREATE OR REPLACE FUNCTION ops.reconcile_catalog_ids() RETURNS int LANGUAGE sql AS $$
  SELECT ops.reconcile_work_ids() + ops.reconcile_series_ids() + ops.reconcile_community_ids() + ops.reconcile_group_ids() + ops.reconcile_publisher_ids() + ops.reconcile_publisher_pages()
$$;
