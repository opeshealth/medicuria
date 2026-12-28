-- M24 U1568 - takes V1568 back. Run by a person, never by the migrator, after the earlier HR service runs again. The French names given since are lost.
-- The migrator's list still names V1568 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='15s';
ALTER TABLE medicuria_hr.departments DROP COLUMN name_fr;
COMMIT;
