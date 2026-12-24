-- MEDICURIA U1421 (operations-core) - takes V1421 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- With one proposed change on record this file stops and changes nothing: who proposed and who approved must not be lost. The earlier service does not
-- need the undo while the setting profile_second_person is 0.
-- The migrator's list (medicuria_migrator.applied) still names V1421 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_operations.facility_profile_versions,medicuria_operations.facility_profile_audit,medicuria_operations.facility_profile_proposals IN ACCESS EXCLUSIVE MODE;
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.facility_profile_proposals) THEN
  RAISE EXCEPTION 'changes of the hospital profile were proposed: keep V1421';
 END IF;
END $u$;
DROP TRIGGER m29_profile_second_person ON medicuria_operations.facility_profile_versions;
ALTER TABLE medicuria_operations.facility_profile_versions
 DROP CONSTRAINT facility_profile_version_approval, DROP CONSTRAINT facility_profile_version_once, DROP CONSTRAINT facility_profile_version_proposal,
 DROP COLUMN second_person_required, DROP COLUMN proposal_id, DROP COLUMN approved_by;
ALTER TABLE medicuria_operations.facility_profile_audit
 DROP CONSTRAINT facility_profile_audit_proposal, DROP CONSTRAINT facility_profile_audit_subject, DROP CONSTRAINT facility_profile_audit_event_check,
 DROP COLUMN proposal_id, ALTER COLUMN version SET NOT NULL,
 ADD CONSTRAINT facility_profile_audit_event_check CHECK(event='FACILITY_PROFILE_CHANGED');
DROP TABLE medicuria_operations.facility_profile_proposals;
DROP FUNCTION medicuria_operations.m29_profile_proposal_guard();
DROP FUNCTION medicuria_operations.m29_profile_proposal_audited();
DROP FUNCTION medicuria_operations.m29_profile_second_person();
COMMIT;
