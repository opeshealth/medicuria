-- MEDICURIA R1140 (runtime-authority overlay) - portal care team choice and chart openings against it (V1140). Apply AFTER V1140.
-- SELECT and INSERT only (append-only). Every row is bound to the session's tenant and facility; the receiver and the opener are the
-- session's actor, so nobody records a choice or an opening in another person's name.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1140';
 END IF;
END $guard$;
CREATE POLICY portal_care_team_choices_select ON portal_care_team_choices FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY portal_care_team_choices_insert ON portal_care_team_choices FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND received_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY chart_openings_against_portal_choice_select ON chart_openings_against_portal_choice FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY chart_openings_against_portal_choice_insert ON chart_openings_against_portal_choice FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND opened_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON portal_care_team_choices, chart_openings_against_portal_choice TO medicuria_clinical_runtime;
COMMIT;
