-- MEDICURIA R901 (runtime-authority overlay) - birth alert settings and mother alerts (V901), M10 GATED BUILD (Issue #71).
-- Apply AFTER V901 and R524. SELECT and INSERT only; rows bound to the session's tenant, facility and actor.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R901';
 END IF;
END $guard$;
DO $p$
DECLARE t text; actor text;
 scope text := 'tenant_id=NULLIF(current_setting(''app.tenant_id'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''app.facility_id'',true),'''')::uuid';
BEGIN
 FOR t, actor IN VALUES ('maternity_birth_alert_settings','changed_by'),('maternity_birth_alerts','recorded_by') LOOP
  EXECUTE format('CREATE POLICY %I ON %I FOR SELECT TO medicuria_clinical_runtime USING (%s)', 'm10_'||t||'_select', t, scope);
  EXECUTE format('CREATE POLICY %I ON %I FOR INSERT TO medicuria_clinical_runtime WITH CHECK (%s AND %I=NULLIF(current_setting(''app.actor_id'',true),'''')::uuid)', 'm10_'||t||'_insert', t, scope, actor);
  EXECUTE format('GRANT SELECT, INSERT ON %I TO medicuria_clinical_runtime', t);
 END LOOP;
END $p$;
GRANT EXECUTE ON FUNCTION maternity_default_blood_loss_alert_ml() TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION maternity_birth_alert_settings_current(uuid,uuid) TO medicuria_clinical_runtime;
CREATE POLICY m10_maternity_v901_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type IN ('maternity_birth','maternity_birth_alert_settings')
  AND event_type IN ('nursing_maternity.mother_alert_raised','nursing_maternity.birth_alert_settings_changed')
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
