-- MEDICURIA R1242 (runtime-authority overlay) - maternity additions of V1242: least-privilege grants and scoped policies for
-- medicuria_clinical_runtime. Apply AFTER V1242, R524, R900, R901 and R902, and before the clinical service that writes them starts.
-- SELECT and INSERT only; every row is bound to the session's tenant and facility, every insert to the session's actor.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1242';
 END IF;
END $guard$;
DO $p$
DECLARE t text; actor text;
 scope text := 'tenant_id=NULLIF(current_setting(''app.tenant_id'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''app.facility_id'',true),'''')::uuid';
BEGIN
 FOR t, actor IN VALUES ('maternity_pressure_settings','changed_by'),('maternity_birth_corrections','corrected_by'),('maternity_labour_closures','closed_by'),
   ('maternity_caesarean_withdrawals','withdrawn_by'),('maternity_theatre_requests','recorded_by') LOOP
  EXECUTE format('CREATE POLICY %I ON %I FOR SELECT TO medicuria_clinical_runtime USING (%s)', 'm10_'||t||'_select', t, scope);
  EXECUTE format('CREATE POLICY %I ON %I FOR INSERT TO medicuria_clinical_runtime WITH CHECK (%s AND %I=NULLIF(current_setting(''app.actor_id'',true),'''')::uuid)', 'm10_'||t||'_insert', t, scope, actor);
  EXECUTE format('GRANT SELECT, INSERT ON %I TO medicuria_clinical_runtime', t);
 END LOOP;
END $p$;
GRANT EXECUTE ON FUNCTION maternity_default_systolic_low() TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION maternity_default_systolic_high() TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION maternity_default_diastolic_high() TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION maternity_pressure_settings_current(uuid,uuid) TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION maternity_labour_blood_loss(uuid,uuid,uuid) TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION maternity_recent_blood_loss(uuid,uuid,uuid,uuid,timestamptz) TO medicuria_clinical_runtime;
CREATE POLICY m10_maternity_v1242_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type IN ('maternity_labour','maternity_caesarean','maternity_birth','maternity_newborn','maternity_postnatal_check','maternity_pressure_settings')
  AND event_type IN ('nursing_maternity.labour_closed','nursing_maternity.caesarean_withdrawn','nursing_maternity.birth_corrected',
    'nursing_maternity.newborn_patient_registered','nursing_maternity.postnatal_alert_raised','nursing_maternity.pressure_settings_changed')
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
