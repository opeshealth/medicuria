-- Runtime authority for GET /api/v1/facility/context: the verified actor may read only the status and revision of its own facility.
CREATE POLICY staff_cell_facility_context ON hospital_facilities FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
GRANT SELECT (tenant_id,facility_id,facility_status,revision) ON hospital_facilities TO medicuria_clinical_runtime;
