-- MEDICURIA M33 additive: a right added on 28 December 2026 to the nurse. Apply after job_roles_added_rights_v4.sql, as the same owner. Safe to apply
-- again. Creates no job and gives nobody a job. Undo: services/identity/undo/U_job_roles_added_rights_v5_2026-12-28.sql
--
--   JOB_NURSE  note.sign, note.single_sign  signs the nursing note, the transfer note and the discharge instructions she wrote. The job could write a
--              note and never sign it (launch test of 28 December 2026): the note stayed a draft for ever. The note service still decides each
--              signature: only the author signs her draft, a signed note is never changed, and the hospital's rule "a second person reviews a note"
--              sends the note to its reviewer when the hospital switched it on. Not note.cosign and not note.error.flag: those stay with the doctors.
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
   JOIN (VALUES('JOB_NURSE',ARRAY['note.sign','note.single_sign'])) n(code,rights) ON n.code=r.profile_code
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
