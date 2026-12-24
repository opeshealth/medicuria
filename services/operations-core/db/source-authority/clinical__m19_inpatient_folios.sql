-- Run by the clinical database owner (again after an update: every statement can be repeated), after clinical__m19_capture.sql (same login medicuria_m19_capture_reader, NOSUPERUSER NOBYPASSRLS).
-- Operations V499 (inpatient folios): the admission state of a bed stay, the latest bed marker (acuity and expected discharge date), recorded
-- ward rounds and administered eMAR doses. References, codes and times only: no observation, note, pain score or dose amount is readable.
BEGIN;
GRANT SELECT (released_at,release_reason) ON bed_assignments TO medicuria_m19_capture_reader;
GRANT SELECT (bed_code) ON ward_beds TO medicuria_m19_capture_reader;
GRANT SELECT (tenant_id,facility_id,bed_id,revision,acuity,expected_discharge) ON ward_bed_markers TO medicuria_m19_capture_reader;
GRANT SELECT (tenant_id,facility_id,round_id,patient_id,encounter_id,round_type,recorded_at) ON ward_rounds TO medicuria_m19_capture_reader;
GRANT SELECT (tenant_id,facility_id,dose_id,patient_id,outcome,medication_code,medication_display,occurred_at,recorded_at) ON medication_dose_records TO medicuria_m19_capture_reader;
-- Operations V1325: which discharges the ward has signed and not finished. The outcome and its time only: the reason is not readable.
GRANT SELECT (tenant_id,facility_id,encounter_id,outcome,status,proposed_at) ON encounter_outcomes TO medicuria_m19_capture_reader;
-- Operations V1393: who let an unpaid patient leave at night, when, why, and billing's own answer. Only the night releases: no other release is readable.
GRANT SELECT (tenant_id,facility_id,check_id,encounter_id,basis,billing_state,billing_ref,reason,decided_by,decided_at) ON discharge_payment_checks TO medicuria_m19_capture_reader;
DROP POLICY IF EXISTS m19_capture_read ON discharge_payment_checks;
CREATE POLICY m19_capture_read ON discharge_payment_checks FOR SELECT TO medicuria_m19_capture_reader
 USING (basis='NIGHT_RELEASE' AND tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
DO $p$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['ward_bed_markers','ward_rounds','medication_dose_records','encounter_outcomes'] LOOP
  EXECUTE format('DROP POLICY IF EXISTS m19_capture_read ON %I',t);
  EXECUTE format($q$CREATE POLICY m19_capture_read ON %I FOR SELECT TO medicuria_m19_capture_reader
   USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid)$q$,t);
 END LOOP;
END $p$;
COMMIT;
