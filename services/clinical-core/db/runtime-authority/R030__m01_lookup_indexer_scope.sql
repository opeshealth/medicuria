-- MEDICURIA R030 (runtime-authority overlay, NOT a schema migration) - M01 keyed-HMAC duplicate-lookup index writer.
-- patient_identity_lookup stays READ-ONLY for medicuria_clinical_runtime (R001). Only the separate, reviewed indexing role
-- medicuria_lookup_indexer (non-owner, NOBYPASSRLS) may write it, scoped to the verified tenant/facility.
-- The overlay is applied only where that role exists, so databases without an indexing service are unaffected (no index = no candidates, fail closed).
-- Source-integration only; no hospital approval, key custody or retention decision is implied.
DO $r030$
DECLARE scope text := 'tenant_id=NULLIF(current_setting(''app.tenant_id'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''app.facility_id'',true),'''')::uuid';
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_lookup_indexer') THEN
  RAISE NOTICE 'R030 skipped: provision medicuria_lookup_indexer to enable the duplicate-lookup indexing service';
  RETURN;
 END IF;
 IF (SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname='medicuria_lookup_indexer') THEN
  RAISE EXCEPTION 'medicuria_lookup_indexer must be NOSUPERUSER NOBYPASSRLS';
 END IF;
 EXECUTE 'CREATE POLICY m01_indexer_master_select ON patient_master_index FOR SELECT TO medicuria_lookup_indexer USING (tenant_id=NULLIF(current_setting(''app.tenant_id'',true),'''')::uuid AND home_facility_id=NULLIF(current_setting(''app.facility_id'',true),'''')::uuid)';
 EXECUTE 'CREATE POLICY m01_indexer_demographics_select ON patient_registration_demographics FOR SELECT TO medicuria_lookup_indexer USING ('||scope||')';
 EXECUTE 'CREATE POLICY m01_indexer_lookup_select ON patient_identity_lookup FOR SELECT TO medicuria_lookup_indexer USING ('||scope||')';
 EXECUTE 'CREATE POLICY m01_indexer_lookup_insert ON patient_identity_lookup FOR INSERT TO medicuria_lookup_indexer WITH CHECK ('||scope||')';
 EXECUTE 'CREATE POLICY m01_indexer_lookup_delete ON patient_identity_lookup FOR DELETE TO medicuria_lookup_indexer USING ('||scope||')';
 EXECUTE 'GRANT SELECT (tenant_id,patient_id,home_facility_id,revision,identity_status) ON patient_master_index TO medicuria_lookup_indexer';
 EXECUTE 'GRANT SELECT (tenant_id,patient_id,facility_id,legal_name,date_of_birth) ON patient_registration_demographics TO medicuria_lookup_indexer';
 EXECUTE 'GRANT SELECT,INSERT,DELETE ON patient_identity_lookup TO medicuria_lookup_indexer';
END $r030$;
