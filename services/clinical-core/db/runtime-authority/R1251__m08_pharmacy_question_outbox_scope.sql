-- MEDICURIA R1251 (runtime-authority overlay) - M08: the pharmacist's question on a prescription is told to the prescriber.
-- One outbox aggregate (medication_question), identifiers only, relayed to M37 by PharmacyQuestionRelay. No table, column or grant is added, so there is no
-- V1251. Apply before the service version that writes the event: without this policy the notice is refused and the pharmacist reads "not told yet".
-- Rollback: DROP POLICY m08_question_outbox_insert ON clinical_outbox;
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1251';
 END IF;
END $guard$;
DROP POLICY IF EXISTS m08_question_outbox_insert ON clinical_outbox;
CREATE POLICY m08_question_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='medication_question' AND event_type='medication.question.asked'
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
