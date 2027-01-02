-- Takes director_stand_in_v1.sql back. Run by a database administrator who passes row-level security (not after SET ROLE to the owner): it stops by
-- itself otherwise. First the access: every running stand-in loses the director's decisions when this file commits, and their grants are built again
-- here, for every hospital. A service answer they already hold lasts until it runs out: end the sign-ins of these people (Staff accounts). The two tables stay, so who stood in, when and by whom can still be read; nothing reads them for a right any more.
-- Afterwards apply staff_current_jobs_v1.sql, access_decisions_v1.sql, emergency_access_settings_v1.sql and emergency_access_reviewers_v1.sql again, in this
-- order: they give the replaced functions (person_permissions, person_access_until, staff_audience_rights, staff_current_jobs, bg_director_reviews,
-- emergency_review_notices) their earlier text. Until then the empty list of running stand-ins below already takes every right away.
BEGIN;
DROP TRIGGER IF EXISTS director_stand_in_leaves ON medicuria_identity.staff_assignments;
CREATE OR REPLACE FUNCTION medicuria_identity.running_stand_ins(p_cell uuid,p_fac uuid,p_actor uuid) RETURNS SETOF medicuria_identity.director_stand_ins
LANGUAGE sql STABLE AS $$ SELECT d.* FROM medicuria_identity.director_stand_ins d WHERE false $$;
ALTER FUNCTION medicuria_identity.running_stand_ins(uuid,uuid,uuid) SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity,pg_temp;
REVOKE ALL ON FUNCTION medicuria_identity.running_stand_ins(uuid,uuid,uuid) FROM PUBLIC;
DROP FUNCTION IF EXISTS medicuria_identity.name_director_stand_in(uuid,uuid,uuid,uuid,uuid,date,date,text,text[],text);
DROP FUNCTION IF EXISTS medicuria_identity.decide_director_stand_in(uuid,uuid,uuid,uuid,uuid,boolean,text);
DROP FUNCTION IF EXISTS medicuria_identity.end_director_stand_in(uuid,uuid,uuid,uuid,uuid,integer);
DROP FUNCTION IF EXISTS medicuria_identity.set_director_stand_in_rules(uuid,uuid,uuid,uuid,integer,text[],integer,text[],boolean,text);
DROP FUNCTION IF EXISTS medicuria_identity.director_stand_in_page(uuid,uuid,uuid);
DROP FUNCTION IF EXISTS medicuria_identity.stand_in_holders(uuid,uuid);
-- The grants that operations and clinical care read still hold the decisions: built again now, not at the next sign-in.
DO $g$
DECLARE who jsonb; x jsonb;
BEGIN
 PERFORM set_config('row_security','off',true); -- an error instead of an empty list for somebody who would not see every hospital
 SELECT COALESCE(jsonb_agg(DISTINCT jsonb_build_object('c',d.cell_id,'f',d.facility_id,'a',d.actor_id)),'[]') INTO who
  FROM medicuria_identity.director_stand_ins d WHERE d.status='ACTIVE' AND d.begins_at<=clock_timestamp() AND d.ends_at>clock_timestamp();
 PERFORM set_config('row_security','on',true);
 FOR x IN SELECT * FROM jsonb_array_elements(who) LOOP
  PERFORM set_config('medicuria.cell',x->>'c',true),set_config('medicuria.facility',x->>'f',true);
  PERFORM medicuria_identity.staff_access_current((x->>'c')::uuid,(x->>'a')::uuid);
 END LOOP;
END $g$;
COMMIT;
