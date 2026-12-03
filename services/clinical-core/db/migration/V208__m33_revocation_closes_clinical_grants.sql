-- MEDICURIA V208 - an M33 revocation closes the clinical grants of that person: M04 ward_staff_grants and M05 professional_authority_grants.
-- Forward-only; V040, V046 and V177 are not edited. Authority-free: the policies and the EXECUTE grant for the grant-sync lane are in R208.
-- Before this, clinical-core only refused the person live (WorkforceGrantRoster reads the M33 feed); the clinical grants stayed open and would apply again
-- if the person were re-granted in M33 for another purpose. The M33 grant-sync worker calls this function for every revoked or expired feed row.
-- Runs with the caller's rights, so the facility scope of the caller's policies applies. A revoked grant stays revoked (V040/V046 guards); nothing is deleted.
-- Rollback: DROP FUNCTION close_clinical_grants_after_m33_revocation(uuid,uuid,uuid,timestamptz).
BEGIN;
CREATE FUNCTION close_clinical_grants_after_m33_revocation(p_facility uuid, p_actor uuid, p_revoked_by uuid, p_revoked_at timestamptz)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $close$
DECLARE ward integer; authority integer;
BEGIN
 IF p_facility IS NULL OR p_actor IS NULL OR p_revoked_by IS NULL OR p_revoked_at IS NULL THEN RAISE EXCEPTION 'invalid_revocation' USING ERRCODE = '22023'; END IF;
 UPDATE ward_staff_grants SET revoked_by = p_revoked_by, revoked_at = GREATEST(p_revoked_at, granted_at)
  WHERE facility_id = p_facility AND staff_id = p_actor AND revoked_at IS NULL;
 GET DIAGNOSTICS ward = ROW_COUNT;
 UPDATE professional_authority_grants SET revoked_by = p_revoked_by, revoked_at = GREATEST(p_revoked_at, granted_at), revoke_reason = 'M33_GRANT_REVOKED'
  WHERE facility_id = p_facility AND practitioner_id = p_actor AND revoked_at IS NULL;
 GET DIAGNOSTICS authority = ROW_COUNT;
 RETURN ward + authority;
END
$close$;
REVOKE ALL ON FUNCTION close_clinical_grants_after_m33_revocation(uuid,uuid,uuid,timestamptz) FROM PUBLIC;
COMMIT;
