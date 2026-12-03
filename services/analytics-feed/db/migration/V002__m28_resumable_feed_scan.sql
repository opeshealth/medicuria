-- Continue a bounded source scan using the last acknowledged row and its fixed end.
-- Existing cursors have no active scan and start again at their usual overlap.
BEGIN;
ALTER TABLE medicuria_analytics_feed.cursors
 ADD COLUMN scan_after_at timestamptz,
 ADD COLUMN scan_after_id uuid,
 ADD COLUMN scan_end_at timestamptz,
 ADD COLUMN scan_end_id uuid,
 ADD CONSTRAINT feed_scan_position CHECK (
   (scan_end_at IS NULL) = (scan_end_id IS NULL)
   AND (scan_after_at IS NULL) = (scan_after_id IS NULL)
   AND (scan_after_at IS NULL OR
        (scan_end_at IS NOT NULL AND (scan_after_at,scan_after_id) < (scan_end_at,scan_end_id)))
 );
COMMIT;
