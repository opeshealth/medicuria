-- MEDICURIA U562 - takes V562 back. Run by a person, never by the migrator, and only after the earlier portal-core runs again: the new one cannot answer
-- a patient without this table. The earlier one does not need the undo; it ignores the table.
-- With one death mark this file stops and changes nothing: without the mark the account and the family's access of that patient would be open again.
-- The migrator's list (medicuria_migrator.applied) still names V562 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_portal.subject_death_marks IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_portal.subject_death_marks) THEN RAISE EXCEPTION 'death marks are recorded: keep V562'; END IF;
END $u$;
DROP TABLE medicuria_portal.subject_death_marks;
DROP FUNCTION medicuria_portal.death_mark_append_only();
COMMIT;
