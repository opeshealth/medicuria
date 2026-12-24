-- MEDICURIA U1450 - takes V1450 and R1450 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again: the newer
-- one reads this table for its list. Notes of the staff are never lost: with one this file stops and changes nothing.
-- The migrator's list (medicuria_migrator.applied) still names V1450 and R1450 afterwards: remove those two lines by hand, or it will not apply them again.
BEGIN;
LOCK TABLE clinical_outbox_told_another_way IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS (SELECT 1 FROM clinical_outbox_told_another_way) THEN
  RAISE EXCEPTION 'staff noted hand-offs as told another way: keep V1450';
 END IF;
END $u$;
DROP TABLE clinical_outbox_told_another_way;
DROP FUNCTION clinical_outbox_told_append_only();
COMMIT;
