-- MEDICURIA R1157 (runtime-authority overlay) - M03 arrival settings and appointment arrivals (V1157). Apply after V1157, only where the
-- restricted runtime role exists. Same shape as R1154: own tenant and facility; a new version is written as its author; the audit row goes to
-- consultation_audit (R421). The new arrival columns are written at insert only: the R484 table INSERT grant covers them and no UPDATE is granted.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1157';
 END IF;
END $guard$;
DROP POLICY IF EXISTS consultation_arrival_settings_select ON consultation_arrival_settings;
DROP POLICY IF EXISTS consultation_arrival_settings_insert ON consultation_arrival_settings;
CREATE POLICY consultation_arrival_settings_select ON consultation_arrival_settings FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY consultation_arrival_settings_insert ON consultation_arrival_settings FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND changed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON consultation_arrival_settings TO medicuria_clinical_runtime;
COMMIT;
