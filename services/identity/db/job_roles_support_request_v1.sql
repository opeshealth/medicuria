-- MEDICURIA M33 additive: every job may file a support request (owner decision 2026-12-19, drawing 2-doctor Help "Still stuck?").
-- Apply after job_roles_v1.sql as the same non-superuser owner role. Safe to apply again. Grants nobody anything by itself.
-- 1. m40:support_request enters the permission catalog of every cell that already has one (so an administrator can still switch the
--    permission off for a cell by marking the catalog entry inactive: assignment_permissions only hands out active entries).
-- 2. assignment_permissions adds m40:support_request to the permissions of anyone holding at least one active job. The next grant rebuild
--    (approve, end or refresh of an assignment) carries it; nothing else in a grant changes. The reliability service checks it (V609).
BEGIN;
DO $g$ BEGIN
 IF to_regprocedure('medicuria_identity.assignment_permissions(uuid,uuid,uuid)') IS NULL THEN RAISE EXCEPTION 'apply job_roles_v1.sql first'; END IF;
END $g$;
INSERT INTO medicuria_identity.permission_catalog(cell_id,permission)
 SELECT DISTINCT cell_id,'m40:support_request' FROM medicuria_identity.permission_catalog
 ON CONFLICT(cell_id,permission) DO NOTHING;
CREATE OR REPLACE FUNCTION medicuria_identity.assignment_permissions(p_cell uuid,p_fac uuid,p_actor uuid) RETURNS text[]
LANGUAGE sql STABLE SET search_path=pg_catalog,medicuria_identity AS $$
 WITH held AS (
  SELECT x.p FROM medicuria_identity.staff_assignments a
   JOIN medicuria_identity.role_profiles r ON r.cell_id=a.cell_id AND r.facility_id=a.facility_id AND r.profile_code=a.profile_code AND r.active
   LEFT JOIN medicuria_identity.job_head_permissions h ON a.department_head AND h.cell_id=a.cell_id AND h.facility_id=a.facility_id AND h.profile_code=a.profile_code
   CROSS JOIN LATERAL unnest(r.permissions||COALESCE(h.permissions,ARRAY[]::text[])||ARRAY['m40:support_request']) x(p)
   WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=p_actor AND a.status='ACTIVE'
    AND a.starts_at<=clock_timestamp() AND a.ends_at>clock_timestamp())
 SELECT COALESCE(array_agg(DISTINCT held.p ORDER BY held.p),ARRAY[]::text[]) FROM held
  WHERE EXISTS(SELECT 1 FROM medicuria_identity.permission_catalog c WHERE c.cell_id=p_cell AND c.permission=held.p AND c.active)
$$;
COMMIT;
