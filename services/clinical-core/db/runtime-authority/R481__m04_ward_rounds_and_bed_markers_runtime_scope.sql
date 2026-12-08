-- MEDICURIA R481 (runtime-authority overlay, NOT a schema migration) - M04 ward rounds and bed markers (V481): the clinical runtime reads
-- and appends rows only in the tenant and facility its transaction is bound to, always as the bound actor. It cannot change or delete a
-- row (append-only triggers in V481). Outbox events for both are limited to their own aggregate and event types. Apply AFTER V481 and R004.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R481';
 END IF;
END $guard$;
CREATE POLICY m04_ward_rounds_select ON public.ward_rounds FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m04_ward_rounds_insert ON public.ward_rounds FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m04_bed_markers_select ON public.ward_bed_markers FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m04_bed_markers_insert ON public.ward_bed_markers FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND changed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m04_ward_board_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND ((aggregate_type='ward_round' AND event_type='ward.round_recorded') OR (aggregate_type='bed_markers' AND event_type='bed.markers_changed'))
  AND delivered_at IS NULL AND delivery_attempts=0);
GRANT SELECT, INSERT ON public.ward_rounds, public.ward_bed_markers TO medicuria_clinical_runtime;
COMMIT;
