-- Polls. One table for both kinds: a poll in a group belongs to a thread, whose title is the question and
-- whose comments, pins, reports and moderation it shares; a poll by Boi-O has no thread and its own question.

CREATE TABLE community.poll (
  id          uuid PRIMARY KEY,
  thread_id   uuid UNIQUE REFERENCES community.thread ON DELETE CASCADE,
  question_en text CHECK (length(btrim(question_en)) BETWEEN 1 AND 120),
  question_bn text CHECK (length(btrim(question_bn)) BETWEEN 1 AND 120),
  created_by  uuid REFERENCES identity.app_user ON DELETE SET NULL,
  closes_at   timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz,
  CHECK (thread_id IS NOT NULL OR (question_en IS NOT NULL AND question_bn IS NOT NULL))
);
CREATE INDEX poll_boio ON community.poll (created_at DESC) WHERE thread_id IS NULL AND deleted_at IS NULL;

CREATE TABLE community.poll_option (
  poll_id  uuid NOT NULL REFERENCES community.poll ON DELETE CASCADE,
  n        smallint NOT NULL CHECK (n BETWEEN 1 AND 6),
  label    text NOT NULL CHECK (length(btrim(label)) BETWEEN 1 AND 60),
  label_bn text CHECK (length(btrim(label_bn)) BETWEEN 1 AND 60),
  PRIMARY KEY (poll_id, n)
);

-- One answer per reader; it can change until the poll closes. Only counts are ever shown.
CREATE TABLE community.poll_vote (
  poll_id  uuid NOT NULL,
  user_id  uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  n        smallint NOT NULL,
  voted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (poll_id, user_id),
  FOREIGN KEY (poll_id, n) REFERENCES community.poll_option ON DELETE CASCADE
);
CREATE INDEX poll_vote_user ON community.poll_vote (user_id);
