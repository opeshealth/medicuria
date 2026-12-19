-- MAL-F-P11 malaria vaccine: a VACCINATION intervention names the patient; the vaccine product comes from the hospital's approved
-- VACCINE code list (hospital reference data, approved by two people like every programme code list). Nothing is shipped in the list.
BEGIN;
ALTER TABLE medicuria_programmes.interventions ALTER COLUMN kind TYPE varchar(12);
ALTER TABLE medicuria_programmes.interventions DROP CONSTRAINT interventions_kind_check;
ALTER TABLE medicuria_programmes.interventions ADD CONSTRAINT interventions_kind_check CHECK(kind IN('ANTENATAL','CAMPAIGN','VACCINATION'));
ALTER TABLE medicuria_programmes.interventions ADD CONSTRAINT interventions_vaccination_patient CHECK(kind<>'VACCINATION' OR patient_ref IS NOT NULL);
ALTER TABLE medicuria_programmes.code_lists DROP CONSTRAINT code_lists_purpose_check;
ALTER TABLE medicuria_programmes.code_lists ADD CONSTRAINT code_lists_purpose_check
 CHECK(purpose IN('TEST','PRODUCT','COMMODITY','SHA_CROSSWALK','TEST_SYSTEM','ORGANISM_MAP','POSITIVE_RESULT','VACCINE'));
COMMIT;
