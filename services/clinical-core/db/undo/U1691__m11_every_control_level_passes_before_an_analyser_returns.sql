-- MEDICURIA U1691 - takes V1691 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again.
-- It stops when a supervisor has retired a control level: that reason is part of the quality record.
-- The migrator's list (medicuria_migrator.applied) still names V1691 and R1691 afterwards: remove those lines by hand, or it will not apply them again.
BEGIN;
LOCK TABLE lab_qc_level_retirements IN ACCESS EXCLUSIVE MODE;
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS (SELECT 1 FROM lab_qc_level_retirements) THEN RAISE EXCEPTION 'a control level was retired with a reason: keep V1691'; END IF;
END $u$;
DROP TRIGGER lab_analyzers_qc_release ON lab_analyzers;
DROP FUNCTION lab_analyzers_qc_release();
DROP FUNCTION lab_qc_failed_levels(uuid,uuid,text);
DROP TABLE lab_qc_level_retirements;
COMMIT;
