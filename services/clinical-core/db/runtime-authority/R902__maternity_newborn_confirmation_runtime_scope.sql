-- MEDICURIA R902 (runtime-authority overlay) - newborn settings and record-number confirmations (V902), M10 GATED BUILD (Issue #71).
-- Apply AFTER V902 and R524. SELECT and INSERT only; rows bound to the session's tenant, facility and actor.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R902';
 END IF;
END $guard$;
DO $p$
DECLARE t text; actor text;
 scope text := 'tenant_id=NULLIF(current_setting(''app.tenant_id'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''app.facility_id'',true),'''')::uuid';
BEGIN
 FOR t, actor IN VALUES ('maternity_newborn_settings','changed_by'),('maternity_newborn_confirmations','confirmed_by') LOOP
  EXECUTE format('CREATE POLICY %I ON %I FOR SELECT TO medicuria_clinical_runtime USING (%s)', 'm10_'||t||'_select', t, scope);
  EXECUTE format('CREATE POLICY %I ON %I FOR INSERT TO medicuria_clinical_runtime WITH CHECK (%s AND %I=NULLIF(current_setting(''app.actor_id'',true),'''')::uuid)', 'm10_'||t||'_insert', t, scope, actor);
  EXECUTE format('GRANT SELECT, INSERT ON %I TO medicuria_clinical_runtime', t);
 END LOOP;
END $p$;
GRANT EXECUTE ON FUNCTION maternity_default_newborn_single_person() TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION maternity_newborn_settings_current(uuid,uuid) TO medicuria_clinical_runtime;
CREATE POLICY m10_maternity_v902_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type IN ('maternity_newborn_confirmation','maternity_newborn_settings')
  AND event_type IN ('nursing_maternity.newborn_record_confirmed','nursing_maternity.newborn_settings_changed')
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
