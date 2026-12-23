-- MEDICURIA V010 (M26, additive): the diet a ward wrote on the stay, as the clinical feed sends it with the patient context. It is shown to the kitchen
-- as a ward request. It is never a diet order: only an approved order decides what is served, and the safety gate does not read these columns.
BEGIN;
ALTER TABLE medicuria_nutrition.patient_context
 ADD COLUMN ward_diet varchar(200) CHECK(ward_diet IS NULL OR length(btrim(ward_diet))>0),
 ADD COLUMN ward_diet_at timestamptz,
 ADD CONSTRAINT patient_context_ward_diet_dated CHECK((ward_diet IS NULL)=(ward_diet_at IS NULL));
COMMIT;
