-- Takes back the rights that job_roles_added_rights_v2.sql gave on 25 December 2026 to jobs an administrator had edited. Put the earlier version of
-- identity-init.sh and of pilot-roles.catalog back first: they are applied at every start and would give the rights again.
BEGIN;
UPDATE medicuria_identity.role_profiles r SET permissions=ARRAY(SELECT p FROM unnest(r.permissions) p WHERE p<>ALL(n.rights)),version=version+1,updated_at=clock_timestamp()
 FROM (VALUES('JOB_LABORATORY_MANAGER',ARRAY['patient:search']),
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
             ('JOB_BLOOD_BANK_SCIENTIST',ARRAY['patient:search'])) n(code,rights)
 WHERE r.profile_code=n.code AND r.permissions&&n.rights;
COMMIT;
