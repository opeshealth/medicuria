-- V004: the achieved recovery point (RPO) is measured from the last transaction evidenced in the restored database, never from the requested target time.
-- ISO 22301 / NIST SP 800-34: achieved RPO = disruption (or drill reference) time - last recovered transaction time. No evidence, or evidence dated after the disruption, is unknown (NULL).
-- Measurements stored before this version keep their immutable rows; the service reports their RPO as unknown because no recovered transaction was evidenced.
-- Deploy together with the matching reliability-core build: the earlier build's target-time RPO is refused by the trigger below.
BEGIN;
ALTER TABLE medicuria_reliability.recoveries ADD COLUMN last_recovered_transaction_at timestamptz,
 ADD CONSTRAINT recovered_transaction_evidenced CHECK(last_recovered_transaction_at IS NULL OR (restored_lsn IS NOT NULL AND restore_evidence IS NOT NULL));
-- restore evidence is written once, by the step that restores the database
CREATE FUNCTION medicuria_reliability.protect_restore_evidence() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF (NEW.restored_lsn,NEW.restore_evidence,NEW.last_recovered_transaction_at) IS DISTINCT FROM (OLD.restored_lsn,OLD.restore_evidence,OLD.last_recovered_transaction_at)
    AND NOT (OLD.state='FENCED' AND NEW.state='DB_RESTORED')
 THEN RAISE EXCEPTION 'm40_immutable_record: restore evidence' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER recoveries_protect_restore_evidence BEFORE UPDATE ON medicuria_reliability.recoveries
 FOR EACH ROW EXECUTE FUNCTION medicuria_reliability.protect_restore_evidence();
CREATE FUNCTION medicuria_reliability.require_evidenced_rpo() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE achieved bigint;
BEGIN
 SELECT CASE WHEN r.last_recovered_transaction_at<=r.outage_started_at THEN ceil(extract(epoch FROM r.outage_started_at-r.last_recovered_transaction_at))::bigint END
  INTO achieved FROM medicuria_reliability.recoveries r WHERE r.cell_id=NEW.cell_id AND r.facility_id=NEW.facility_id AND r.id=NEW.recovery_id;
 IF NEW.rpo_seconds IS DISTINCT FROM achieved
 THEN RAISE EXCEPTION 'm40_rpo_not_evidenced: the recovery point must come from the last recovered transaction' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER rpo_rto_measurements_evidenced BEFORE INSERT ON medicuria_reliability.rpo_rto_measurements
 FOR EACH ROW EXECUTE FUNCTION medicuria_reliability.require_evidenced_rpo();
REVOKE ALL ON FUNCTION medicuria_reliability.protect_restore_evidence(), medicuria_reliability.require_evidenced_rpo() FROM PUBLIC;
-- an unknown recovery point is a failing posture condition
ALTER TABLE medicuria_reliability.posture_alarms DROP CONSTRAINT posture_alarms_condition_check,
 ADD CONSTRAINT posture_alarms_condition_check CHECK(condition IN ('NO_ACTIVE_POLICY','BACKUP_NONE','BACKUP_STALE','DRILL_NONE','DRILL_STALE','RTO_BREACHED','RPO_BREACHED','RPO_UNKNOWN'));
COMMIT;
