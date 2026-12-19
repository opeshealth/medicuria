-- MEDICURIA R844 (runtime-authority overlay) - V844 emergency settings proposals and decisions. SELECT and INSERT only (append-only).
-- An approved version is inserted by its approver: m03_emergency_settings_insert_approved admits the row when approved_by is the session's
-- actor (changed_by stays the proposer; the V844 CHECK keeps them different).
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R844';
 END IF;
END $guard$;
CREATE POLICY m03_emergency_settings_insert_approved ON emergency_settings FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND approved_under_two_person AND approved_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m03_settings_proposals_select ON emergency_settings_proposals FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m03_settings_proposals_insert ON emergency_settings_proposals FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND proposed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m03_settings_decisions_select ON emergency_settings_decisions FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m03_settings_decisions_insert ON emergency_settings_decisions FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND decided_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON emergency_settings_proposals, emergency_settings_decisions TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION emergency_settings_limits_default() TO medicuria_clinical_runtime;
COMMIT;
