-- MEDICURIA V820 - M04 stay details behind the inpatient record's Summary card (14-wards-maternity.html): admission reason, responsible
-- doctor, diet, allergies as told on the ward, and resuscitation status. One row per change (revision 1, 2, ...); the latest row is current.
-- Append-only: the table is its own audit trail (author, time, command id) and each change also writes an outbox event (R820).
-- Only a prescriber changes the resuscitation status: the Java service stamps author_is_prescriber from the verified bearer and the guard
-- below refuses a status change without it, so no caller can bypass the rule.
CREATE TABLE adt_stay_details (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 encounter_id uuid NOT NULL,
 revision integer NOT NULL CHECK (revision BETWEEN 1 AND 100000),
 command_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 admission_reason text NOT NULL CHECK (length(btrim(admission_reason)) BETWEEN 0 AND 500),
 responsible_doctor_id uuid,
 diet text NOT NULL CHECK (length(diet) <= 200),
 allergies text NOT NULL CHECK (length(allergies) <= 300),
 resuscitation_status text NOT NULL CHECK (resuscitation_status IN ('FULL_TREATMENT','LIMITED_TREATMENT')),
 author_is_prescriber boolean NOT NULL,
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, encounter_id, revision),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id)
);
CREATE FUNCTION adt_stay_details_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE prev text;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'stay details are append-only' USING ERRCODE = '23514'; END IF;
 SELECT resuscitation_status INTO prev FROM adt_stay_details
  WHERE tenant_id=NEW.tenant_id AND facility_id=NEW.facility_id AND encounter_id=NEW.encounter_id AND revision=NEW.revision-1;
 IF NEW.revision > 1 AND prev IS NULL THEN RAISE EXCEPTION 'stay details revision gap' USING ERRCODE = '23514'; END IF;
 IF COALESCE(prev,'FULL_TREATMENT') <> NEW.resuscitation_status AND NOT NEW.author_is_prescriber THEN
  RAISE EXCEPTION 'only a prescriber changes the resuscitation status' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER adt_stay_details_guard BEFORE INSERT OR UPDATE OR DELETE ON adt_stay_details FOR EACH ROW EXECUTE FUNCTION adt_stay_details_guard();
ALTER TABLE adt_stay_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE adt_stay_details FORCE ROW LEVEL SECURITY;
REVOKE ALL ON adt_stay_details FROM PUBLIC;
REVOKE ALL ON FUNCTION adt_stay_details_guard() FROM PUBLIC;

DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
