-- Takes back the rights that job_roles_added_rights_v1.sql gave on 24 December 2026 to jobs an administrator had edited. Put the earlier version of
-- that file, of pilot-roles.catalog and of job-access.sh back first: they are applied at every start and would give the rights again.
BEGIN;
UPDATE medicuria_identity.role_profiles r SET permissions=ARRAY(SELECT p FROM unnest(r.permissions) p WHERE p<>ALL(n.rights)),version=version+1,updated_at=clock_timestamp()
 FROM (VALUES('JOB_HOSPITAL_DIRECTOR',ARRAY['gov:account_read','m22:disposal_approve','m19:price_approve','m33:read','m33:access_review',
                                                    'authority:read','death:mortuary_read','maternity:caesarean_calls_read','nursing_policy:read','observation:policy_read','triage:policy_read','facility:view',
                                                    'm14:read','m15:read','m15:audit','m19:lab_price_read','m19:medicine_price_read','m23:audit_read','m25:read','m27:read','m27:audit','m36:read','m36:audit','gov:director']),
             ('JOB_DOCTOR',ARRAY['patient:identity-proof','nursing_task:cancel','m14:read','m25:request']),('JOB_SPECIALIST_DOCTOR',ARRAY['patient:identity-proof','nursing_task:cancel','m14:read','m25:request']),
             ('JOB_ANAESTHETIST',ARRAY['allergy:read']),
             ('JOB_BIOMEDICAL_TECHNICIAN',ARRAY['m23:hold_place']),
             ('JOB_BLOOD_BANK_SCIENTIST',ARRAY['m15:second_check']),
             ('JOB_DRIVER',ARRAY['m25:escalate']),
             ('JOB_RECORDS_OFFICER',ARRAY['m19:merge_check']),
             ('JOB_NURSE',ARRAY['m25:request','m23:read','m23:create']),
             ('JOB_RECEPTIONIST',ARRAY['m25:request']),
             ('JOB_SURGEON',ARRAY['m25:request','triage:read','triage:assess']),
             ('JOB_THEATRE_NURSE',ARRAY['m23:read','m23:create']),
             ('JOB_TRANSPORT_OFFICER',ARRAY['m25:respond','m25:resolve']),
             ('JOB_TRIAGE_NURSE',ARRAY['m25:request','m23:read','m23:create']),
             ('JOB_WARD_MANAGER',ARRAY['observation.write','triage:read','m23:read','m23:create']),
             ('JOB_IT_ADMINISTRATOR',ARRAY['m36:lifecycle','m36:enrol','m36:associate','m36:verify'])) n(code,rights)
 WHERE r.profile_code=n.code AND r.permissions&&n.rights;
COMMIT;
