-- MEDICURIA R524 (runtime-authority overlay) - maternity records (V524), riding the M10 GATED BUILD (Issue #71): least-privilege grants
-- and scoped policies for medicuria_clinical_runtime. Apply AFTER V001-V524 and R084. SELECT and INSERT only, except the one UPDATE that
-- closes a labour (ACTIVE -> DELIVERED, refused by the V524 guard unless its birth exists). Every row is bound to the session's tenant and
-- facility; every insert to the session's actor. The audit-chain writes ride the generic R084 audit policies.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R524';
 END IF;
END $guard$;
DO $p$
DECLARE t text; actor text;
 scope text := 'tenant_id=NULLIF(current_setting(''app.tenant_id'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''app.facility_id'',true),'''')::uuid';
BEGIN
 FOR t, actor IN VALUES ('maternity_settings','changed_by'),('maternity_pregnancies','registered_by'),('maternity_pregnancy_background','recorded_by'),
   ('maternity_antenatal_visits','recorded_by'),('maternity_labours','started_by'),('maternity_labour_readings','recorded_by'),
   ('maternity_births','recorded_by'),('maternity_birth_notifications','notified_by'),('maternity_newborns','registered_by'),
   ('maternity_newborn_tag_checks','checked_by') LOOP
  EXECUTE format('CREATE POLICY %I ON %I FOR SELECT TO medicuria_clinical_runtime USING (%s)', 'm10_'||t||'_select', t, scope);
  EXECUTE format('CREATE POLICY %I ON %I FOR INSERT TO medicuria_clinical_runtime WITH CHECK (%s AND %I=NULLIF(current_setting(''app.actor_id'',true),'''')::uuid)', 'm10_'||t||'_insert', t, scope, actor);
  EXECUTE format('GRANT SELECT, INSERT ON %I TO medicuria_clinical_runtime', t);
 END LOOP;
 EXECUTE format('CREATE POLICY m10_maternity_labours_update ON maternity_labours FOR UPDATE TO medicuria_clinical_runtime USING (%s) WITH CHECK (%s)', scope, scope);
END $p$;
GRANT UPDATE (state, closed_at) ON maternity_labours TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION maternity_default_fhr_low() TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION maternity_default_fhr_high() TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION maternity_default_max_contractions() TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION maternity_settings_current(uuid,uuid) TO medicuria_clinical_runtime;
CREATE POLICY m10_maternity_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type IN ('maternity_pregnancy','maternity_background','maternity_visit','maternity_labour','maternity_reading','maternity_birth',
    'maternity_notification','maternity_tag_check','maternity_settings')
  AND event_type IN ('nursing_maternity.pregnancy_registered','nursing_maternity.background_changed','nursing_maternity.visit_recorded',
    'nursing_maternity.labour_started','nursing_maternity.reading_recorded','nursing_maternity.alert_raised','nursing_maternity.birth_recorded',
    'nursing_maternity.birth_notified','nursing_maternity.tag_checked','nursing_maternity.settings_changed')
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
