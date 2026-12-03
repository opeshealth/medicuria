-- V003: M40 backup-posture alarms. One row per (cell, facility, condition, window): the evaluator is idempotent per window.
-- No threshold is defined here: conditions come from the ACTIVE, independently approved backup policy (V002); the window length is supplied by the caller.
-- A raised alarm opens a normal M40 incident (OPEN, human acknowledged); a repeat of the same condition while an earlier alarm incident is still unresolved is LINKED to it instead of opening another.
BEGIN;
CREATE TABLE medicuria_reliability.posture_alarms(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 policy_id uuid, condition varchar(24) NOT NULL CHECK(condition IN ('NO_ACTIVE_POLICY','BACKUP_NONE','BACKUP_STALE','DRILL_NONE','DRILL_STALE','RTO_BREACHED','RPO_BREACHED')),
 window_key varchar(40) NOT NULL CHECK(length(window_key)>0), window_seconds bigint NOT NULL CHECK(window_seconds>=60),
 outcome varchar(8) NOT NULL CHECK(outcome IN ('RAISED','LINKED')), incident_id uuid NOT NULL,
 evaluated_by uuid NOT NULL, evaluated_at timestamptz NOT NULL,
 UNIQUE(cell_id,facility_id,condition,window_key),
 FOREIGN KEY(cell_id,facility_id,incident_id) REFERENCES medicuria_reliability.incidents(cell_id,facility_id,id) DEFERRABLE INITIALLY DEFERRED,
 FOREIGN KEY(cell_id,facility_id,policy_id) REFERENCES medicuria_reliability.backup_policies(cell_id,facility_id,id));
CREATE INDEX posture_alarm_incident ON medicuria_reliability.posture_alarms (cell_id,facility_id,incident_id);
CREATE TRIGGER posture_alarms_immutable BEFORE UPDATE OR DELETE ON medicuria_reliability.posture_alarms FOR EACH ROW EXECUTE FUNCTION medicuria_reliability.forbid_mutation();
CREATE TRIGGER posture_alarms_no_truncate BEFORE TRUNCATE ON medicuria_reliability.posture_alarms FOR EACH STATEMENT EXECUTE FUNCTION medicuria_reliability.forbid_mutation();
ALTER TABLE medicuria_reliability.posture_alarms ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_reliability.posture_alarms FORCE ROW LEVEL SECURITY;
CREATE POLICY reliability_scoped_access ON medicuria_reliability.posture_alarms FOR ALL TO medicuria_reliability_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_reliability.posture_alarms TO medicuria_reliability_runtime;
COMMIT;
