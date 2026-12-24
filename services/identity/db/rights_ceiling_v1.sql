-- MEDICURIA M33 additive: one ceiling of 512 for the rights of one person, one job and one head of department.
-- Apply after break_glass_review_delay_v1.sql, as the same owner, in the place restore-order.txt gives it: the files after it
-- add rights to jobs and rely on this ceiling. Safe to apply again.
--
-- The older files stop at 128 rights for a person or a job and at 64 for a head. A member of staff may hold several jobs, and two installed jobs
-- together already pass 128 (tests/rights_ceiling.test.mjs counts them). 512 is the limit staff_onboarding_v1.sql already uses.
-- Every reader has the same ceiling (web, services, operations V1391). No right is given or taken here.
BEGIN;
DO $g$ BEGIN
 IF to_regclass('medicuria_identity.job_head_permissions') IS NULL THEN RAISE EXCEPTION 'apply job_roles_v1.sql first'; END IF;
END $g$;
DO $c$
DECLARE t text; c record;
BEGIN
 FOREACH t IN ARRAY ARRAY['workforce_grants','grant_requests','role_profiles','job_head_permissions'] LOOP
  FOR c IN SELECT conname FROM pg_constraint WHERE conrelid=('medicuria_identity.'||t)::regclass AND contype='c'
    AND pg_get_constraintdef(oid) LIKE '%array_length(permissions, 1)%' LOOP
   EXECUTE format('ALTER TABLE medicuria_identity.%I DROP CONSTRAINT %I',t,c.conname);
  END LOOP;
  EXECUTE format('ALTER TABLE medicuria_identity.%I ADD CONSTRAINT %I CHECK(array_length(permissions,1) BETWEEN 1 AND 512)',t,t||'_permissions_check');
 END LOOP;
END $c$;

-- As in job_roles_v1.sql, with the ceiling of 512.
CREATE OR REPLACE FUNCTION medicuria_identity.rebuild_assignment_grant(p_cell uuid,p_fac uuid,p_actor uuid,p_admin uuid) RETURNS bigint
LANGUAGE plpgsql SET search_path=pg_catalog,medicuria_identity AS $$
DECLARE v_perms text[]; v_from timestamptz; v_until timestamptz; v_rev bigint;
BEGIN
 IF p_admin=p_actor THEN RAISE EXCEPTION 'SELF_GRANT_FORBIDDEN' USING ERRCODE='42501'; END IF;
 v_perms:=medicuria_identity.assignment_permissions(p_cell,p_fac,p_actor);
 IF COALESCE(array_length(v_perms,1),0)=0 THEN
  UPDATE medicuria_identity.workforce_grants SET active=false,grant_revision=grant_revision+1,revoked_at=clock_timestamp(),
    revoked_by=p_admin,reviewed_at=clock_timestamp()
   WHERE cell_id=p_cell AND facility_id=p_fac AND actor_id=p_actor AND active AND source_ref LIKE 'job-assignment:%'
   RETURNING grant_revision INTO v_rev;
  RETURN COALESCE(v_rev,0);
 END IF;
 IF array_length(v_perms,1)>512 THEN RAISE EXCEPTION 'TOO_MANY_PERMISSIONS' USING ERRCODE='23514'; END IF;
 SELECT min(starts_at),min(ends_at) INTO v_from,v_until FROM medicuria_identity.staff_assignments
  WHERE cell_id=p_cell AND facility_id=p_fac AND actor_id=p_actor AND status='ACTIVE' AND starts_at<=clock_timestamp() AND ends_at>clock_timestamp();
 INSERT INTO medicuria_identity.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,
   shift_from,shift_until,valid_until,approved_by,source_ref)
  VALUES(p_cell,p_fac,p_actor,1,v_perms,true,v_from,v_until,v_until,p_admin,'job-assignment:'||p_actor::text)
 ON CONFLICT(cell_id,facility_id,actor_id) DO UPDATE SET grant_revision=workforce_grants.grant_revision+1,
   permissions=EXCLUDED.permissions,active=true,shift_from=EXCLUDED.shift_from,shift_until=EXCLUDED.shift_until,
   valid_until=EXCLUDED.valid_until,approved_by=EXCLUDED.approved_by,source_ref=EXCLUDED.source_ref,
   reviewed_at=clock_timestamp(),revoked_at=NULL,revoked_by=NULL
 RETURNING grant_revision INTO v_rev;
 RETURN v_rev;
END $$;
ALTER FUNCTION medicuria_identity.rebuild_assignment_grant(uuid,uuid,uuid,uuid) SECURITY DEFINER;
REVOKE ALL ON FUNCTION medicuria_identity.rebuild_assignment_grant(uuid,uuid,uuid,uuid) FROM PUBLIC;
COMMIT;
-- Undo: apply job_roles_v1.sql again (the function stops at 128), then run the DO block above with 128 (64 for job_head_permissions).
-- It is refused while a person, a job or a head holds more rights than that; an older release runs with the wide checks, so the undo is not needed for it.
