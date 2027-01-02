-- MEDICURIA U1692 - takes V1692 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again.
-- It stops when a corrected report was given out: that handover stands nowhere else. First handovers also stand on the request.
-- The migrator's list (medicuria_migrator.applied) still names V1692 and R1692 afterwards: remove those lines by hand, or it will not apply them again.
BEGIN;
LOCK TABLE imaging_report_handovers IN ACCESS EXCLUSIVE MODE;
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS (SELECT 1 FROM imaging_report_handovers h JOIN imaging_requests r USING (tenant_id, facility_id, request_id)
   WHERE r.released_at IS DISTINCT FROM h.handed_at) THEN RAISE EXCEPTION 'a later handover of a report is recorded: keep V1692'; END IF;
END $u$;
DROP TABLE imaging_report_handovers;
DROP FUNCTION imaging_report_handovers_guard();
DROP FUNCTION imaging_patient_report_version(uuid,uuid,uuid);
DROP FUNCTION imaging_current_report_version(uuid,uuid,uuid);
COMMIT;
