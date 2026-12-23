-- MEDICURIA M33 additive: a job reads and stores only the kinds of stored file its own work needs (operations DocumentStore).
-- Apply after job_roles_reception_tasks_v1.sql as the same non-superuser owner role, after the operations service that knows these rights.
-- Safe to apply again. Grants nobody anything by itself; documents:read and documents:attach are handed out exactly as before.
-- 1. Six rights enter the permission catalog of every cell that has one: documents:kind_ward_record, _ed_case, _incident, _imaging_study,
--    _blood_register and _portal_message. The operations service limits a person who holds at least one of them to the kinds named.
-- 2. assignment_permissions adds the kinds from the job's own permissions (so it fits every hospital's job definitions). Doctors and the
--    director keep every kind. The next grant rebuild carries it.
BEGIN;
DO $g$ BEGIN
 IF to_regprocedure('medicuria_identity.assignment_permissions(uuid,uuid,uuid)') IS NULL THEN RAISE EXCEPTION 'apply job_roles_v1.sql first'; END IF;
END $g$;
INSERT INTO medicuria_identity.permission_catalog(cell_id,permission)
 SELECT DISTINCT c.cell_id,p.permission FROM medicuria_identity.permission_catalog c
  CROSS JOIN (VALUES('documents:kind_ward_record'),('documents:kind_ed_case'),('documents:kind_incident'),('documents:kind_imaging_study'),
   ('documents:kind_blood_register'),('documents:kind_portal_message')) p(permission)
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
     THEN ARRAY['nursing_task:desk_perform'] ELSE ARRAY[]::text[] END
   -- the kinds of stored file each job works with; a person with several jobs has the kinds of all of them
   ||CASE WHEN jobs.perms&&ARRAY['m29:casualty_record','triage:read','nursing_task:read','bed:read','note.write','encounter.read','gov:read']::text[]
     THEN ARRAY['documents:kind_ward_record','documents:kind_ed_case'] ELSE ARRAY[]::text[] END
   ||CASE WHEN jobs.perms&&ARRAY['m29:casualty_record','triage:read','nursing_task:read','bed:read','note.write','encounter.read','gov:read',
       'imaging:schedule','imaging:report','imaging:read','m15:read']::text[]
     THEN ARRAY['documents:kind_incident'] ELSE ARRAY[]::text[] END
   ||CASE WHEN jobs.perms&&ARRAY['note.write','encounter.read','gov:read','imaging:schedule','imaging:report','imaging:read']::text[]
     THEN ARRAY['documents:kind_imaging_study'] ELSE ARRAY[]::text[] END
   ||CASE WHEN jobs.perms&&ARRAY['note.write','encounter.read','gov:read','nursing_task:read','m15:read']::text[]
     THEN ARRAY['documents:kind_blood_register'] ELSE ARRAY[]::text[] END
   ||CASE WHEN jobs.perms&&ARRAY['note.write','gov:read','m18:message_reply']::text[]
     THEN ARRAY['documents:kind_portal_message'] ELSE ARRAY[]::text[] END) x(p))
 SELECT COALESCE(array_agg(DISTINCT held.p ORDER BY held.p),ARRAY[]::text[]) FROM held
  WHERE EXISTS(SELECT 1 FROM medicuria_identity.permission_catalog c WHERE c.cell_id=p_cell AND c.permission=held.p AND c.active)
$$;
COMMIT;
