-- D-072: page numbers are read against the reader's own copy. edition_id says which edition it is;
-- copy_pages is its length: the edition's when it was picked, or what the reader typed (many editions
-- have no page count, and a copy may differ from the record). NULL = not known.
ALTER TABLE library.entry ADD COLUMN copy_pages int CHECK (copy_pages BETWEEN 1 AND 100000);
