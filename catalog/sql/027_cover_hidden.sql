-- A cover we choose not to show, against one its rights holder wants gone: the hidden one keeps its files and comes back without a new fetch (covers.py).
ALTER TABLE clean.cover_takedown ADD COLUMN IF NOT EXISTS keep_files boolean NOT NULL DEFAULT false;
