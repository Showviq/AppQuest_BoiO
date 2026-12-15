-- clean.patch op 'tag' (docs/12-clean-sources.md "Two people under one name"): value {"name", "tag"} marks
-- one record's credit of that name as a person apart from other records' same spelling. The record's
-- data is unchanged; build keys that credit as its own name node ("n:<key>#<tag>").
ALTER TABLE clean.patch DROP CONSTRAINT IF EXISTS patch_op_check;
ALTER TABLE clean.patch ADD CONSTRAINT patch_op_check CHECK (op IN ('set', 'drop', 'tag'));
