-- Who keeps the catalog right (docs/07-catalog-plan.md D; catalog/README.md "Decisions").
-- All persistent: never truncated by build. Idempotent: apply directly with psql
--   docker exec -i boio-catalog-db psql -U boio -d boio_catalog < catalog/sql/005_review.sql
--
-- review_queue  pipeline's uncertain matches (001) + a librarian's decision (status/note here)
-- decision      approvals overrides can't express (link two people, merge works …): build re-applies
-- override      field edits (001) + where they came from and the value they replaced
-- suggestion    "Suggest an edit / report a problem" from readers
-- claim / owner authors and publishers claiming their page; owners edit safe fields of their books
-- edit_log      every librarian / owner action, for audit and undo
--
-- App-originated items live in their own tables, not in review_queue: build deletes open
-- review_queue rows it no longer produces.

-- review_queue.status: open | accepted | rejected | skipped (skipped = look later; build keeps it)
ALTER TABLE catalog.review_queue ADD COLUMN IF NOT EXISTS note text;
CREATE INDEX IF NOT EXISTS review_queue_kind_status ON catalog.review_queue (kind, status, id);

-- override: where an edit came from (review:<id> | suggestion:<id> | owner:<claim id> | manual),
-- the value it replaced (for undo), and whether a librarian still has to spot-check it
-- (check_status 'pending' for owner edits → 'ok'; a reverted edit's row is deleted).
ALTER TABLE catalog.override ADD COLUMN IF NOT EXISTS source       text;
ALTER TABLE catalog.override ADD COLUMN IF NOT EXISTS old_value    jsonb;
ALTER TABLE catalog.override ADD COLUMN IF NOT EXISTS check_status text;
ALTER TABLE catalog.override ADD COLUMN IF NOT EXISTS checked_by   text;
ALTER TABLE catalog.override ADD COLUMN IF NOT EXISTS checked_at   timestamptz;
CREATE INDEX IF NOT EXISTS override_check ON catalog.override (check_status) WHERE check_status IS NOT NULL;
CREATE INDEX IF NOT EXISTS override_source ON catalog.override (source);

-- Structural decisions the pipeline re-applies on every build (README "Decisions" lists what
-- build must do per kind). Subject/object are entity ids (followed through catalog.redirect);
-- person/publisher decisions also carry the key_map natural keys in data (a_key, b_key).
--   same_person / not_same_person          person a = / ≠ person b
--   same_publisher / not_same_publisher    publisher a = / ≠ publisher b
--   merge_work                             work a (subject) into work b (object)
--   not_same_work                          works a, b never merge
--   split_edition                          edition (subject) out of work (object) into its own work
--   translator_credit                      work a's credited authors are translators; a merges into b
--   isbn_same_edition                      data {isbn, source, source_id}: don't split this record off the ISBN
--   work_relation                          work a adaptation_of work b (data.detail)
--   work_wikidata                          work a is Wikidata item data.qid
--   person_wikidata                        person a is Wikidata item data.qid
--   drop_credit                            person (object) is not data.role on work a (subject)
CREATE TABLE IF NOT EXISTS catalog.decision (
  id           bigserial PRIMARY KEY,
  kind         text NOT NULL,
  subject_type text NOT NULL,                  -- work | edition | person | publisher
  subject_id   uuid,
  object_type  text,
  object_id    uuid,
  data         jsonb NOT NULL DEFAULT '{}',
  source       text,                           -- review:<id> | suggestion:<id>
  decided_by   text NOT NULL,
  note         text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  revoked_at   timestamptz,                    -- undone: build ignores it
  revoked_by   text
);
CREATE INDEX IF NOT EXISTS decision_kind ON catalog.decision (kind) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS decision_subject ON catalog.decision (subject_id);
CREATE INDEX IF NOT EXISTS decision_source ON catalog.decision (source);

-- Reader reports. No personal data beyond the signed-in user's id (rate limits are in memory), except a rights
-- holder's cover removal (remove_cover, D-078): data {"cover", "name", "contact"}, read by staff only.
CREATE TABLE IF NOT EXISTS catalog.suggestion (
  id           bigserial PRIMARY KEY,
  entity_type  text NOT NULL,                  -- work | person | publisher
  entity_id    uuid NOT NULL,
  reason       text NOT NULL,                  -- wrong_author | duplicate | wrong_title | wrong_year | wrong_cover | not_a_book | remove_cover | other
  target_id    uuid,                           -- duplicate of … (same entity type)
  note         text,
  reporter_id  text,                           -- app user id, NULL when signed out
  status       text NOT NULL DEFAULT 'open',   -- open | accepted | rejected | skipped
  decided_by   text,
  decided_at   timestamptz,
  decision_note text,
  created_at   timestamptz NOT NULL DEFAULT now()
);
-- series suggestions: {"pos": 5} the number, {"value": "…"} the new name or kind
ALTER TABLE catalog.suggestion ADD COLUMN IF NOT EXISTS data jsonb;
CREATE INDEX IF NOT EXISTS suggestion_status ON catalog.suggestion (status, id);
CREATE INDEX IF NOT EXISTS suggestion_entity ON catalog.suggestion (entity_type, entity_id);

-- "Claim this page" (authors, publishers).
CREATE TABLE IF NOT EXISTS catalog.claim (
  id           bigserial PRIMARY KEY,
  entity_type  text NOT NULL,                  -- person | publisher
  entity_id    uuid NOT NULL,
  user_id      text NOT NULL,
  evidence     text NOT NULL,
  link         text,
  status       text NOT NULL DEFAULT 'open',   -- open | approved | rejected | skipped | revoked
  decided_by   text,
  decided_at   timestamptz,
  note         text,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS claim_one_open ON catalog.claim (entity_type, entity_id, user_id) WHERE status IN ('open', 'skipped');
CREATE INDEX IF NOT EXISTS claim_status ON catalog.claim (status, id);

-- Verified owners of an author / publisher page. A row = the page is claimed (verified badge).
-- user_id 'demo:<id>' = the demo storefronts in src/lib/mock/catalog-map.ts (no real user).
CREATE TABLE IF NOT EXISTS catalog.owner (
  entity_type text NOT NULL,
  entity_id   uuid NOT NULL,
  user_id     text NOT NULL,
  claim_id    bigint,
  verified_by text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (entity_type, entity_id, user_id)
);
CREATE INDEX IF NOT EXISTS owner_user ON catalog.owner (user_id);

INSERT INTO catalog.owner (entity_type, entity_id, user_id, verified_by) VALUES
  ('publisher', 'c82f6d3e-9182-40c5-a229-8ddd8cf55392', 'demo:onnoprokash', 'demo'),
  ('publisher', '3708a9d3-4de9-48a8-9796-468f6f5794a0', 'demo:prothoma', 'demo'),
  ('publisher', '4c120841-6e89-4baf-8428-25e9c8c32034', 'demo:batighor', 'demo')
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS catalog.edit_log (
  id          bigserial PRIMARY KEY,
  at          timestamptz NOT NULL DEFAULT now(),
  actor       text NOT NULL,                   -- user id
  action      text NOT NULL,                   -- decide | undo | owner_edit | revert | claim_approve …
  ref         text,                            -- review:<id> | suggestion:<id> | claim:<id> | override:<id>
  detail      jsonb NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS edit_log_ref ON catalog.edit_log (ref);
