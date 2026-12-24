-- MEDICURIA R1399 (runtime-authority overlay) - rights that were missing for medicuria_clinical_runtime. Apply AFTER V1399. No new grant, no data changed.
-- 1. lab_analyzers: R512 granted UPDATE of four columns but wrote no UPDATE policy. Under FORCE row-level security every update then matched no row,
--    without an error: a failed control never blocked the machine, and fault, maintenance and return answered "not found".
--    Who may update is decided in the service (lab:result_enter: the person who records the control or the fault). Like the other tables of R512 the
--    policy keeps the row inside the caller's own hospital; the row has no column for the person who changed it, the append-only run or event names them.
-- 2. clinical_outbox: three imaging commands write events that no insert policy named, so the whole command was refused.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1399';
 END IF;
END $guard$;
CREATE POLICY m11_analyzer_update ON lab_analyzers FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m12_outbox_arrival_price_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='imaging' AND event_type IN ('imaging.arrival_screened','imaging.arrival_screening_reviewed','imaging.price_change_requested')
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
