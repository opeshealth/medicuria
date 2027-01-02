-- Takes director_stand_in_v1.sql back. First the access: every running stand-in loses the director's decisions when this file commits, and the grants are
-- built again at the next sign-in. The two tables stay, so who stood in, when and by whom can still be read; nothing reads them for a right any more.
-- Afterwards apply staff_current_jobs_v1.sql, access_decisions_v1.sql, emergency_access_settings_v1.sql and emergency_access_reviewers_v1.sql again, in this
-- order: they give the replaced functions (person_permissions, person_access_until, staff_audience_rights, staff_current_jobs, bg_director_reviews,
-- emergency_review_notices) their earlier text. Until then the empty list of running stand-ins below already takes every right away.
BEGIN;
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
COMMIT;
