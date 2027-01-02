-- MEDICURIA M33 additive: a right added on 2 January 2027 to the pharmacist and the pharmacy technician. Apply after job_roles_added_rights_v6.sql, as the
-- same owner. Safe to apply again. Creates no job and gives nobody a job. Undo: services/identity/undo/U_job_roles_added_rights_v7_2027-01-02.sql
--
--   JOB_PHARMACIST (the head pharmacist holds this job too), JOB_PHARMACY_TECHNICIAN  m19:counter_sale  opens the bill of a sale at the pharmacy counter.
--              Without it billing refuses the sale. No other billing act comes with it: taking the money stays with the cashier.
--
-- The same rule as version 1: a job an administrator has edited receives each right once, only when no version the job ever had held it. A right the
-- administrator took away is never given back. A job nobody edited receives it from pilot-roles.catalog (init/job-access.sh).
-- The grants follow by themselves: when somebody with the job next signs in or renews a token, staff_access_current sees that the rights of the job are no
-- longer those of the grant and builds it again with the next grant_revision; the grant sync then carries that revision to the operations service.
BEGIN;
DO $g$ BEGIN
 IF to_regclass('medicuria_identity.job_access') IS NULL THEN RAISE EXCEPTION 'apply staff_onboarding_v1.sql first'; END IF;
END $g$;
DO $a$
DECLARE j record; v_add text[];
BEGIN
 FOR j IN SELECT r.cell_id,r.facility_id,r.profile_code,n.rights,r.permissions FROM medicuria_identity.role_profiles r
   JOIN (VALUES('JOB_PHARMACIST',ARRAY['m19:counter_sale']),
               ('JOB_PHARMACY_TECHNICIAN',ARRAY['m19:counter_sale'])) n(code,rights) ON n.code=r.profile_code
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
