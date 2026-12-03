-- Newest event seen in the source database, so a paused or failing source shows how far it is behind.
BEGIN;
ALTER TABLE medicuria_analytics_feed.cursors ADD COLUMN source_head_at timestamptz;
COMMIT;
