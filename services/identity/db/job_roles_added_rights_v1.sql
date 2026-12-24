-- MEDICURIA M33 additive: rights added on 23 December 2026 to jobs that were installed earlier. Apply after job_roles_reserved_rights_v1.sql, as
-- the same owner. Safe to apply again. Creates no job and gives nobody a job.
--
--   JOB_HOSPITAL_DIRECTOR  m19:read, maternity:read        the director sees the money lists and the births (owner, 23 December 2026). Reading only.
--   JOB_HOSPITAL_DIRECTOR  m19:refund_approve, discount_approve, coverage_approve  decides these requests, never their own (owner, 24 December 2026).
--   JOB_MEDICAL_DIRECTOR   statistics:read, ops:statistics_read, gov:read, m24:on_duty_read, m24:roster_read  the directors' desk. Reading only.
--   JOB_PAYROLL_OFFICER    m24:attendance_read, m22:request  lateness and absences behind the payroll; asks the store.   JOB_RECORDS_OFFICER  patient:merge-request
--   JOB_TRIAGE_NURSE       allergy:record, allergy:assess  the allergy answer of the triage card goes to the allergy record.
--   JOB_LABORATORY_*       lab:outside_request             the laboratory desk enters the paper request of an outside doctor.
--   JOB_DOCTOR, JOB_NURSE, JOB_THEATRE_NURSE  m22:request  the page "Stock requests": asks the store for the person's own department. Issuing and the
--                                                          store's approval are other rights (m22:issue, m22:approve).
--   JOB_DOCTOR             nursing_policy:read             the reasons and time limits offered with a nursing task. No patient in them.
--   JOB_NURSE, JOB_WARD_MANAGER, JOB_SURGEON  patient:search  finds a patient by name on the pages where these jobs choose one. Every search is recorded.
--   JOB_DOCTOR, JOB_SPECIALIST_DOCTOR, JOB_NURSE, JOB_WARD_MANAGER  observation:alert_acknowledge, alert_act  answer a critical alert of the ward; the
--                          nurse and the ward manager may also pass it on (alert_escalate). An alert nobody answers is sent again.
--   JOB_HOSPITAL_DIRECTOR  gov:account_read, m22:disposal_approve  reads the director's account; approves stock to destroy.
--   JOB_HOSPITAL_DIRECTOR  m19:price_approve               decides a proposed price, never their own proposal. Opens nothing else of the billing setup.
--   JOB_HOSPITAL_DIRECTOR  m33:read, m33:access_review     keeps or removes an access in the access review, never their own (drawing 15).
--   JOB_DOCTOR, JOB_SPECIALIST_DOCTOR  patient:identity-proof  books an appointment or a follow-up: the booking asks for the proof of identity, as at reception.
--   JOB_IT_ADMINISTRATOR   m36:lifecycle, enrol, associate, verify  keeps the hospital devices. Held readings stay with the device reviewer.
--   JOB_IT_ADMINISTRATOR   observation:settings_manage     who is told about a critical alert and how often. No patient in them.
--   JOB_WARD_MANAGER       nursing_task:cancel, nursing_policy:read  cancels a task, always with a reason, and reads the reasons offered.
--   JOB_NURSE, JOB_WARD_MANAGER  nursing_task:write         the checks and the wound, drip and fall entries of the ward round.
--   JOB_DOCTOR, JOB_SPECIALIST_DOCTOR, JOB_NURSE, JOB_WARD_MANAGER  observation:quarantine_*  readings a rule of the hospital held back: seen and
--                          entered again; released or discarded by the doctor and the ward manager only, never by the person who held the reading back.
--   JOB_BLOOD_BANK_SCIENTIST  m15:policy_propose            proposes a rule of the blood bank. The head approves, never their own proposal.
--   JOB_BLOOD_BANK_SCIENTIST  patient:read                 the name, date of birth and sex of the patient a unit is for (24 December 2026). No clinical record.
--   JOB_MORTUARY_ATTENDANT  m27:audit                       the history of a case on the case page. Reading only.
--   Second round of 24 December 2026, what the pages of these jobs ask for:
--   JOB_DOCTOR, JOB_SPECIALIST_DOCTOR  m14:read, nursing_task:cancel  the booked operation and the open nursing tasks when a stay ends.
--   JOB_DOCTOR, JOB_SPECIALIST_DOCTOR, JOB_SURGEON, JOB_NURSE, JOB_TRIAGE_NURSE, JOB_RECEPTIONIST  m25:request  asks for a vehicle; reads only one's own requests.
--   JOB_NURSE, JOB_TRIAGE_NURSE, JOB_THEATRE_NURSE, JOB_WARD_MANAGER  m23:read, m23:create  reports a fault of a machine.
--   JOB_WARD_MANAGER       observation.write, triage:read  the ward round and the emergency board.   JOB_SURGEON  triage:read, triage:assess
--   JOB_ANAESTHETIST       allergy:read                    opens the allergies before ticking that they were checked.
--   JOB_BIOMEDICAL_TECHNICIAN  m23:hold_place              blocks a dangerous machine at once; another person lets it back into use.
--   JOB_BLOOD_BANK_SCIENTIST  m15:second_check             checks a colleague's result, never their own.
--   JOB_TRANSPORT_OFFICER  m25:respond, m25:resolve        answers and closes an exception, never one they opened.   JOB_DRIVER  m25:escalate
--   JOB_RECORDS_OFFICER    m19:merge_check                 how many open bills a record holds before a merge is decided. Numbers only.
--   JOB_HOSPITAL_DIRECTOR  the registers of every department: practitioners, deaths sent to the mortuary, caesarean calls, the nursing, observation and
--                          triage rules, theatre, blood bank, transport, mortuary, devices, prices (owner, 24 December 2026: no register is closed to the
--                          head of the hospital). They read; m14:read and m25:read also let the reader ask theatre or transport for something.
--                          gov:director marks the director by office and opens nothing: without it these rights would show another job's menu.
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
   JOIN (VALUES('JOB_HOSPITAL_DIRECTOR',ARRAY['m19:read','maternity:read','m19:refund_approve','m19:discount_approve','m19:coverage_approve',
                                               'gov:account_read','m22:disposal_approve','m19:price_approve','m33:read','m33:access_review',
                                               'authority:read','death:mortuary_read','maternity:caesarean_calls_read','nursing_policy:read','observation:policy_read','triage:policy_read','facility:view',
                                               'm14:read','m15:read','m15:audit','m19:lab_price_read','m19:medicine_price_read','m23:audit_read','m25:read','m27:read','m27:audit','m36:read','m36:audit','gov:director']),
               ('JOB_TRIAGE_NURSE',ARRAY['allergy:record','allergy:assess','m25:request','m23:read','m23:create']),
               ('JOB_LABORATORY_MANAGER',ARRAY['lab:outside_request']),('JOB_LABORATORY_SCIENTIST',ARRAY['lab:outside_request']),
               ('JOB_DOCTOR',ARRAY['m22:request','patient:identity-proof','nursing_policy:read','observation:alert_acknowledge','observation:alert_act',
                                   'observation:quarantine_read','observation:quarantine_resolve','observation:quarantine_reenter','nursing_task:cancel','m14:read','m25:request']),
               ('JOB_SPECIALIST_DOCTOR',ARRAY['patient:identity-proof','observation:alert_acknowledge','observation:alert_act',
                                              'observation:quarantine_read','observation:quarantine_resolve','observation:quarantine_reenter','nursing_task:cancel','m14:read','m25:request']),
               ('JOB_NURSE',ARRAY['m22:request','patient:search','observation:alert_acknowledge','observation:alert_act','observation:alert_escalate',
                                  'nursing_task:write','observation:quarantine_read','observation:quarantine_reenter','m25:request','m23:read','m23:create']),('JOB_THEATRE_NURSE',ARRAY['m22:request','m23:read','m23:create']),
               ('JOB_WARD_MANAGER',ARRAY['nursing_task:cancel','nursing_policy:read','patient:search','observation:alert_acknowledge','observation:alert_act','observation:alert_escalate','nursing_task:write',
                                         'observation:quarantine_read','observation:quarantine_resolve','observation:quarantine_reenter','observation.write','triage:read','m23:read','m23:create']),
               ('JOB_IT_ADMINISTRATOR',ARRAY['observation:settings_manage','m36:lifecycle','m36:enrol','m36:associate','m36:verify']),
               ('JOB_MEDICAL_DIRECTOR',ARRAY['statistics:read','ops:statistics_read','gov:read','m24:on_duty_read','m24:roster_read']),
               ('JOB_PAYROLL_OFFICER',ARRAY['m24:attendance_read','m22:request']),('JOB_RECORDS_OFFICER',ARRAY['patient:merge-request','m19:merge_check']),
               ('JOB_ANAESTHETIST',ARRAY['allergy:read']),('JOB_BIOMEDICAL_TECHNICIAN',ARRAY['m23:hold_place']),('JOB_DRIVER',ARRAY['m25:escalate']),('JOB_RECEPTIONIST',ARRAY['m25:request']),('JOB_TRANSPORT_OFFICER',ARRAY['m25:respond','m25:resolve']),
               ('JOB_BLOOD_BANK_SCIENTIST',ARRAY['m15:policy_propose','patient:read','m15:second_check']),('JOB_MORTUARY_ATTENDANT',ARRAY['m27:audit']),('JOB_SURGEON',ARRAY['patient:search','m25:request','triage:read','triage:assess'])) n(code,rights) ON n.code=r.profile_code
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
