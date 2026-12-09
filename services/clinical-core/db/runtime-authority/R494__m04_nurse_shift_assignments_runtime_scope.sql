-- MEDICURIA R494 (runtime-authority overlay, NOT a schema migration) - M04/M10 nurse shift assignments (V494): the clinical runtime reads
-- and appends rows only in the tenant and facility its transaction is bound to, and always as the bound actor (assigned_by, ended_by).
-- It cannot change or delete a row (append-only triggers in V494). Its outbox events are limited to the nurse_shift_assignment aggregate and
-- its two event types. Who may assign (nursing_assignment:manage) is checked by the service on the verified capabilities. Apply AFTER V494 and R004.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R494';
 END IF;
END $guard$;
CREATE POLICY m04_nurse_shift_assignments_select ON public.nurse_shift_assignments FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m04_nurse_shift_assignments_insert ON public.nurse_shift_assignments FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND assigned_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m04_nurse_shift_assignment_ends_select ON public.nurse_shift_assignment_ends FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m04_nurse_shift_assignment_ends_insert ON public.nurse_shift_assignment_ends FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND ended_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m04_nurse_shift_assignment_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='nurse_shift_assignment' AND event_type IN ('nurse.shift_assigned','nurse.shift_assignment_ended')
  AND delivered_at IS NULL AND delivery_attempts=0);
GRANT SELECT, INSERT ON public.nurse_shift_assignments, public.nurse_shift_assignment_ends TO medicuria_clinical_runtime;
COMMIT;
