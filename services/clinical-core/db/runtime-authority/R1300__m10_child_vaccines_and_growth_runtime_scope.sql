-- MEDICURIA R1300 (runtime-authority overlay) - vaccines and growth of a child (V1300): least-privilege grants and scoped policies for
-- medicuria_clinical_runtime. Apply AFTER V1300 and R524, and before the clinical service that writes these tables starts.
-- SELECT and INSERT only; every row is bound to the session's tenant and facility, every insert to the session's actor.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1300';
 END IF;
END $guard$;
DO $p$
DECLARE t text; actor text;
 scope text := 'tenant_id=NULLIF(current_setting(''app.tenant_id'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''app.facility_id'',true),'''')::uuid';
BEGIN
 FOR t, actor IN VALUES ('maternity_vaccine_calendar','changed_by'),('maternity_child_vaccines','recorded_by'),
   ('maternity_child_measurements','recorded_by'),('maternity_child_record_marks','recorded_by') LOOP
  EXECUTE format('CREATE POLICY %I ON %I FOR SELECT TO medicuria_clinical_runtime USING (%s)', 'm10_'||t||'_select', t, scope);
  EXECUTE format('CREATE POLICY %I ON %I FOR INSERT TO medicuria_clinical_runtime WITH CHECK (%s AND %I=NULLIF(current_setting(''app.actor_id'',true),'''')::uuid)', 'm10_'||t||'_insert', t, scope, actor);
  EXECUTE format('GRANT SELECT, INSERT ON %I TO medicuria_clinical_runtime', t);
 END LOOP;
END $p$;
CREATE POLICY m10_maternity_v1300_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type IN ('maternity_vaccine_calendar','maternity_child_vaccine','maternity_child_measurement','maternity_child_mark')
  AND event_type IN ('nursing_maternity.vaccine_calendar_changed','nursing_maternity.child_vaccine_recorded','nursing_maternity.child_measured',
    'nursing_maternity.child_record_marked')
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
