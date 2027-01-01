-- Continuous curation (docs/catalog/overview.md "Who may correct what").
-- An AI curator (and staff) work in runs: each run reviews queue items, staff notes and
-- probed titles, and records every action here. Actions that change the catalog also
-- write a catalog.decision (revocable, applied by `desk intake`); this table is the
-- journal the admin panel shows. Re-runnable.

CREATE TABLE IF NOT EXISTS catalog.curation_run (
    id          bigserial PRIMARY KEY,
    started_at  timestamptz NOT NULL DEFAULT now(),
    finished_at timestamptz,
    actor       text NOT NULL,              -- 'ai-curator' or 'staff:<user id>'
    mode        text NOT NULL,              -- 'notes' | 'queue' | 'probe' | 'rules' | 'mixed'
    summary     jsonb NOT NULL DEFAULT '{}',-- counts per action, kinds covered, build stats …
    journal     text                         -- path of the run's journal (internal/catalog-curation/journal/…)
);

CREATE TABLE IF NOT EXISTS catalog.curation_action (
    id            bigserial PRIMARY KEY,
    run_id        bigint REFERENCES catalog.curation_run (id) ON DELETE SET NULL,
    at            timestamptz NOT NULL DEFAULT now(),
    action        text NOT NULL,   -- 'merge_work' | 'same_person' | 'not_same_person' | 'translator_credit'
                                   -- | 'drop_credit' | 'hide' | 'unlist' | 'set_kind' | 'reject' | 'skip'
                                   -- | 'note_resolved' | 'rule_change' | 'audited_ok'
    entity_type   text,            -- 'work' | 'person' | 'publisher' | 'edition' | 'series'
    entity_id     uuid,
    object_id     uuid,            -- the other side (merge target, same person …)
    decision_id   bigint,          -- catalog.decision written for this action, if any
    override_id   bigint,          -- catalog.override written for this action, if any
    queue_id      bigint,          -- catalog.review_queue item decided, if any
    suggestion_id bigint,          -- catalog.suggestion (staff note / reader report) resolved, if any
    confidence    text,            -- 'high' | 'medium' | 'low'
    reason        text NOT NULL,   -- one line, readable by staff
    pattern       text,            -- name of the pattern/rule this generalises to (internal/catalog-curation/patterns.md)
    revoked_at    timestamptz,
    revoked_by    text
);
CREATE INDEX IF NOT EXISTS curation_action_run ON catalog.curation_action (run_id);
CREATE INDEX IF NOT EXISTS curation_action_entity ON catalog.curation_action (entity_type, entity_id);
CREATE INDEX IF NOT EXISTS curation_action_at ON catalog.curation_action (at DESC);

-- Which works/people/publishers have been audited (probe mode), so runs don't repeat them.
CREATE TABLE IF NOT EXISTS catalog.curation_audit (
    entity_type text NOT NULL,
    entity_id   uuid NOT NULL,
    audited_at  timestamptz NOT NULL DEFAULT now(),
    run_id      bigint,
    result      text NOT NULL,     -- 'ok' | 'fixed' | 'queued'
    PRIMARY KEY (entity_type, entity_id)
);

-- Staff notes: staff use "Suggest an edit" too; their reports are notes for the curator.
ALTER TABLE catalog.suggestion ADD COLUMN IF NOT EXISTS is_staff boolean NOT NULL DEFAULT false;
ALTER TABLE catalog.suggestion ADD COLUMN IF NOT EXISTS pattern text;  -- pattern the fix generalised to

-- What a work looked like when audited (md5 of edition count, title, author ids); probe re-audits
-- works whose fingerprint changed (new editions, merges, new authors) or that are 6+ months old.
ALTER TABLE catalog.curation_audit ADD COLUMN IF NOT EXISTS fingerprint text;

-- sha1 of the decision line as applied (canonical JSON): `curate apply` makes a line that already
-- has a live (not revoked) action a no-op, so re-applying a decisions file never writes twice.
ALTER TABLE catalog.curation_action ADD COLUMN IF NOT EXISTS line_hash text;
CREATE INDEX IF NOT EXISTS curation_action_line_hash ON catalog.curation_action (line_hash) WHERE line_hash IS NOT NULL;
