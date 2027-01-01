-- Who has which books in hand, so that two sessions never read the same ones (docs/catalog/work-plan.md). A claim ends when the
-- round is recorded, or by itself after a week.
CREATE TABLE IF NOT EXISTS ref.work_claim (
  work_id     uuid PRIMARY KEY,
  round       text NOT NULL,
  claimed_at  timestamptz NOT NULL DEFAULT now()
);
