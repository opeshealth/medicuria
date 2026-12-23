-- MEDICURIA R1454 (runtime-authority overlay) - three messages the service may put in the outbox:
--  - a new allergy stopped signed prescriptions, and the pharmacy refused a prescription: to the prescriber (PharmacyQuestionRelay);
--  - theatre moved or cancelled an operation: to the ward (TheatreChangeRelay).
-- Identifiers only, written in the transaction of the change. No table changes, so there is no V1454. Apply before the service version that writes them:
-- without these policies the database refuses the message and nobody is told.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1454';
 END IF;
END $guard$;
CREATE POLICY m08_prescriber_notice_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='medication_question' AND event_type IN ('medication.order.allergy_stopped','medication.order.pharmacy_refused')
  AND delivered_at IS NULL AND delivery_attempts=0);
CREATE POLICY m10_theatre_change_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='theatre_change' AND event_type='nursing_theatre.case_changed'
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
