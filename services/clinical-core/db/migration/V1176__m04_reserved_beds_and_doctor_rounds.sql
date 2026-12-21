-- MEDICURIA V1176 - M04 reserved beds on the bed board and the doctor's round of the day (2-doctor.html "Ward & beds", "Still to see today").
-- Additive, authority-free (R1176 holds grants and policies).
--  * encounter_worklist_index.proposed_bed_id: the bed proposed on a visit (encounter.propose_bed), or NULL. The proposal itself stays in the
--    encrypted case; this is the same kind of mirror as V480 and V492, an identifier only, written in the same transaction as the case row.
--    A visit whose bed was proposed before V1176 is mirrored at its next change.
--  * ward_doctor_rounds: a doctor saved a ward round note on a stay. It names the note and holds no clinical text. Append-only.
ALTER TABLE encounter_worklist_index ADD COLUMN proposed_bed_id uuid;
CREATE INDEX encounter_worklist_index_proposed_bed ON encounter_worklist_index (tenant_id, facility_id, proposed_bed_id) WHERE proposed_bed_id IS NOT NULL;

CREATE TABLE ward_doctor_rounds (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 round_id uuid NOT NULL,
 command_id uuid NOT NULL,
 encounter_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 note_id uuid NOT NULL,
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, round_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id)
);
CREATE INDEX ward_doctor_rounds_stay ON ward_doctor_rounds (tenant_id, facility_id, encounter_id, recorded_at DESC);
CREATE INDEX ward_doctor_rounds_patient ON ward_doctor_rounds (tenant_id, patient_id);
ALTER TABLE ward_doctor_rounds ENABLE ROW LEVEL SECURITY;
ALTER TABLE ward_doctor_rounds FORCE ROW LEVEL SECURITY;
REVOKE ALL ON ward_doctor_rounds FROM PUBLIC;

CREATE FUNCTION ward_doctor_rounds_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 RAISE EXCEPTION 'doctor rounds are append-only' USING ERRCODE = '23514';
END $guard$;
CREATE TRIGGER ward_doctor_rounds_guard BEFORE UPDATE OR DELETE ON ward_doctor_rounds FOR EACH ROW EXECUTE FUNCTION ward_doctor_rounds_guard();
REVOKE ALL ON FUNCTION ward_doctor_rounds_guard() FROM PUBLIC;

-- The new table is covered by the M39 cell write fence (V145), same idempotent attach call as V1163.
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
