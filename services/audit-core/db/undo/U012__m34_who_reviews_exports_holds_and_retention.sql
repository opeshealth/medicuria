-- Undo of V012, after the earlier audit service runs again. It stops when the hospital picked jobs: that decision must not be lost.
BEGIN;
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_audit.review_settings) THEN RAISE EXCEPTION 'the hospital used this setting: keep V012'; END IF;
END $u$;
DROP TRIGGER export_requests_review_jobs ON medicuria_audit.export_requests;
ALTER TABLE medicuria_audit.export_requests DROP COLUMN review_jobs,DROP COLUMN reviewed_as;
DROP TRIGGER retention_holds_review_jobs ON medicuria_audit.retention_holds;
ALTER TABLE medicuria_audit.retention_holds DROP COLUMN review_jobs,DROP COLUMN reviewed_as;
DROP TRIGGER retention_reviews_review_jobs ON medicuria_audit.retention_reviews;
ALTER TABLE medicuria_audit.retention_reviews DROP COLUMN review_jobs,DROP COLUMN reviewed_as;
DROP FUNCTION medicuria_audit.review_job_check();
DROP TABLE medicuria_audit.review_settings;
COMMIT;
