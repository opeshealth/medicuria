-- MEDICURIA R208 (runtime-authority overlay) - the M33 grant-sync lane may close, and only close, ward and professional grants of one facility.
-- The NOLOGIN role medicuria_clinical_grant_sync is provisioned by the deployment (deploy/production/M33_GRANT_SYNC.md); without it this overlay does nothing.
BEGIN;
DO $lane$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_grant_sync') THEN
  RAISE NOTICE 'medicuria_clinical_grant_sync is not provisioned: R208 skipped';
  RETURN;
 END IF;
 CREATE POLICY m33_sync_ward_select ON ward_staff_grants FOR SELECT TO medicuria_clinical_grant_sync
  USING (facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
 CREATE POLICY m33_sync_ward_close ON ward_staff_grants FOR UPDATE TO medicuria_clinical_grant_sync
  USING (facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND revoked_at IS NULL)
  WITH CHECK (facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND revoked_at IS NOT NULL);
 CREATE POLICY m33_sync_authority_select ON professional_authority_grants FOR SELECT TO medicuria_clinical_grant_sync
  USING (facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
 CREATE POLICY m33_sync_authority_close ON professional_authority_grants FOR UPDATE TO medicuria_clinical_grant_sync
  USING (facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND revoked_at IS NULL)
  WITH CHECK (facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND revoked_at IS NOT NULL AND revoke_reason='M33_GRANT_REVOKED');
 GRANT SELECT, UPDATE (revoked_by,revoked_at) ON ward_staff_grants TO medicuria_clinical_grant_sync;
 GRANT SELECT, UPDATE (revoked_by,revoked_at,revoke_reason) ON professional_authority_grants TO medicuria_clinical_grant_sync;
 GRANT EXECUTE ON FUNCTION close_clinical_grants_after_m33_revocation(uuid,uuid,uuid,timestamptz) TO medicuria_clinical_grant_sync;
END $lane$;
COMMIT;
