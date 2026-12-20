-- MEDICURIA R741 (runtime-authority overlay) - M11 specimen collection comment (V741): least-privilege grants and scoped policies for
-- medicuria_clinical_runtime. Apply AFTER V741 and R091. SELECT and INSERT only; every insert is bound to the session's tenant, facility and actor.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R741';
 END IF;
END $guard$;
CREATE POLICY m11_collect_comment_select ON lab_specimen_collect_comments FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m11_collect_comment_insert ON lab_specimen_collect_comments FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND written_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON lab_specimen_collect_comments TO medicuria_clinical_runtime;
COMMIT;
