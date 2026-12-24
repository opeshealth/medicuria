-- MEDICURIA V1446 - M05: what the person who ended a stay decided about the work that was still open (laboratory, imaging, nursing tasks, theatre, blood).
-- One row per command and line: cancel or keep. The cancellation itself belongs to the owner of the work and is recorded there; this row never replaces it.
--   outcome  KEPT, CANCELLED, STAYS_OPEN (its owner refused: work had started; outcome_code says why), ASKED (theatre and blood bank, asked by the page),
--            NULL while the owner has not answered: the same command finishes it.
-- item_id is another module's id, so it is no foreign key. The audit row is written in the same transaction (V051). Grants and policies: R1446.
-- Apply R1446 straight after this file
BEGIN;
CREATE TABLE stay_open_work_decisions (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 command_id uuid NOT NULL,
 kind text NOT NULL CHECK (kind IN ('lab','imaging','task','theatre','blood')),
 item_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 encounter_id uuid NOT NULL,
 decision text NOT NULL CHECK (decision IN ('CANCEL','KEEP')),
 outcome text CHECK (outcome IN ('KEPT','CANCELLED','STAYS_OPEN','ASKED')),
 outcome_code text CHECK (outcome_code ~ '^[a-z][a-z0-9_]{2,63}$'),
 outcome_at timestamptz,
 decided_by uuid NOT NULL,
 decided_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, command_id, kind, item_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 CONSTRAINT stay_open_work_kept CHECK ((decision = 'KEEP') = (outcome IS NOT DISTINCT FROM 'KEPT')),
 CONSTRAINT stay_open_work_code CHECK ((outcome IS NOT DISTINCT FROM 'STAYS_OPEN') = (outcome_code IS NOT NULL))
);
COMMENT ON TABLE stay_open_work_decisions IS 'Cancel or keep, decided line by line by the person who ended a stay (V1446).';
CREATE INDEX stay_open_work_patient_idx ON stay_open_work_decisions (tenant_id, facility_id, patient_id, kind, item_id, decided_at DESC);

CREATE FUNCTION stay_open_work_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 -- Only the owner's answer is filled in, once.
 IF TG_OP = 'DELETE' OR OLD.outcome IS NOT NULL OR NEW.outcome IS NULL
    OR ROW(NEW.tenant_id, NEW.facility_id, NEW.command_id, NEW.kind, NEW.item_id, NEW.patient_id, NEW.encounter_id, NEW.decision, NEW.decided_by, NEW.decided_at)
    IS DISTINCT FROM ROW(OLD.tenant_id, OLD.facility_id, OLD.command_id, OLD.kind, OLD.item_id, OLD.patient_id, OLD.encounter_id, OLD.decision, OLD.decided_by, OLD.decided_at) THEN
  RAISE EXCEPTION 'a decision about open work is never changed' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER stay_open_work_guard BEFORE UPDATE OR DELETE ON stay_open_work_decisions FOR EACH ROW EXECUTE FUNCTION stay_open_work_guard();

ALTER TABLE stay_open_work_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE stay_open_work_decisions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON stay_open_work_decisions FROM PUBLIC;
REVOKE ALL ON FUNCTION stay_open_work_guard() FROM PUBLIC;

DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
