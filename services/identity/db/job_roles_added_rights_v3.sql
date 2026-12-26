-- MEDICURIA M33 additive: rights added on 26 December 2026 to the theatre jobs and the ward manager that were installed earlier. Apply after job_roles_added_rights_v2.sql, as the
-- same owner. Safe to apply again. Creates no job and gives nobody a job. Undo: services/identity/undo/U_job_roles_added_rights_v3_2026-12-26.sql
--
--   JOB_SURGEON        writes and signs notes, prescribes, orders laboratory tests and imaging, reads results and medicines, as every doctor does. The checks
--                      of allergy, interaction and dose are the same for everyone.
--   JOB_SURGEON, JOB_ANAESTHETIST, JOB_THEATRE_NURSE  m15:*  ask for blood, receive it, check it at the patient, start it and watch it. Two people check a bag.
--   JOB_SURGEON, JOB_ANAESTHETIST  m15:reaction_review  the doctor signs an emergency release and looks at a reaction. Not the theatre nurse.
--   JOB_THEATRE_NURSE  m14:recovery  records the observations and the score in recovery.
--   JOB_WARD_MANAGER   triage:intake, triage:assess, patient:identity-review, m37:create  registers an emergency on the ward, takes the first look, names an
--                      unknown patient and sends the emergency message.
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
   JOIN (VALUES('JOB_SURGEON',ARRAY['allergy:assess','allergy:record','authority:read','diagnosis:read','diagnosis:record','encounter.read','encounter.worklist','facility:view','imaging:cancel','imaging:read','imaging:request','lab:critical_ack','lab:order','lab:read','m15:administer','m15:bedside_verify','m15:custody_receive','m15:monitor','m15:reaction_review','m15:read','m15:request','medication:assess','medication:authorize','medication:lifecycle','medication:order:check','medication:override','medication:prescribe','medication:read','note.read','note.sign','note.write','observation.read','patient:read','patient:view']),
               ('JOB_ANAESTHETIST',ARRAY['m15:read','m15:request','m15:custody_receive','m15:bedside_verify','m15:administer','m15:monitor','m15:reaction_review']),
               ('JOB_THEATRE_NURSE',ARRAY['m15:read','m15:request','m15:custody_receive','m15:bedside_verify','m15:administer','m15:monitor','m14:recovery']),
               ('JOB_WARD_MANAGER',ARRAY['triage:intake','triage:assess','patient:identity-review','m37:create'])) n(code,rights) ON n.code=r.profile_code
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
