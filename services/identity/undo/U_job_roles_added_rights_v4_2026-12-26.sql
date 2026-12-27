-- Takes back the rights that job_roles_added_rights_v4.sql gave on 26 December 2026 to jobs an administrator had edited. Put the earlier version of
-- identity-init.sh and of pilot-roles.catalog back first: they are applied at every start and would give the rights again.
-- Look first: a job that already held every right of its list before version 4 received nothing from it. If an administrator had added the last of those
-- rights by hand, and only rights of the list, in one change, this file takes that change for version 4 and removes it. For each job, compare the newest versions in
-- medicuria_identity.role_profile_versions before running it, and give such a right back in the job afterwards.
BEGIN;
-- Version 4 gave a job every right of its list that the job had never held, in one step. So that step is the one after which all of the list had been held;
-- only the rights first held there are taken back. A right the job had before, from the installation or from an administrator, stays. A job for which
-- some right of the list was never held did not receive version 4, and is left alone; so is a job whose step also gave rights outside the list.
WITH n(code,rights) AS (VALUES
   ('JOB_HOSPITAL_DIRECTOR',ARRAY['bed:round_frequency:approve','bed:settings_manage','clinical:hand_offs','clinical:record_access_rule','consultation:settings_manage','imaging:settings_approve','imaging:settings_propose','lab:config_propose','lab:config_review','m14:configure','m14:configure_approve','m15:configure','m15:policy_approve','m15:policy_propose','m19:config','m19:config_approve','m21:configure','m22:configure','m22:reorder','m23:configure','m23:pm_approve','m23:pm_propose','m25:configure','m27:configure','m27:evidence_configure','m29:settings_manage','m31:configure','m31:create','m31:retire','m31:settings_approve','m33:settings_manage','m36:policy_propose','m36:settings_decide','m37:redrive','m37:settings_manage','medication:config:approve','medication:config:propose','medication:policy:approve','medication:policy:propose','nursing_policy:propose','nursing_policy:review','observation:policy_propose','observation:policy_review','observation:settings_manage','patient:attribute-code-decide','patient:attribute-code-propose','patient:identity-settings','safety:config:approve','safety:config:propose','triage:policy_propose','triage:policy_review']),
   ('JOB_IT_ADMINISTRATOR',ARRAY['authority:work_by_job','bed:round_frequency:approve','bed:settings_manage','clinical:order_flow_settings','clinical:workflow_rules','consultation:settings_manage','imaging:settings_approve','imaging:settings_propose','lab:config_propose','lab:config_review','m14:configure_approve','m14:settings_manage','m15:policy_approve','m15:policy_propose','m19:config_approve','m21:settings_manage','m22:settings_manage','m23:settings_manage','m25:configure','m27:configure','m27:evidence_configure','m31:configure','m31:settings_approve','m33:settings_manage','m36:policy_propose','m36:settings_decide','m37:settings_manage','medication:config:approve','medication:config:propose','medication:policy:approve','medication:policy:propose','nursing_policy:propose','nursing_policy:read','nursing_policy:review','observation:policy_propose','observation:policy_read','observation:policy_review','patient:attribute-code-decide','patient:attribute-code-propose','patient:identity-settings','safety:config:approve','safety:config:propose','triage:policy_propose','triage:policy_read','triage:policy_review']),
   ('JOB_FINANCE_MANAGER',ARRAY['m19:issue'])),
firsts AS (
 SELECT r.cell_id,r.facility_id,r.profile_code,n.rights,p.permission,(SELECT min(v.version) FROM medicuria_identity.role_profile_versions v
   WHERE v.cell_id=r.cell_id AND v.facility_id=r.facility_id AND v.profile_code=r.profile_code AND v.content->'permissions' ? p.permission) AS since
 FROM medicuria_identity.role_profiles r JOIN n ON n.code=r.profile_code CROSS JOIN LATERAL unnest(n.rights) p(permission)),
steps AS (
 SELECT cell_id,facility_id,profile_code,rights,max(since) AS version FROM firsts GROUP BY cell_id,facility_id,profile_code,rights HAVING count(*)=count(since)),
given AS (
 SELECT s.cell_id,s.facility_id,s.profile_code,array_agg(f.permission) AS rights
 FROM steps s JOIN firsts f ON f.cell_id=s.cell_id AND f.facility_id=s.facility_id AND f.profile_code=s.profile_code AND f.since=s.version
 JOIN medicuria_identity.role_profile_versions now ON now.cell_id=s.cell_id AND now.facility_id=s.facility_id AND now.profile_code=s.profile_code AND now.version=s.version
 JOIN LATERAL (SELECT v.content FROM medicuria_identity.role_profile_versions v WHERE v.cell_id=s.cell_id AND v.facility_id=s.facility_id AND v.profile_code=s.profile_code
   AND v.version<s.version ORDER BY v.version DESC LIMIT 1) before ON true
 WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements_text(now.content->'permissions') a(permission)
   WHERE NOT before.content->'permissions' ? a.permission AND a.permission<>ALL(s.rights))
 GROUP BY s.cell_id,s.facility_id,s.profile_code)
UPDATE medicuria_identity.role_profiles r SET permissions=ARRAY(SELECT p FROM unnest(r.permissions) p WHERE p<>ALL(g.rights)),version=version+1,updated_at=clock_timestamp()
 FROM given g WHERE r.cell_id=g.cell_id AND r.facility_id=g.facility_id AND r.profile_code=g.profile_code AND r.permissions&&g.rights;
COMMIT;
