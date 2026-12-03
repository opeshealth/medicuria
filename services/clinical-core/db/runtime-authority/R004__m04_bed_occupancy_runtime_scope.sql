-- MEDICURIA R004 (runtime-authority overlay, NOT a schema migration) - M04 ward/bed/occupancy: scoped policies and least-privilege grants
-- for medicuria_clinical_runtime. Apply AFTER V001-V024, as the migration owner. Source-integration only; no hospital approval implied.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R004';
 END IF;
END $guard$;

CREATE POLICY m04_ward_select ON ward_units FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m04_ward_insert ON ward_units FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='ACTIVE' AND revision=1);
CREATE POLICY m04_ward_update ON ward_units FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);

CREATE POLICY m04_bed_select ON ward_beds FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m04_bed_insert ON ward_beds FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='IN_SERVICE' AND revision=1);
CREATE POLICY m04_bed_update ON ward_beds FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);

CREATE POLICY m04_assign_select ON bed_assignments FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m04_assign_insert ON bed_assignments FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND released_at IS NULL AND assigned_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m04_assign_release ON bed_assignments FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND released_at IS NULL)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND released_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);

CREATE POLICY m04_bed_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='bed' AND event_type IN ('bed.assigned','bed.released','bed.out_of_service','bed.in_service')
  AND delivered_at IS NULL AND delivery_attempts=0);

GRANT SELECT,INSERT ON ward_units, ward_beds, bed_assignments TO medicuria_clinical_runtime;
GRANT UPDATE (status,revision) ON ward_units, ward_beds TO medicuria_clinical_runtime;
GRANT UPDATE (release_command_id,released_at,released_by,release_reason) ON bed_assignments TO medicuria_clinical_runtime;
COMMIT;
