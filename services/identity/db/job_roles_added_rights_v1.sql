-- MEDICURIA M33 additive: rights added on 23 December 2026 to jobs that were installed earlier. Apply after job_roles_reserved_rights_v1.sql, as
-- the same owner. Safe to apply again. Creates no job and gives nobody a job.
--
--   JOB_HOSPITAL_DIRECTOR  m19:read, maternity:read        the director sees the money lists and the births (owner, 23 December 2026). Reading only.
--   JOB_TRIAGE_NURSE       allergy:record, allergy:assess  the allergy answer of the triage card goes to the allergy record.
--   JOB_LABORATORY_*       lab:outside_request             the laboratory desk enters the paper request of an outside doctor.
--   JOB_DOCTOR, JOB_NURSE, JOB_THEATRE_NURSE  m22:request  the page "Stock requests": asks the store for the person's own department. Issuing and the
--                                                          store's approval are other rights (m22:issue, m22:approve).
--   JOB_DOCTOR             nursing_policy:read             the reasons and time limits offered with a nursing task. No patient in them.
--   JOB_NURSE, JOB_WARD_MANAGER, JOB_SURGEON  patient:search  finds a patient by name on the pages where these jobs choose one. Every search is recorded.
--
-- A job nobody has edited receives them from init/job-access.sh, as any other right. A job an administrator has edited keeps its own list there, so it
-- receives them here, once: only when no version the job ever had held the right. A right the administrator took away is never given back.
-- The rights of the other services (pharmacy, appointments, human resources, insurance) are not in the edited list and come with job-access.sh.
BEGIN;
DO $g$ BEGIN
 IF to_regclass('medicuria_identity.job_access') IS NULL THEN RAISE EXCEPTION 'apply staff_onboarding_v1.sql first'; END IF;
END $g$;
DO $a$
DECLARE j record; v_add text[];
BEGIN
 FOR j IN SELECT r.cell_id,r.facility_id,r.profile_code,n.rights,r.permissions FROM medicuria_identity.role_profiles r
   JOIN (VALUES('JOB_HOSPITAL_DIRECTOR',ARRAY['m19:read','maternity:read']),
               ('JOB_TRIAGE_NURSE',ARRAY['allergy:record','allergy:assess']),
               ('JOB_LABORATORY_MANAGER',ARRAY['lab:outside_request']),('JOB_LABORATORY_SCIENTIST',ARRAY['lab:outside_request']),
               ('JOB_DOCTOR',ARRAY['m22:request','nursing_policy:read']),('JOB_NURSE',ARRAY['m22:request','patient:search']),('JOB_THEATRE_NURSE',ARRAY['m22:request']),
               ('JOB_WARD_MANAGER',ARRAY['patient:search']),('JOB_SURGEON',ARRAY['patient:search'])) n(code,rights) ON n.code=r.profile_code
   FOR UPDATE OF r LOOP
  SELECT array_agg(p ORDER BY p) INTO v_add FROM unnest(j.rights) p
   WHERE p<>ALL(j.permissions) AND NOT EXISTS(SELECT 1 FROM medicuria_identity.role_profile_versions v
    WHERE v.cell_id=j.cell_id AND v.facility_id=j.facility_id AND v.profile_code=j.profile_code AND v.content->'permissions' ? p);
  CONTINUE WHEN v_add IS NULL OR cardinality(j.permissions)+cardinality(v_add)>128;
  INSERT INTO medicuria_identity.permission_catalog(cell_id,permission) SELECT j.cell_id,p FROM unnest(v_add) p ON CONFLICT(cell_id,permission) DO NOTHING;
  UPDATE medicuria_identity.role_profiles SET permissions=permissions||v_add,version=version+1,updated_at=clock_timestamp()
   WHERE cell_id=j.cell_id AND facility_id=j.facility_id AND profile_code=j.profile_code;
 END LOOP;
END $a$;
COMMIT;
