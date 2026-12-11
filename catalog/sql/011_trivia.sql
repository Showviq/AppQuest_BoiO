-- "Did you know?" / "জানেন কি?" facts about famous works (catalog/RULES.md "Trivia"; code:
-- boio_catalog/trivia.py). Idempotent and additive: apply directly with psql
--   docker exec -i boio-catalog-db psql -U boio -d boio_catalog < catalog/sql/011_trivia.sql
--
-- Each row is one template sentence in Bangla and English made from data only (Wikidata claims or
-- a catalog count), never free text. `basis` names where it came from (e.g. 'wikidata:P144',
-- 'catalog:publishers'), `data` keeps the QIDs and values it rests on.
--
-- Persistent (never truncated or swapped by build): written by `trivia apply --tag <tag>`, revoked by
-- `trivia revoke --tag <tag>` (revoked_at set, never deleted). The work is stored as its id at apply
-- time plus, when matched, the Wikidata QID of the work item; readers follow catalog.redirect (a
-- merge keeps the facts) and a hidden or vanished work shows nothing. Re-run `trivia plan` / `apply`
-- after a build: ids are stable (uuid from QID or work id + kind + subject), counts are refreshed,
-- facts the new run no longer makes are revoked.
--
-- `interest` (0–100) ranks facts; the app shows only interest >= 50 (routine metadata such as the
-- first-publication year or a plain publisher count is stored with a low score and not shown).

CREATE TABLE IF NOT EXISTS catalog.trivia (
  id           uuid PRIMARY KEY,                -- stable: trivia.fact_id(key, kind, subject)
  work_id      uuid NOT NULL,                   -- catalog.work at apply time (follow catalog.redirect)
  wikidata_qid text,                            -- the work's Wikidata item, when the fact came from it
  kind         text NOT NULL,                   -- adaptation | award | banned | serialised | translations |
                                                --   inspired_by | inspired | first_appearance |
                                                --   publishers | setting | first_published
  text_bn      text NOT NULL,
  text_en      text NOT NULL,
  data         jsonb NOT NULL DEFAULT '{}'::jsonb,
  basis        text NOT NULL,                   -- wikidata:<property> | catalog:<count>
  interest     int NOT NULL,                    -- 0–100; shown when >= 50
  rank         int NOT NULL DEFAULT 0,          -- order inside one work (lower first)
  source       text NOT NULL,                   -- run tag: wd:trivia-<n> | librarian
  created_at   timestamptz NOT NULL DEFAULT now(),
  revoked_at   timestamptz,
  revoked_by   text
);
CREATE INDEX IF NOT EXISTS trivia_work ON catalog.trivia (work_id) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS trivia_source ON catalog.trivia (source);

-- Live facts with the current work id (merges followed). The app reads this view.
CREATE OR REPLACE VIEW catalog.trivia_live AS
SELECT t.id, coalesce(r.new_id, t.work_id) AS work_id, t.wikidata_qid, t.kind, t.text_bn, t.text_en,
       t.data, t.basis, t.interest, t.rank
FROM catalog.trivia t
LEFT JOIN catalog.redirect r ON r.old_id = t.work_id
WHERE t.revoked_at IS NULL;
