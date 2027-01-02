-- Two reasons of their own for a report: a word filter would stop honest talk about religion, so readers say what offends.
ALTER TABLE ops.report DROP CONSTRAINT report_reason_check;
ALTER TABLE ops.report ADD CONSTRAINT report_reason_check
  CHECK (reason IN ('spam', 'harassment', 'religion', 'sexual', 'piracy', 'spoiler', 'other'));
