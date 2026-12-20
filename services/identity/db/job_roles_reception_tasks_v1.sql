-- MEDICURIA M33 additive: the reception desk works on its own department tasks (drawing 4-reception, Tasks: Start, Done, Reopen).
-- Apply after job_roles_document_store_v1.sql as the same non-superuser owner role. Safe to apply again. Grants nobody anything by itself;
-- removes no permission from anyone.
-- 1. nursing_task:desk_perform enters the permission catalog of every cell that has one. An administrator switches it off for a cell by
--    marking the catalog entry inactive (assignment_permissions only hands out active entries).
-- 2. assignment_permissions adds it to anyone holding an active job that does reception work, read from the job's own permissions (so it
--    fits every hospital's job definitions): the job both registers patients (patient:register) and records arrivals (consultation:arrival).
--    The gate attendant only records arrivals and does not receive it. The next grant rebuild carries it.
-- The permission reaches department tasks without a patient only (clinical-core NursingTaskJdbc.requireDeskTask). It is never a reason to
-- give reception nursing_task:perform, nursing_task:create or nursing_task:read, which open patients' nursing tasks.
-- m40:support_request, documents:read and documents:attach are handed out exactly as before.
BEGIN;
DO $g$ BEGIN
 IF to_regprocedure('medicuria_identity.assignment_permissions(uuid,uuid,uuid)') IS NULL THEN RAISE EXCEPTION 'apply job_roles_v1.sql first'; END IF;
END $g$;
INSERT INTO medicuria_identity.permission_catalog(cell_id,permission)
 SELECT DISTINCT cell_id,'nursing_task:desk_perform' FROM medicuria_identity.permission_catalog
 ON CONFLICT(cell_id,permission) DO NOTHING;
CREATE OR REPLACE FUNCTION medicuria_identity.assignment_permissions(p_cell uuid,p_fac uuid,p_actor uuid) RETURNS text[]
LANGUAGE sql STABLE SET search_path=pg_catalog,medicuria_identity AS $$
 WITH jobs AS (
  SELECT r.permissions||COALESCE(h.permissions,ARRAY[]::text[]) AS perms FROM medicuria_identity.staff_assignments a
   JOIN medicuria_identity.role_profiles r ON r.cell_id=a.cell_id AND r.facility_id=a.facility_id AND r.profile_code=a.profile_code AND r.active
   LEFT JOIN medicuria_identity.job_head_permissions h ON a.department_head AND h.cell_id=a.cell_id AND h.facility_id=a.facility_id AND h.profile_code=a.profile_code
   WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=p_actor AND a.status='ACTIVE'
    AND a.starts_at<=clock_timestamp() AND a.ends_at>clock_timestamp()),
 held AS (
  SELECT x.p FROM jobs CROSS JOIN LATERAL unnest(jobs.perms||ARRAY['m40:support_request']
   ||CASE WHEN jobs.perms&&ARRAY['m29:casualty_record','triage:read','nursing_task:read','bed:read','note.write','encounter.read',
       'imaging:schedule','imaging:report','imaging:read','m15:read','gov:read','m18:message_reply']::text[]
     THEN ARRAY['documents:read','documents:attach'] ELSE ARRAY[]::text[] END
   ||CASE WHEN jobs.perms@>ARRAY['patient:register','consultation:arrival']::text[]
     THEN ARRAY['nursing_task:desk_perform'] ELSE ARRAY[]::text[] END) x(p))
 SELECT COALESCE(array_agg(DISTINCT held.p ORDER BY held.p),ARRAY[]::text[]) FROM held
  WHERE EXISTS(SELECT 1 FROM medicuria_identity.permission_catalog c WHERE c.cell_id=p_cell AND c.permission=held.p AND c.active)
$$;
COMMIT;
