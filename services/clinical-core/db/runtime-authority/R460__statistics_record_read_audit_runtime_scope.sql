-- MEDICURIA R460 (runtime-authority overlay, NOT a schema migration) - audit of reads of the patient records behind a figure (V460) for
-- medicuria_clinical_runtime. Apply AFTER V460, as the migration owner.
-- INSERT only, and only a row for the tenant, facility and actor the transaction is bound to: the runtime role cannot write an audit row in
-- another person's name, and it cannot read, change or delete any audit row (no SELECT, UPDATE or DELETE policy or grant exists).
-- No grant on any clinical table is added or changed: the records endpoint reads only what the statistics aggregates already read.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R460';
 END IF;
END $guard$;
CREATE POLICY statistics_record_read_audit_insert ON public.statistics_record_read_audit FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND actor_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT INSERT ON public.statistics_record_read_audit TO medicuria_clinical_runtime;
COMMIT;
