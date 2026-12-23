-- MEDICURIA M33 additive: confidential rights that no job holds at the start (23 December 2026). Apply after job_roles_activity_log_v1.sql, as the
-- same owner. Grants nothing to anybody. Safe to apply again.
--
--   programmes:followup:read, programmes:followup:command   the HIV and tuberculosis follow-up of a patient (programmes service);
--   m17:restricted_specialty                                the specialties the hospital keeps apart, mental health by default (specialty service).
-- An administrator with approval authority gives one of them to a job on the page where role profiles are edited (save_role_profile), or to the
-- department heads of a job (save_job_head_permissions), and takes it away there. init/job-access.sh only makes the three names known to the hospital.
-- staff_audience_rights is replaced: until now such a right, added to a profile, never reached the service it belongs to. The rights to the
-- activity log keep their rule. Nothing else in the function changes.
BEGIN;
DO $g$ BEGIN
 IF to_regclass('medicuria_identity.job_audience_access') IS NULL THEN RAISE EXCEPTION 'apply staff_onboarding_v1.sql first'; END IF;
END $g$;

-- INTERNAL, as before: the person's rights in each service, from their running approved jobs.
CREATE OR REPLACE FUNCTION medicuria_identity.staff_audience_rights(p_cell uuid,p_fac uuid,p_actor uuid) RETURNS TABLE(audience text,permissions text[])
LANGUAGE sql STABLE AS $$
 WITH mine AS MATERIALIZED (SELECT medicuria_identity.assignment_permissions(p_cell,p_fac,p_actor) AS perms),
 -- The rights a job holds in its profile although they belong to another service than operations and clinical, and that service.
 by_profile(pattern,service) AS (VALUES('m34:activity\_%','-audit$'),('programmes:followup:%','-programmes$'),('m17:restricted\_specialty','-specialty$')),
 held AS (
  SELECT x.audience::text AS audience,x.permissions FROM medicuria_identity.staff_assignments a
   JOIN medicuria_identity.job_access j USING(cell_id,facility_id,profile_code)
   JOIN medicuria_identity.role_profiles r USING(cell_id,facility_id,profile_code)
   JOIN medicuria_identity.job_audience_access x ON x.cell_id=a.cell_id AND x.facility_id=a.facility_id AND x.profile_code=a.profile_code AND (a.department_head OR NOT x.department_head)
   WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=p_actor AND a.status='ACTIVE' AND j.active AND r.active
    AND a.starts_at<=clock_timestamp() AND a.ends_at>clock_timestamp()),
 -- A job to which an administrator added such a right reaches that service, whether or not the job used it before.
 added AS (
  SELECT (SELECT min(x.audience::text) FROM medicuria_identity.job_audience_access x WHERE x.cell_id=p_cell AND x.facility_id=p_fac AND x.audience ~ b.service) AS audience,
   ARRAY(SELECT p FROM mine CROSS JOIN LATERAL unnest(mine.perms) p WHERE p LIKE b.pattern) AS permissions
   FROM by_profile b WHERE EXISTS(SELECT 1 FROM held)),
 every AS (SELECT * FROM held UNION ALL SELECT * FROM added WHERE added.audience IS NOT NULL AND cardinality(added.permissions)>0)
 SELECT h.audience,COALESCE(array_agg(DISTINCT p ORDER BY p) FILTER (WHERE p IS NOT NULL
   AND EXISTS(SELECT 1 FROM medicuria_identity.permission_catalog c WHERE c.cell_id=p_cell AND c.permission=p AND c.active)
   AND ((h.audience !~ '-(operations|clinical)$' AND NOT EXISTS(SELECT 1 FROM by_profile b WHERE p LIKE b.pattern)) OR p=ANY(mine.perms))),'{}')
  FROM every h CROSS JOIN mine LEFT JOIN LATERAL unnest(h.permissions) p ON true GROUP BY h.audience
$$;
REVOKE ALL ON FUNCTION medicuria_identity.staff_audience_rights(uuid,uuid,uuid) FROM PUBLIC;
COMMIT;
