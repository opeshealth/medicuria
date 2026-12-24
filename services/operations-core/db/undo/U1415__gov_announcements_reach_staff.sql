-- MEDICURIA U1415 (operations-core) - takes V1415 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- Who an announcement reached and the whole text of a question must not be lost: with one of them stored this file stops and changes nothing.
-- The migrator's list (medicuria_migrator.applied) still names V1415 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_operations.gov_announcements,medicuria_operations.gov_actions IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.gov_announcements WHERE message_id IS NOT NULL) OR EXISTS(SELECT 1 FROM medicuria_operations.gov_actions WHERE question IS NOT NULL) THEN RAISE EXCEPTION 'announcements were sent or questions asked: keep V1415'; END IF;
END $u$;
ALTER TABLE medicuria_operations.gov_actions DROP COLUMN question;
ALTER TABLE medicuria_operations.gov_announcements DROP CONSTRAINT gov_announcement_sent, DROP COLUMN recipient_count, DROP COLUMN message_id;
COMMIT;
