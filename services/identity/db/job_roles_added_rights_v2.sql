-- MEDICURIA M33 additive: rights added on 25 December 2026 to jobs that were installed earlier. Apply after job_roles_added_rights_v1.sql, as the
-- same owner. Safe to apply again. Creates no job and gives nobody a job. Undo: services/identity/undo/U_job_roles_added_rights_v2_2026-12-25.sql
--
--   JOB_LABORATORY_*        patient:search            finds the patient of a paper request by name. Every search is recorded.
--   JOB_FINANCE_MANAGER     m19:print                 prints the books, the price list and the shift reports it already reads. Decides nothing.
--   JOB_HR_OFFICER          m24:attendance_read       reads the attendance records; correcting them stays with m24:attendance_review.
--   JOB_WARD_MANAGER        lab:read, imaging:read    sees which laboratory and imaging orders are open when a stay ends, as the ward's nurses do.
--   JOB_TRANSPORT_OFFICER, JOB_DRIVER  patient:names  name and patient number of the patient of a trip. No birth date, no record, no search.
--   JOB_SURGEON  allergy:read  the allergies of the patient on the theatre case; reads only.
--   JOB_HOSPITAL_DIRECTOR  m24:staff_approve  approves staff files, departments and their heads. The only approval here; never one's own request.
--   JOB_HOSPITAL_DIRECTOR  also m32:disclosure_account  reads to whom a patient's data was given; the acting director works under the same job.
--   JOB_PAYROLL_OFFICER  m24:export  exports the pay run they prepared. Approves and pays nothing.
--   JOB_BLOOD_BANK_SCIENTIST  patient:search  finds the patient of a paper request by name. Every search is recorded.
--   JOB_WARD_MANAGER  also triage:emergency-intake, patient:register  the nurse in charge receives a new arrival in the emergency, as the triage nurse does.
--   JOB_RADIOGRAPHER, JOB_RADIOLOGIST  patient:identity-proof  books the time of an examination: the booking asks for the proof of identity, as at reception.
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
   JOIN (VALUES('JOB_LABORATORY_MANAGER',ARRAY['patient:search']),
               ('JOB_LABORATORY_SCIENTIST',ARRAY['patient:search']),
               ('JOB_FINANCE_MANAGER',ARRAY['m19:print']),
               ('JOB_HR_OFFICER',ARRAY['m24:attendance_read']),
               ('JOB_WARD_MANAGER',ARRAY['lab:read','imaging:read','triage:emergency-intake','patient:register']),
               ('JOB_TRANSPORT_OFFICER',ARRAY['patient:names']),
               ('JOB_DRIVER',ARRAY['patient:names']),
               ('JOB_RADIOGRAPHER',ARRAY['patient:identity-proof']),
               ('JOB_RADIOLOGIST',ARRAY['patient:identity-proof']),
               ('JOB_SURGEON',ARRAY['allergy:read']),
               ('JOB_HOSPITAL_DIRECTOR',ARRAY['m24:staff_approve','m32:disclosure_account']),
               ('JOB_PAYROLL_OFFICER',ARRAY['m24:export']),
               ('JOB_BLOOD_BANK_SCIENTIST',ARRAY['patient:search'])) n(code,rights) ON n.code=r.profile_code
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
