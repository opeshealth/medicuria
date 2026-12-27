-- MEDICURIA M33 additive: rights added on 26 December 2026 to the hospital director and the IT administrator (the hospital administrator works under that job),
-- and one to the finance manager.
-- Apply after job_roles_added_rights_v3.sql, as the same owner. Safe to apply again. Creates no job and gives nobody a job.
-- Undo: services/identity/undo/U_job_roles_added_rights_v4_2026-12-26.sql
--
--   Owner's decision: these jobs see and act on every setting of the hospital in the control panel, and see the links and server pages. They propose or change a
--   setting and approve another person's; nobody approves their own: each service and its database refuse it.
--   Where one right opened more than settings, a right for the settings alone was made: imaging:settings_propose, imaging:settings_approve,
--   consultation:settings_manage, bed:settings_manage, m33:settings_manage, m31:settings_approve, m36:settings_decide,
--   m37:settings_manage. The IT administrator, who only reads and changes settings, gets m14, m21, m22 and m23:settings_manage where the director
--   gets the full right. The holders of the earlier rights keep them.
--   clinical:record_access_rule: the director, whom that rule lets read signed notes, may only switch it off; the service refuses the rest.
--   The finance manager issues a draft invoice somebody else prepared (m19:issue); the service refuses the person who drafted it.
--   The rights in the other services (scheduling, pharmacy, reliability and so on) are not in this file: init/job-access.sh installs them for every job, edited or not.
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
   JOIN (VALUES('JOB_HOSPITAL_DIRECTOR',ARRAY['bed:round_frequency:approve','bed:settings_manage','clinical:hand_offs','clinical:record_access_rule','consultation:settings_manage','imaging:settings_approve','imaging:settings_propose','lab:config_propose','lab:config_review','m14:configure','m14:configure_approve','m15:configure','m15:policy_approve','m15:policy_propose','m19:config','m19:config_approve','m21:configure','m22:configure','m22:reorder','m23:configure','m23:pm_approve','m23:pm_propose','m25:configure','m27:configure','m27:evidence_configure','m29:settings_manage','m31:configure','m31:create','m31:retire','m31:settings_approve','m33:settings_manage','m36:policy_propose','m36:settings_decide','m37:redrive','m37:settings_manage','medication:config:approve','medication:config:propose','medication:policy:approve','medication:policy:propose','nursing_policy:propose','nursing_policy:review','observation:policy_propose','observation:policy_review','observation:settings_manage','patient:attribute-code-decide','patient:attribute-code-propose','patient:identity-settings','safety:config:approve','safety:config:propose','triage:policy_propose','triage:policy_review']),
               ('JOB_IT_ADMINISTRATOR',ARRAY['authority:work_by_job','bed:round_frequency:approve','bed:settings_manage','clinical:order_flow_settings','clinical:workflow_rules','consultation:settings_manage','imaging:settings_approve','imaging:settings_propose','lab:config_propose','lab:config_review','m14:configure_approve','m14:settings_manage','m15:policy_approve','m15:policy_propose','m19:config_approve','m21:settings_manage','m22:settings_manage','m23:settings_manage','m25:configure','m27:configure','m27:evidence_configure','m31:configure','m31:settings_approve','m33:settings_manage','m36:policy_propose','m36:settings_decide','m37:settings_manage','medication:config:approve','medication:config:propose','medication:policy:approve','medication:policy:propose','nursing_policy:propose','nursing_policy:read','nursing_policy:review','observation:policy_propose','observation:policy_read','observation:policy_review','patient:attribute-code-decide','patient:attribute-code-propose','patient:identity-settings','safety:config:approve','safety:config:propose','triage:policy_propose','triage:policy_read','triage:policy_review']),
               ('JOB_FINANCE_MANAGER',ARRAY['m19:issue'])) n(code,rights) ON n.code=r.profile_code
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
