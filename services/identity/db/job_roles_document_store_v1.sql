-- MEDICURIA M33 additive: the document store permissions for the jobs that attach or read images and files (owner decision 19 Dec 2026:
-- files kept on the hospital backup server or drive, operations V1140). Apply after job_roles_support_request_v1.sql as the same
-- non-superuser owner role. Safe to apply again. Grants nobody anything by itself; removes no permission from anyone.
-- 1. documents:read and documents:attach enter the permission catalog of every cell that has one. An administrator switches them off
--    for a cell by marking the catalog entry inactive (assignment_permissions only hands out active entries).
-- 2. assignment_permissions adds both to anyone holding an active job that already does the work an upload belongs to, read from the
--    job's own permissions (so it fits every hospital's job definitions): emergency and triage (m29:casualty_record, triage:read),
--    nursing and wards (nursing_task:read, bed:read), doctors (note.write, encounter.read), imaging (imaging:schedule, imaging:report,
--    imaging:read), blood bank (m15:read), the director (gov:read) and portal staff replies (m18:message_reply). The next grant rebuild
--    carries it. m40:support_request (job_roles_support_request_v1.sql) is kept.
-- The patient's own portal files go through the portal service client, never a patient grant (portal V350).
BEGIN;
DO $g$ BEGIN
 IF to_regprocedure('medicuria_identity.assignment_permissions(uuid,uuid,uuid)') IS NULL THEN RAISE EXCEPTION 'apply job_roles_v1.sql first'; END IF;
END $g$;
INSERT INTO medicuria_identity.permission_catalog(cell_id,permission)
 SELECT DISTINCT c.cell_id,p.permission FROM medicuria_identity.permission_catalog c
  CROSS JOIN (VALUES('documents:read'),('documents:attach')) p(permission)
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
     THEN ARRAY['documents:read','documents:attach'] ELSE ARRAY[]::text[] END) x(p))
 SELECT COALESCE(array_agg(DISTINCT held.p ORDER BY held.p),ARRAY[]::text[]) FROM held
  WHERE EXISTS(SELECT 1 FROM medicuria_identity.permission_catalog c WHERE c.cell_id=p_cell AND c.permission=held.p AND c.active)
$$;
COMMIT;
