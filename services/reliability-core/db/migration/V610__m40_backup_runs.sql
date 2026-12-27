-- M40 V610 (additive): a backup started by hand runs on the server, and its state can be read: waiting, running, done or failed with the reason.
-- One run at a time for each database (partial unique index). A run never goes back a step and is never deleted. Each step is audited (audit_events).
BEGIN;
CREATE TABLE medicuria_reliability.backup_runs(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 target varchar(60) NOT NULL CHECK(target ~ '^[a-z][a-z0-9_-]{1,59}$'),
 key_ref varchar(81) NOT NULL CHECK(length(btrim(key_ref))>0),
 status varchar(10) NOT NULL CHECK(status IN ('WAITING','RUNNING','DONE','FAILED')),
 requested_by uuid NOT NULL, backup_id uuid, failure varchar(60) CHECK(failure IS NULL OR failure ~ '^[a-z][a-z0-9_]{1,59}$'),
 version bigint NOT NULL CHECK(version>=1),
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp(), started_at timestamptz, finished_at timestamptz,
 FOREIGN KEY(cell_id,facility_id,backup_id) REFERENCES medicuria_reliability.backups(cell_id,facility_id,id),
 CONSTRAINT backup_run_started CHECK((status='WAITING')=(started_at IS NULL)),
 CONSTRAINT backup_run_finished CHECK((status IN ('DONE','FAILED'))=(finished_at IS NOT NULL)),
 CONSTRAINT backup_run_done_has_backup CHECK((status='DONE')=(backup_id IS NOT NULL)),
 CONSTRAINT backup_run_failed_has_reason CHECK((status='FAILED')=(failure IS NOT NULL)));
CREATE UNIQUE INDEX backup_runs_one_at_a_time ON medicuria_reliability.backup_runs(cell_id,facility_id,target) WHERE status IN ('WAITING','RUNNING');
CREATE INDEX backup_runs_newest ON medicuria_reliability.backup_runs(cell_id,facility_id,target,requested_at DESC);
CREATE INDEX backup_runs_backup ON medicuria_reliability.backup_runs(cell_id,facility_id,backup_id);
CREATE FUNCTION medicuria_reliability.protect_backup_run() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm40_immutable_record: a backup run is never deleted' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.version<>OLD.version+1
    OR (NEW.id,NEW.cell_id,NEW.facility_id,NEW.target,NEW.key_ref,NEW.requested_by,NEW.requested_at) IS DISTINCT FROM (OLD.id,OLD.cell_id,OLD.facility_id,OLD.target,OLD.key_ref,OLD.requested_by,OLD.requested_at)
    OR NOT ((OLD.status='WAITING' AND NEW.status='RUNNING') OR (OLD.status='RUNNING' AND NEW.status IN ('DONE','FAILED')))
    OR (OLD.started_at IS NOT NULL AND NEW.started_at IS DISTINCT FROM OLD.started_at)
 THEN RAISE EXCEPTION 'm40_invalid_transition: backup run' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER backup_runs_protect BEFORE UPDATE OR DELETE ON medicuria_reliability.backup_runs FOR EACH ROW EXECUTE FUNCTION medicuria_reliability.protect_backup_run();
CREATE TRIGGER backup_runs_no_truncate BEFORE TRUNCATE ON medicuria_reliability.backup_runs FOR EACH STATEMENT EXECUTE FUNCTION medicuria_reliability.forbid_mutation();
REVOKE ALL ON FUNCTION medicuria_reliability.protect_backup_run() FROM PUBLIC;
ALTER TABLE medicuria_reliability.backup_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_reliability.backup_runs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_reliability.backup_runs FROM PUBLIC;
CREATE POLICY reliability_scoped_access ON medicuria_reliability.backup_runs FOR ALL TO medicuria_reliability_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON medicuria_reliability.backup_runs TO medicuria_reliability_runtime;
COMMIT;
