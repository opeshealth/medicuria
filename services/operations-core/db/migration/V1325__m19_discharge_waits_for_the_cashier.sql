-- MEDICURIA V1325 (M19, additive): an unpaid inpatient's discharge waits for the cashier (owner decision, 22 December 2026).
-- The doctor signs the discharge at once; only the step that frees the bed waits, and the ward service (clinical-core V1231) asks billing.
--  * m19_inpatient_stays.discharge_signed_at: when the ward signed a discharge that is not finished yet, copied with the stay, so the cashier sees who is waiting.
--  * m19_discharge_releases: hospital management lets a patient who cannot pay leave, with a reason. Append-only. The debt is not touched: it stays owed.
--  * m19_holds_job: whether a person holds a job now. The jobs that may release are the M19 setting discharge_release_jobs (hospital director and
--    finance manager at installation); the service reads the setting, and the database refuses a release by somebody who does not hold the job written on it.
-- The previous version keeps running: the new column is empty and nothing else reads the new table.
BEGIN;
ALTER TABLE medicuria_operations.m19_inpatient_stays ADD COLUMN discharge_signed_at timestamptz;

CREATE FUNCTION medicuria_operations.m19_holds_job(c uuid,f uuid,person uuid,job text) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT EXISTS(SELECT 1 FROM medicuria_operations.staff_job_holders h WHERE h.cell_id=c AND h.facility_id=f AND h.actor_id=person AND h.profile_code=job AND h.active AND h.ends_at>clock_timestamp())
  -- the finance manager's job is also marked on the person's own grant (m19:finance_manager)
  OR (job='JOB_FINANCE_MANAGER' AND EXISTS(SELECT 1 FROM medicuria_operations.workforce_grants g WHERE g.cell_id=c AND g.facility_id=f AND g.actor_id=person
   AND g.active AND g.valid_until>clock_timestamp() AND 'm19:finance_manager'=ANY(g.permissions)))
$f$;
REVOKE ALL ON FUNCTION medicuria_operations.m19_holds_job(uuid,uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_operations.m19_holds_job(uuid,uuid,uuid,text) TO medicuria_operations_runtime;

CREATE TABLE medicuria_operations.m19_discharge_releases(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 release_id uuid NOT NULL,
 encounter_ref uuid NOT NULL,
 patient_ref uuid NOT NULL,
 reason varchar(500) NOT NULL CHECK(length(btrim(reason))>=3),
 billing_state varchar(40) NOT NULL,            -- what billing said when the patient was released
 released_by uuid NOT NULL,
 released_job varchar(48) NOT NULL,             -- the job that gave the right
 released_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 command_id uuid NOT NULL,
 PRIMARY KEY(cell_id,facility_id,release_id),
 CONSTRAINT m19_discharge_release_once UNIQUE(cell_id,facility_id,encounter_ref)
);
CREATE INDEX m19_discharge_releases_patient ON medicuria_operations.m19_discharge_releases(cell_id,facility_id,patient_ref);

CREATE FUNCTION medicuria_operations.m19_discharge_release_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'discharge releases are only added to' USING ERRCODE='23514'; END IF;
 IF NOT medicuria_operations.m19_holds_job(NEW.cell_id,NEW.facility_id,NEW.released_by,NEW.released_job) THEN
  RAISE EXCEPTION 'this person does not hold the job that may release a patient' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $g$;
REVOKE ALL ON FUNCTION medicuria_operations.m19_discharge_release_guard() FROM PUBLIC;
CREATE TRIGGER m19_discharge_release_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_operations.m19_discharge_releases
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_discharge_release_guard();

DO $s$
BEGIN
 ALTER TABLE medicuria_operations.m19_discharge_releases ENABLE ROW LEVEL SECURITY;
 ALTER TABLE medicuria_operations.m19_discharge_releases FORCE ROW LEVEL SECURITY;
 REVOKE ALL ON medicuria_operations.m19_discharge_releases FROM PUBLIC;
 CREATE POLICY operations_scoped_domain ON medicuria_operations.m19_discharge_releases FOR ALL TO medicuria_operations_runtime
  USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
  WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
 GRANT SELECT,INSERT ON medicuria_operations.m19_discharge_releases TO medicuria_operations_runtime;
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $s$;
COMMIT;
