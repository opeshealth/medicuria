-- Takes back the rights that job_roles_added_rights_v3.sql gave on 26 December 2026 to jobs an administrator had edited. Put the earlier version of
-- identity-init.sh and of pilot-roles.catalog back first: they are applied at every start and would give the rights again.
BEGIN;
-- Version 3 gave a job every right of its list that the job had never held, in one step. So that step is the one after which all of the list had been held;
-- only the rights first held there are taken back. A right the job had before, from the installation or from an administrator, stays. A job for which
-- some right of the list was never held did not receive version 3, and is left alone; so is a job whose step also gave rights outside the list.
WITH n(code,rights) AS (VALUES
   ('JOB_SURGEON',ARRAY['allergy:assess','allergy:record','authority:read','diagnosis:read','diagnosis:record','encounter.read','encounter.worklist','facility:view','imaging:cancel','imaging:read','imaging:request','lab:critical_ack','lab:order','lab:read','m15:administer','m15:bedside_verify','m15:custody_receive','m15:monitor','m15:reaction_review','m15:read','m15:request','medication:assess','medication:authorize','medication:lifecycle','medication:order:check','medication:override','medication:prescribe','medication:read','note.read','note.sign','note.write','observation.read','patient:read','patient:view']),
   ('JOB_ANAESTHETIST',ARRAY['m15:read','m15:request','m15:custody_receive','m15:bedside_verify','m15:administer','m15:monitor','m15:reaction_review']),
   ('JOB_THEATRE_NURSE',ARRAY['m15:read','m15:request','m15:custody_receive','m15:bedside_verify','m15:administer','m15:monitor','m14:recovery']),
   ('JOB_WARD_MANAGER',ARRAY['triage:intake','triage:assess','patient:identity-review','m37:create'])),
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
