-- Hearts and reviews on a series (D-067). No stars: a series shows the average its books earned.
-- series_id points into catalog.series without a foreign key (0003: the catalog is swapped on load).

CREATE TABLE library.series_heart (
  user_id    uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  series_id  uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (series_id, user_id)
);
CREATE INDEX series_heart_user ON library.series_heart (user_id, created_at DESC);

CREATE TABLE library.series_review (
  id            uuid PRIMARY KEY,                    -- client-made, so a retry is one review
  user_id       uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  series_id     uuid NOT NULL,
  review        text NOT NULL CHECK (length(btrim(review)) BETWEEN 1 AND 5000),
  has_spoiler   boolean NOT NULL DEFAULT false,
  heart_count   int NOT NULL DEFAULT 0,
  comment_count int NOT NULL DEFAULT 0,
  comments_off  boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz,
  hidden_at     timestamptz
);
-- One review per reader and series; writing again edits it.
CREATE UNIQUE INDEX series_review_once ON library.series_review (user_id, series_id) WHERE deleted_at IS NULL;
CREATE INDEX series_review_list ON library.series_review (series_id, created_at DESC) WHERE deleted_at IS NULL;

CREATE TABLE library.series_review_heart (
  user_id    uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  review_id  uuid NOT NULL REFERENCES library.series_review ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (review_id, user_id)
);
CREATE INDEX series_review_heart_user ON library.series_review_heart (user_id, created_at DESC);

CREATE FUNCTION library.series_review_heart_count() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE library.series_review SET heart_count = heart_count + 1 WHERE id = NEW.review_id;
  ELSE
    UPDATE library.series_review SET heart_count = heart_count - 1 WHERE id = OLD.review_id;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER series_review_heart_count AFTER INSERT OR DELETE ON library.series_review_heart
  FOR EACH ROW EXECUTE FUNCTION library.series_review_heart_count();

-- Comments: the same two-level threads as book reviews.
ALTER TABLE community.comment DROP CONSTRAINT comment_target_type_check;
ALTER TABLE community.comment ADD CONSTRAINT comment_target_type_check CHECK (target_type IN ('log', 'series_review'));

CREATE FUNCTION library.series_review_comment_count() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  was boolean := TG_OP <> 'INSERT' AND OLD.target_type = 'series_review' AND OLD.deleted_at IS NULL AND OLD.hidden_at IS NULL;
  now_ boolean := TG_OP <> 'DELETE' AND NEW.target_type = 'series_review' AND NEW.deleted_at IS NULL AND NEW.hidden_at IS NULL;
BEGIN
  IF was AND NOT now_ THEN
    UPDATE library.series_review SET comment_count = comment_count - 1 WHERE id = OLD.target_id;
  ELSIF now_ AND NOT was THEN
    UPDATE library.series_review SET comment_count = comment_count + 1 WHERE id = NEW.target_id;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER series_review_comment_count AFTER INSERT OR UPDATE OR DELETE ON community.comment
  FOR EACH ROW EXECUTE FUNCTION library.series_review_comment_count();

-- What hearts, comments and notifications need of a review, whatever it is about (live ones only).
CREATE VIEW library.review_ref AS
  SELECT id, 'log'::text AS kind, user_id, comments_off, work_id, NULL::uuid AS series_id
  FROM library.log WHERE deleted_at IS NULL AND hidden_at IS NULL
  UNION ALL
  SELECT id, 'series_review', user_id, comments_off, NULL, series_id
  FROM library.series_review WHERE deleted_at IS NULL AND hidden_at IS NULL;

-- Two series merged by the catalog: hearts and reviews move to the surviving one. A reader who
-- reviewed both keeps the newer review.
CREATE FUNCTION ops.reconcile_series_ids() RETURNS int LANGUAGE plpgsql AS $$
DECLARE
  n int := 0;
  k int;
BEGIN
  INSERT INTO library.series_heart (user_id, series_id, created_at)
    SELECT h.user_id, d.new_id, h.created_at FROM library.series_heart h
    JOIN catalog.redirect d ON d.entity_type = 'series' AND d.old_id = h.series_id
    ON CONFLICT DO NOTHING;
  DELETE FROM library.series_heart h USING catalog.redirect d WHERE d.entity_type = 'series' AND d.old_id = h.series_id;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;

  UPDATE library.series_review r SET deleted_at = now()
    FROM (SELECT r2.id, row_number() OVER (PARTITION BY r2.user_id, coalesce(d.new_id, r2.series_id) ORDER BY r2.updated_at DESC) AS nth
          FROM library.series_review r2
          LEFT JOIN catalog.redirect d ON d.entity_type = 'series' AND d.old_id = r2.series_id
          WHERE r2.deleted_at IS NULL) x
    WHERE x.id = r.id AND x.nth > 1;
  UPDATE library.series_review r SET series_id = d.new_id FROM catalog.redirect d
    WHERE d.entity_type = 'series' AND d.old_id = r.series_id;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  RETURN n;
END $$;

-- ops.reconcile_catalog_ids() stays the one call after a catalog load.
ALTER FUNCTION ops.reconcile_catalog_ids() RENAME TO reconcile_work_ids;
CREATE FUNCTION ops.reconcile_catalog_ids() RETURNS int LANGUAGE sql AS $$
  SELECT ops.reconcile_work_ids() + ops.reconcile_series_ids()
$$;
