-- MEDICURIA M18 V561: a patient asks for a copy of the record. The request is kept here and opens one access case at the privacy service
-- (M32), where the hospital follows its due date. The request, its audit record and its outbox event are one transaction; the portal then
-- hands it to M32 with the request id as the idempotency key, so a retry never opens a second case. It stays WAITING until M32 has answered.
-- Rows are never deleted; one that opened its case never changes again.
BEGIN;
CREATE TABLE medicuria_portal.record_copy_requests(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 account_id uuid NOT NULL,subject_ref uuid NOT NULL,
 status varchar(10) NOT NULL DEFAULT 'WAITING' CHECK(status IN ('WAITING','OPENED')),
 privacy_case_id uuid,opened_at timestamptz,
 attempts int NOT NULL DEFAULT 0 CHECK(attempts>=0),next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK((status='OPENED')=(privacy_case_id IS NOT NULL AND opened_at IS NOT NULL))
);
CREATE INDEX m18_record_copy_waiting ON medicuria_portal.record_copy_requests(cell_id,facility_id,next_attempt_at) WHERE status='WAITING';
CREATE INDEX m18_record_copy_subject ON medicuria_portal.record_copy_requests(cell_id,facility_id,subject_ref,created_at DESC);
-- One request at a time for one person and one patient: a second press before the case is opened is the same request.
CREATE UNIQUE INDEX m18_record_copy_one_waiting ON medicuria_portal.record_copy_requests(cell_id,facility_id,account_id,subject_ref) WHERE status='WAITING';
CREATE FUNCTION medicuria_portal.record_copy_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'portal_record_copy_no_delete' USING ERRCODE='23514';END IF;
 IF ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.account_id,NEW.subject_ref,NEW.created_at)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.account_id,OLD.subject_ref,OLD.created_at)
  OR OLD.status<>'WAITING' OR NEW.attempts<OLD.attempts OR NEW.version<>OLD.version+(CASE WHEN NEW.status='OPENED' THEN 1 ELSE 0 END) THEN
  RAISE EXCEPTION 'portal_record_copy_change_denied' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m18_record_copy_guard BEFORE UPDATE OR DELETE ON medicuria_portal.record_copy_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_portal.record_copy_guard();
ALTER TABLE medicuria_portal.record_copy_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_portal.record_copy_requests FORCE ROW LEVEL SECURITY;
CREATE POLICY cell_facility_boundary ON medicuria_portal.record_copy_requests TO medicuria_portal_runtime USING
 (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true))
 WITH CHECK (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
GRANT SELECT,INSERT ON medicuria_portal.record_copy_requests TO medicuria_portal_runtime;
GRANT UPDATE(status,privacy_case_id,opened_at,attempts,next_attempt_at,version) ON medicuria_portal.record_copy_requests TO medicuria_portal_runtime;
REVOKE ALL ON FUNCTION medicuria_portal.record_copy_guard() FROM PUBLIC;
DO $fence$
BEGIN
 IF to_regprocedure('medicuria_portal_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_portal_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
