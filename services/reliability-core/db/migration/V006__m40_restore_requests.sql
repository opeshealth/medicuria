-- M40 V006 (additive): two-person restore of a logical backup. One person requests, a different person approves, then the restore runs once.
-- The archive itself is encrypted with a key from the secret store; only the key REFERENCE is held here.
BEGIN;
CREATE TABLE medicuria_reliability.restore_requests(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, backup_id uuid NOT NULL,
 target varchar(60) NOT NULL CHECK(target ~ '^[a-z][a-z0-9_-]{1,59}$'),
 reason varchar(300) NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 5 AND 300),
 status varchar(10) NOT NULL CHECK(status IN ('REQUESTED','APPROVED','COMPLETED','FAILED')),
 requested_by uuid NOT NULL, approved_by uuid, executed_by uuid, outcome varchar(60),
 version bigint NOT NULL CHECK(version>=1),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,backup_id) REFERENCES medicuria_reliability.backups(cell_id,facility_id,id),
 CONSTRAINT restore_approver_independent CHECK(approved_by IS NULL OR approved_by<>requested_by),
 CONSTRAINT restore_approved_before_run CHECK(status='REQUESTED' OR approved_by IS NOT NULL),
 CONSTRAINT restore_run_has_actor CHECK((status IN ('COMPLETED','FAILED'))=(executed_by IS NOT NULL)));
CREATE FUNCTION medicuria_reliability.protect_restore_request() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' OR NEW.version<>OLD.version+1
    OR (NEW.id,NEW.cell_id,NEW.facility_id,NEW.backup_id,NEW.target,NEW.reason,NEW.requested_by,NEW.created_at) IS DISTINCT FROM (OLD.id,OLD.cell_id,OLD.facility_id,OLD.backup_id,OLD.target,OLD.reason,OLD.requested_by,OLD.created_at)
    OR NOT ((OLD.status='REQUESTED' AND NEW.status='APPROVED') OR (OLD.status='APPROVED' AND NEW.status IN ('COMPLETED','FAILED')))
    OR (OLD.approved_by IS NOT NULL AND NEW.approved_by IS DISTINCT FROM OLD.approved_by)
 THEN RAISE EXCEPTION 'm40_invalid_transition: restore request' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER restore_requests_protect BEFORE UPDATE OR DELETE ON medicuria_reliability.restore_requests FOR EACH ROW EXECUTE FUNCTION medicuria_reliability.protect_restore_request();
CREATE TRIGGER restore_requests_no_truncate BEFORE TRUNCATE ON medicuria_reliability.restore_requests FOR EACH STATEMENT EXECUTE FUNCTION medicuria_reliability.forbid_mutation();
ALTER TABLE medicuria_reliability.restore_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_reliability.restore_requests FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_reliability.restore_requests FROM PUBLIC;
CREATE POLICY reliability_scoped_access ON medicuria_reliability.restore_requests FOR ALL TO medicuria_reliability_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON medicuria_reliability.restore_requests TO medicuria_reliability_runtime;
REVOKE ALL ON FUNCTION medicuria_reliability.protect_restore_request() FROM PUBLIC;
COMMIT;
