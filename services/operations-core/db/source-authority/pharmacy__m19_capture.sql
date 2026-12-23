-- Run once by the pharmacy database owner, after creating the login medicuria_m19_capture_reader (NOSUPERUSER NOBYPASSRLS). Read-only.
BEGIN;
GRANT USAGE ON SCHEMA medicuria_pharmacy TO medicuria_m19_capture_reader;
GRANT SELECT (cell_id,facility_id,dispense_id,quantity,occurred_at) ON medicuria_pharmacy.handovers TO medicuria_m19_capture_reader;
GRANT SELECT (cell_id,facility_id,dispense_id,patient_ref,product_code,quantity,status,prepared_at,status_changed_at,given_in_error_at) ON medicuria_pharmacy.dispenses TO medicuria_m19_capture_reader;
-- A prepared medicine, and one given back to the stock before it was handed over (operations V1330). Running this file again is safe.
GRANT SELECT (status,status_changed_at,prepared_at,quantity) ON medicuria_pharmacy.dispenses TO medicuria_m19_capture_reader;
-- A prescription is on the bill when it reaches the pharmacy, and follows what is supplied (operations V1335). No name, note or person.
GRANT SELECT (order_ref,reserved_at) ON medicuria_pharmacy.dispenses TO medicuria_m19_capture_reader;
GRANT SELECT (cell_id,facility_id,order_ref,order_version,patient_ref,product_code,quantity,status,source_status,received_at,updated_at,supplied_at) ON medicuria_pharmacy.order_feed TO medicuria_m19_capture_reader;
GRANT SELECT (cell_id,facility_id,order_ref,order_version,recorded_at) ON medicuria_pharmacy.not_supplied_records TO medicuria_m19_capture_reader;
-- Prescriptions without a quantity to give (pharmacy V572) and the medicines that can be given, for the lists of what cannot be charged.
GRANT SELECT (cell_id,facility_id,source_event_id,order_ref,order_version,patient_ref,product_code,occurred_at,status,last_error) ON medicuria_pharmacy.feed_deliveries TO medicuria_m19_capture_reader;
GRANT SELECT (cell_id,facility_id,product_code,status,expiry_date) ON medicuria_pharmacy.batches TO medicuria_m19_capture_reader;
-- A medicine brought back for its money (pharmacy V573): how much, of which supply, and when a second person approved it.
GRANT SELECT (cell_id,facility_id,dispense_id,quantity,refund_asked,status,decided_at) ON medicuria_pharmacy.movement_requests TO medicuria_m19_capture_reader;
DO $p$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['handovers','dispenses','order_feed','not_supplied_records','feed_deliveries','batches','movement_requests'] LOOP
  EXECUTE format('DROP POLICY IF EXISTS m19_capture_read ON medicuria_pharmacy.%I',t);
  EXECUTE format($q$CREATE POLICY m19_capture_read ON medicuria_pharmacy.%I FOR SELECT TO medicuria_m19_capture_reader
   USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)$q$,t);
 END LOOP;
END $p$;
COMMIT;
