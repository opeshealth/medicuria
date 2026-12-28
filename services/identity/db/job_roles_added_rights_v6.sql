-- MEDICURIA M33 additive: a right added on 28 December 2026 to the radiographer and the radiologist. Apply after job_roles_added_rights_v4.sql (and
-- after job_roles_added_rights_v5.sql where it is installed; the two do not depend on each other), as the same owner. Safe to apply again. Creates no
-- job and gives nobody a job. Undo: services/identity/undo/U_job_roles_added_rights_v6_2026-12-28.sql
--
--   JOB_RADIOGRAPHER, JOB_RADIOLOGIST  allergy:read  reads the allergies of the patient of an examination. Both give contrast, and the imaging pages said
--              "Allergy status unverified: Your role cannot read allergies" (launch test of 28 December 2026). They read only: recording an allergy
--              (allergy:record) stays with the nurses and the doctors, and the allergy service still decides each reading.
--
-- The same rule as version 1: a job an administrator has edited receives each right once, only when no version the job ever had held it. A right the
-- administrator took away is never given back.
BEGIN;
DO $g$ BEGIN
 IF to_regclass('medicuria_identity.job_access') IS NULL THEN RAISE EXCEPTION 'apply staff_onboarding_v1.sql first'; END IF;
END $g$;
DO $a$
DECLARE j record; v_add text[];
BEGIN
 FOR j IN SELECT r.cell_id,r.facility_id,r.profile_code,n.rights,r.permissions FROM medicuria_identity.role_profiles r
   JOIN (VALUES('JOB_RADIOGRAPHER',ARRAY['allergy:read']),
               ('JOB_RADIOLOGIST',ARRAY['allergy:read'])) n(code,rights) ON n.code=r.profile_code
   FOR UPDATE OF r LOOP
  SELECT array_agg(p ORDER BY p) INTO v_add FROM unnest(j.rights) p
   WHERE p<>ALL(j.permissions) AND NOT EXISTS(SELECT 1 FROM medicuria_identity.role_profile_versions v
    WHERE v.cell_id=j.cell_id AND v.facility_id=j.facility_id AND v.profile_code=j.profile_code AND v.content->'permissions' ? p);
  CONTINUE WHEN v_add IS NULL OR cardinality(j.permissions)+cardinality(v_add)>512;
  INSERT INTO medicuria_identity.permission_catalog(cell_id,permission) SELECT j.cell_id,p FROM unnest(v_add) p ON CONFLICT(cell_id,permission) DO NOTHING;
  UPDATE medicuria_identity.role_profiles SET permissions=permissions||v_add,version=version+1,updated_at=clock_timestamp()
   WHERE cell_id=j.cell_id AND facility_id=j.facility_id AND profile_code=j.profile_code;
 END LOOP;
END $a$;
COMMIT;
