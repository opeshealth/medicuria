-- Run once by the pharmacy database owner, after creating the login medicuria_m19_capture_reader (NOSUPERUSER NOBYPASSRLS). Read-only.
BEGIN;
GRANT USAGE ON SCHEMA medicuria_pharmacy TO medicuria_m19_capture_reader;
GRANT SELECT (cell_id,facility_id,dispense_id,quantity,occurred_at) ON medicuria_pharmacy.handovers TO medicuria_m19_capture_reader;
GRANT SELECT (cell_id,facility_id,dispense_id,patient_ref,product_code,quantity,status,prepared_at,status_changed_at,given_in_error_at) ON medicuria_pharmacy.dispenses TO medicuria_m19_capture_reader;
-- A prepared medicine, and one given back to the stock before it was handed over (operations V1330). Running this file again is safe.
GRANT SELECT (status,status_changed_at,prepared_at,quantity) ON medicuria_pharmacy.dispenses TO medicuria_m19_capture_reader;
DO $p$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['handovers','dispenses'] LOOP
  EXECUTE format('DROP POLICY IF EXISTS m19_capture_read ON medicuria_pharmacy.%I',t);
  EXECUTE format($q$CREATE POLICY m19_capture_read ON medicuria_pharmacy.%I FOR SELECT TO medicuria_m19_capture_reader
   USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)$q$,t);
 END LOOP;
END $p$;
COMMIT;
