-- MEDICURIA V822 - M04 discharge plan lines behind the inpatient record's Discharge tab (14-wards-maternity.html "Plan the discharge"):
-- planned date, where the patient goes, medicines to take home, follow-up, results still awaited. The outcome itself (proposal, then another
-- person confirms) stays in encounter_outcomes (V041); these lines travel with it. Append-only revisions; the table is its own audit trail and
-- each revision writes clinical_outbox 'discharge.plan_recorded' in the same transaction (R822).
CREATE TABLE adt_discharge_plan_lines (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 encounter_id uuid NOT NULL,
 revision integer NOT NULL CHECK (revision BETWEEN 1 AND 100000),
 command_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 planned_date date,
 going_to text NOT NULL CHECK (length(going_to) <= 120),
 medicines text NOT NULL CHECK (length(medicines) <= 2000),
 follow_up text NOT NULL CHECK (length(follow_up) <= 1000),
 awaited_results text NOT NULL CHECK (length(awaited_results) <= 1000),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, encounter_id, revision),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id)
);
CREATE FUNCTION adt_discharge_plan_lines_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'discharge plan lines are append-only' USING ERRCODE = '23514'; END IF;
 IF NEW.revision > 1 AND NOT EXISTS (SELECT 1 FROM adt_discharge_plan_lines WHERE tenant_id=NEW.tenant_id AND facility_id=NEW.facility_id
   AND encounter_id=NEW.encounter_id AND revision=NEW.revision-1) THEN
  RAISE EXCEPTION 'discharge plan revision gap' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER adt_discharge_plan_lines_guard BEFORE INSERT OR UPDATE OR DELETE ON adt_discharge_plan_lines FOR EACH ROW EXECUTE FUNCTION adt_discharge_plan_lines_guard();
ALTER TABLE adt_discharge_plan_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE adt_discharge_plan_lines FORCE ROW LEVEL SECURITY;
REVOKE ALL ON adt_discharge_plan_lines FROM PUBLIC;
REVOKE ALL ON FUNCTION adt_discharge_plan_lines_guard() FROM PUBLIC;

DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
