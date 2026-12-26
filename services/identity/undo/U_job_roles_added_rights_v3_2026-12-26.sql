-- Takes back the rights that job_roles_added_rights_v3.sql gave on 26 December 2026 to jobs an administrator had edited. Put the earlier version of
-- identity-init.sh and of pilot-roles.catalog back first: they are applied at every start and would give the rights again.
BEGIN;
UPDATE medicuria_identity.role_profiles r SET permissions=ARRAY(SELECT p FROM unnest(r.permissions) p WHERE p<>ALL(n.rights)
  -- a right the job was installed with was not given by version 3: it stays
  OR EXISTS(SELECT 1 FROM medicuria_identity.role_profile_versions v WHERE v.cell_id=r.cell_id AND v.facility_id=r.facility_id AND v.profile_code=r.profile_code
   AND v.version=(SELECT min(w.version) FROM medicuria_identity.role_profile_versions w WHERE w.cell_id=r.cell_id AND w.facility_id=r.facility_id AND w.profile_code=r.profile_code)
   AND v.content->'permissions' ? p)),version=version+1,updated_at=clock_timestamp()
 FROM (VALUES('JOB_SURGEON',ARRAY['allergy:assess','allergy:record','authority:read','diagnosis:read','diagnosis:record','encounter.read','encounter.worklist','facility:view','imaging:cancel','imaging:read','imaging:request','lab:critical_ack','lab:order','lab:read','m15:administer','m15:bedside_verify','m15:custody_receive','m15:monitor','m15:reaction_review','m15:read','m15:request','medication:assess','medication:authorize','medication:lifecycle','medication:order:check','medication:override','medication:prescribe','medication:read','note.read','note.sign','note.write','observation.read','patient:read','patient:view']),
             ('JOB_ANAESTHETIST',ARRAY['m15:read','m15:request','m15:custody_receive','m15:bedside_verify','m15:administer','m15:monitor','m15:reaction_review']),
             ('JOB_THEATRE_NURSE',ARRAY['m15:read','m15:request','m15:custody_receive','m15:bedside_verify','m15:administer','m15:monitor','m14:recovery'])) n(code,rights)
 WHERE r.profile_code=n.code AND r.permissions&&n.rights;
COMMIT;
