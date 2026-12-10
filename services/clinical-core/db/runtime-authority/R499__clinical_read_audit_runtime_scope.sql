-- MEDICURIA R499 (runtime-authority overlay, NOT a schema migration) - the patient-read audit (clinical_read_audit, V004) for
-- medicuria_clinical_runtime. Apply AFTER V004, as the migration owner.
-- V004 forces row security and adds no policy and no grant, so the audit insert of AuditWriteJdbc was refused and the read it belongs to was
-- never released. This overlay adds the missing authority and nothing else.
-- INSERT only, and only a row for the tenant, facility and actor the transaction is bound to: the runtime role cannot write an audit row in
-- another person's name, and it cannot read, change or delete any audit row (no SELECT, UPDATE or DELETE policy or grant exists; no code reads the table).
-- The table and its rows are not changed. Safe to apply again.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R499';
 END IF;
END $guard$;
DROP POLICY IF EXISTS clinical_read_audit_insert ON public.clinical_read_audit;
CREATE POLICY clinical_read_audit_insert ON public.clinical_read_audit FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND actor_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT INSERT ON public.clinical_read_audit TO medicuria_clinical_runtime;
COMMIT;
