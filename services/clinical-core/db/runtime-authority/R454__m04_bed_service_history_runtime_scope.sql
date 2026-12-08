-- MEDICURIA R454 (runtime-authority overlay, NOT a schema migration) - M04 bed service history (V454): the clinical runtime appends history
-- rows through the ward_beds trigger and reads them for the statistician's available bed-days, both only in the tenant and facility its
-- transaction is bound to (same scope rule as ward_beds in R004). It cannot change or delete a row. Apply AFTER V454 and R004.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R454';
 END IF;
END $guard$;
CREATE POLICY m04_bed_service_history_select ON public.ward_bed_service_history FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m04_bed_service_history_insert ON public.ward_bed_service_history FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND source='TRIGGER');
GRANT SELECT ON public.ward_bed_service_history TO medicuria_clinical_runtime;
GRANT INSERT (tenant_id,facility_id,bed_id,ward_id,status,effective_from) ON public.ward_bed_service_history TO medicuria_clinical_runtime;
COMMIT;
