-- M40 V007 (additive): a restore is claimed before it runs. APPROVED -> EXECUTING is one atomic row update, so two callers (or one retry) can never
-- both start the same restore. EXECUTING -> COMPLETED or FAILED records the outcome. A request left EXECUTING by a crash stays there on purpose:
-- it is never run again; a new request and a new approval are required.
BEGIN;
ALTER TABLE medicuria_reliability.restore_requests DROP CONSTRAINT restore_requests_status_check;
ALTER TABLE medicuria_reliability.restore_requests ADD CONSTRAINT restore_requests_status_check CHECK(status IN ('REQUESTED','APPROVED','EXECUTING','COMPLETED','FAILED'));
ALTER TABLE medicuria_reliability.restore_requests DROP CONSTRAINT restore_run_has_actor;
ALTER TABLE medicuria_reliability.restore_requests ADD CONSTRAINT restore_run_has_actor CHECK((status IN ('EXECUTING','COMPLETED','FAILED'))=(executed_by IS NOT NULL));
CREATE OR REPLACE FUNCTION medicuria_reliability.protect_restore_request() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' OR NEW.version<>OLD.version+1
    OR (NEW.id,NEW.cell_id,NEW.facility_id,NEW.backup_id,NEW.target,NEW.reason,NEW.requested_by,NEW.created_at) IS DISTINCT FROM (OLD.id,OLD.cell_id,OLD.facility_id,OLD.backup_id,OLD.target,OLD.reason,OLD.requested_by,OLD.created_at)
    OR NOT ((OLD.status='REQUESTED' AND NEW.status='APPROVED') OR (OLD.status='APPROVED' AND NEW.status='EXECUTING')
            OR (OLD.status='EXECUTING' AND NEW.status IN ('COMPLETED','FAILED')))
    OR (OLD.approved_by IS NOT NULL AND NEW.approved_by IS DISTINCT FROM OLD.approved_by)
    OR (OLD.executed_by IS NOT NULL AND NEW.executed_by IS DISTINCT FROM OLD.executed_by)
 THEN RAISE EXCEPTION 'm40_invalid_transition: restore request' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_reliability.protect_restore_request() FROM PUBLIC;
COMMIT;
