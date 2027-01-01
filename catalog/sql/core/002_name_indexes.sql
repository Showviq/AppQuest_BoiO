-- A name or a publisher is looked up by its folded spelling (desk.named, the publisher patch): without these every line reads the whole table.
-- Safe to run again.
CREATE INDEX IF NOT EXISTS credit_name_norm ON core.credit (catalog.norm(name));
CREATE INDEX IF NOT EXISTS record_link_publisher_norm ON core.record_link (catalog.norm(publisher_said)) WHERE publisher_id IS NOT NULL;
ANALYZE core.credit;
ANALYZE core.record_link;
