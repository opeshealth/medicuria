-- MEDICURIA M33 additive: a right added on 2 January 2027 to the jobs that already read the hospital's statistics (statistics:read). Apply after
-- job_roles_added_rights_v7.sql, as the same owner. Safe to apply again. Creates no job and gives nobody a job.
-- Undo: services/identity/undo/U_job_roles_added_rights_v8_2027-01-02.sql
--
--   JOB_STATISTICIAN, JOB_HOSPITAL_DIRECTOR, JOB_MEDICAL_DIRECTOR, JOB_DOCTOR, JOB_SPECIALIST_DOCTOR  m24:statistics_read  how many staff are in post, by
--              department, for the monthly activity report. Numbers only: no name, no staff file, no list and no page of Human Resources.
--
-- The same rule as version 1: a job an administrator has edited receives each right once, only when no version the job ever had held it. A right the
-- administrator took away is never given back. A job nobody edited receives it from pilot-roles.catalog (init/job-access.sh).
BEGIN;
DO $g$ BEGIN
 IF to_regclass('medicuria_identity.job_access') IS NULL THEN RAISE EXCEPTION 'apply staff_onboarding_v1.sql first'; END IF;
END $g$;
DO $a$
DECLARE j record; v_add text[];
BEGIN
 FOR j IN SELECT r.cell_id,r.facility_id,r.profile_code,n.rights,r.permissions FROM medicuria_identity.role_profiles r
   JOIN (VALUES('JOB_DOCTOR',ARRAY['m24:statistics_read']),
               ('JOB_HOSPITAL_DIRECTOR',ARRAY['m24:statistics_read']),
               ('JOB_MEDICAL_DIRECTOR',ARRAY['m24:statistics_read']),
               ('JOB_SPECIALIST_DOCTOR',ARRAY['m24:statistics_read']),
               ('JOB_STATISTICIAN',ARRAY['m24:statistics_read'])) n(code,rights) ON n.code=r.profile_code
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
