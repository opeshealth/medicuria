-- MEDICURIA V009 (M26): drawing 18 "Patients and diets". A ward nurse or dietician records a fasting instruction that the clinical
-- feed has not sent yet, updates it with a reason, and closes a discharged patient's diet record with a reason.
-- A ward entry is marked origin='WARD' and carries who entered it; the clinical feed keeps owning its own rows.
BEGIN;
ALTER TABLE medicuria_nutrition.fasting_instructions
 ADD COLUMN origin varchar(8) NOT NULL DEFAULT 'CLINICAL' CHECK(origin IN('CLINICAL','WARD')),
 ADD COLUMN entered_by uuid,
 ADD COLUMN change_reason varchar(500),
 ADD CONSTRAINT fasting_ward_entry CHECK((origin='WARD')=(entered_by IS NOT NULL)
  AND (change_reason IS NULL OR length(btrim(change_reason))>0));

-- A closed diet record is append-only. It hides the patient from the worklist until a new admission
-- (a higher identity version from the identity feed).
CREATE TABLE medicuria_nutrition.diet_closures(
 id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 patient_ref uuid NOT NULL,
 identity_version bigint NOT NULL CHECK(identity_version>=1),
 reason varchar(500) NOT NULL CHECK(length(btrim(reason))>0),
 closed_by uuid NOT NULL, closed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,patient_ref,identity_version),
 FOREIGN KEY(cell_id,facility_id,patient_ref) REFERENCES medicuria_nutrition.patient_context(cell_id,facility_id,patient_ref));
CREATE INDEX diet_closures_patient ON medicuria_nutrition.diet_closures (cell_id,facility_id,patient_ref,identity_version DESC);
CREATE OR REPLACE FUNCTION medicuria_nutrition.forbid_diet_closure_change() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'm26_immutable_record: a diet closure is never changed or deleted' USING ERRCODE='integrity_constraint_violation'; END $f$;
REVOKE ALL ON FUNCTION medicuria_nutrition.forbid_diet_closure_change() FROM PUBLIC;
CREATE TRIGGER diet_closures_immutable BEFORE UPDATE OR DELETE ON medicuria_nutrition.diet_closures FOR EACH ROW EXECUTE FUNCTION medicuria_nutrition.forbid_diet_closure_change();
CREATE TRIGGER diet_closures_no_truncate BEFORE TRUNCATE ON medicuria_nutrition.diet_closures FOR EACH STATEMENT EXECUTE FUNCTION medicuria_nutrition.forbid_diet_closure_change();

ALTER TABLE medicuria_nutrition.diet_closures ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_nutrition.diet_closures FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_nutrition.diet_closures FROM PUBLIC;
CREATE POLICY nutrition_scoped_access ON medicuria_nutrition.diet_closures FOR ALL TO medicuria_nutrition_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_nutrition.diet_closures TO medicuria_nutrition_runtime;
SELECT medicuria_nutrition_fence.m39_attach_cell_write_fence();
COMMIT;
