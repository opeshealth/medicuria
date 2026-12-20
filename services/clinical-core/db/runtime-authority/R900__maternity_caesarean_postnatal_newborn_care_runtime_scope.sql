-- MEDICURIA R900 (runtime-authority overlay) - caesarean calls, checks after birth and newborn care (V900), riding the M10 GATED BUILD
-- (Issue #71) like R524: least-privilege grants and scoped policies for medicuria_clinical_runtime. Apply AFTER V900 and R524.
-- SELECT and INSERT only (append-only clinical records). Every row is bound to the session's tenant and facility; every insert to the
-- session's actor. The audit-chain writes ride the generic R084 audit policies.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R900';
 END IF;
END $guard$;
DO $p$
DECLARE t text; actor text;
 scope text := 'tenant_id=NULLIF(current_setting(''app.tenant_id'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''app.facility_id'',true),'''')::uuid';
BEGIN
 FOR t, actor IN VALUES ('maternity_caesarean_calls','called_by'),('maternity_postnatal_checks','checked_by'),('maternity_newborn_care','done_by') LOOP
  EXECUTE format('CREATE POLICY %I ON %I FOR SELECT TO medicuria_clinical_runtime USING (%s)', 'm10_'||t||'_select', t, scope);
  EXECUTE format('CREATE POLICY %I ON %I FOR INSERT TO medicuria_clinical_runtime WITH CHECK (%s AND %I=NULLIF(current_setting(''app.actor_id'',true),'''')::uuid)', 'm10_'||t||'_insert', t, scope, actor);
  EXECUTE format('GRANT SELECT, INSERT ON %I TO medicuria_clinical_runtime', t);
 END LOOP;
END $p$;
CREATE POLICY m10_maternity_v900_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type IN ('maternity_caesarean','maternity_postnatal_check','maternity_newborn_care')
  AND event_type IN ('nursing_maternity.caesarean_called','nursing_maternity.postnatal_checked','nursing_maternity.newborn_care_recorded')
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
