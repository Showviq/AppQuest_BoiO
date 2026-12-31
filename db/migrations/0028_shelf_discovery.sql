-- Finding shelves (D-124): by genre, newest, and "shelves with this book".

-- What a shelf is about: genre slugs of its books (src/lib/genres.ts), worked out when it is saved
-- (src/server/reader/shelf-themes.ts). After a change of the genre rules: npm run db:shelf-themes.
ALTER TABLE social.shelf ADD COLUMN themes text[] NOT NULL DEFAULT '{}';
CREATE INDEX shelf_themes ON social.shelf USING gin (themes) WHERE is_public AND deleted_at IS NULL;
CREATE INDEX shelf_new ON social.shelf (created_at DESC, id DESC) WHERE is_public AND deleted_at IS NULL;
-- A famous book is on very many shelves: the last ones to take it are looked at, not all.
CREATE INDEX shelf_item_work ON social.shelf_item (work_id, added_at DESC) INCLUDE (shelf_id);
