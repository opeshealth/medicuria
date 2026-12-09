-- M19 V499: automatic charges for admitted patients (owner request 2026-12-09: "as a patient is being attended to, their billing accumulates
-- and auto shows up in their debt in the billing department").
-- 1. New billable service kinds, priced only through an ACTIVE service mapping and the ACTIVE tariff of the mapped charge code (V440 rules):
--    BED_DAY    one per patient per hospital day at the census time of the facility (source code: ward code), accrued by FolioService;
--    EMAR_DOSE  one per ADMINISTERED eMAR dose (source code: medication code), only when the hospital turns on emar_dose_billing;
--    WARD_ROUND one per recorded ward round of a billable round type (source code: round type, M19 setting billable_ward_round_types);
--    PROCEDURE  one per theatre case that started (M14, same database; source code: procedure code).
--    Nothing ships mapped: until the hospital maps a service it stays UNPRICED on the billing team's list, never dropped and never guessed.
-- 2. m19_inpatient_stays: the bed stays of admitted patients copied from the ward record (references, ward and bed codes, times only), so billing
--    shows who is admitted, where, and accrues bed days from the stay's admission and release times. No clinical content is copied.
BEGIN;
ALTER TABLE medicuria_operations.m19_service_tariffs DROP CONSTRAINT m19_service_tariffs_source_kind_check;
ALTER TABLE medicuria_operations.m19_service_tariffs ADD CONSTRAINT m19_service_tariffs_source_kind_check
 CHECK(source_kind IN('REGISTRATION','CONSULTATION','LAB_TEST','IMAGING','DISPENSE','BED','TRIAGE_ARRIVAL','BED_DAY','EMAR_DOSE','WARD_ROUND','PROCEDURE'));
ALTER TABLE medicuria_operations.m19_billable_items DROP CONSTRAINT m19_billable_items_source_kind_check;
ALTER TABLE medicuria_operations.m19_billable_items ADD CONSTRAINT m19_billable_items_source_kind_check
 CHECK(source_kind IN('REGISTRATION','CONSULTATION','LAB_TEST','IMAGING','DISPENSE','BED','TRIAGE_ARRIVAL','BED_DAY','EMAR_DOSE','WARD_ROUND','PROCEDURE'));

CREATE TABLE medicuria_operations.m19_inpatient_stays(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 stay_ref uuid NOT NULL,                       -- the ward bed assignment
 patient_ref uuid NOT NULL,
 encounter_ref uuid NOT NULL,
 ward_code varchar(32) NOT NULL,
 ward_name varchar(120) NOT NULL,
 bed_code varchar(32) NOT NULL,
 acuity varchar(16),
 expected_discharge date,
 admitted_at timestamptz NOT NULL,
 released_at timestamptz,
 release_reason varchar(32),
 refreshed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,stay_ref),
 CONSTRAINT m19_stay_times CHECK(released_at IS NULL OR released_at>=admitted_at),
 CONSTRAINT m19_stay_release CHECK((released_at IS NULL)=(release_reason IS NULL))
);
CREATE INDEX m19_stays_open ON medicuria_operations.m19_inpatient_stays(cell_id,facility_id,patient_ref) WHERE released_at IS NULL;
CREATE INDEX m19_stays_patient ON medicuria_operations.m19_inpatient_stays(cell_id,facility_id,patient_ref,admitted_at);

DO $g$
BEGIN
 ALTER TABLE medicuria_operations.m19_inpatient_stays ENABLE ROW LEVEL SECURITY;
 ALTER TABLE medicuria_operations.m19_inpatient_stays FORCE ROW LEVEL SECURITY;
 REVOKE ALL ON medicuria_operations.m19_inpatient_stays FROM PUBLIC;
 CREATE POLICY operations_scoped_domain ON medicuria_operations.m19_inpatient_stays FOR ALL TO medicuria_operations_runtime
  USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
  WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
 -- No DELETE: a stay is corrected by the next copy of the ward record, never removed.
 GRANT SELECT,INSERT,UPDATE ON medicuria_operations.m19_inpatient_stays TO medicuria_operations_runtime;
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $g$;
COMMIT;
