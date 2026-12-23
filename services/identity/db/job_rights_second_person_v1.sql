-- MEDICURIA M33 additive: another person adds a right to one's own job (23 December 2026). Apply after job_roles_reserved_rights_v1.sql, as the same
-- owner. Changes no row and gives nobody anything. Safe to apply again.
--
-- "Nobody grants themselves access" holds for jobs as it does for requests. Whoever holds a job, or has been proposed for it, may read its profile,
-- rename it and take rights away. A right is added to it, and the job is switched on again, by another administrator. The same holds for the extra
-- rights of the heads of department. It is a rule of the platform, not a hospital setting.
-- save_role_profile (hospital_role_profiles_v1.sql) and save_job_head_permissions (job_roles_v1.sql) are replaced; nothing else in them changes.
BEGIN;
DO $g$ BEGIN
 IF to_regclass('medicuria_identity.staff_assignments') IS NULL OR to_regclass('medicuria_identity.job_head_permissions') IS NULL THEN
  RAISE EXCEPTION 'apply job_roles_v1.sql first'; END IF;
END $g$;

-- INTERNAL. Does this person hold the job, or will they once a waiting or future assignment runs?
CREATE OR REPLACE FUNCTION medicuria_identity.holds_job(p_cell uuid,p_fac uuid,p_who uuid,p_code text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,medicuria_identity,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM medicuria_identity.staff_assignments a WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=p_who
  AND a.profile_code=p_code AND a.status IN('PENDING','ACTIVE') AND a.ends_at>clock_timestamp())
$$;
REVOKE ALL ON FUNCTION medicuria_identity.holds_job(uuid,uuid,uuid,text) FROM PUBLIC;

CREATE OR REPLACE FUNCTION medicuria_identity.save_role_profile(p_cell uuid,p_fac uuid,p_admin uuid,p_code text,p_expected bigint,
 p_category text,p_en text,p_fr text,p_audiences text[],p_permissions text[],p_active boolean) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity,pg_temp AS $$
DECLARE v_version bigint; o medicuria_identity.role_profiles;
BEGIN
 PERFORM medicuria_identity.assert_scope(p_cell,p_fac);
 PERFORM medicuria_identity.assert_authority(p_cell,p_fac,p_admin,'APPROVE');
 IF p_expected=0 THEN
  INSERT INTO medicuria_identity.role_profiles(cell_id,facility_id,profile_code,category,name_en,name_fr,audiences,permissions,active,updated_by)
   VALUES(p_cell,p_fac,p_code,p_category,p_en,p_fr,p_audiences,p_permissions,p_active,p_admin)
   ON CONFLICT(cell_id,facility_id,profile_code) DO NOTHING RETURNING version INTO v_version;
 ELSE
  SELECT * INTO o FROM medicuria_identity.role_profiles WHERE cell_id=p_cell AND facility_id=p_fac AND profile_code=p_code AND version=p_expected FOR UPDATE;
  IF FOUND AND ((p_active AND NOT o.active) OR EXISTS(SELECT 1 FROM unnest(p_permissions) x(p) WHERE x.p<>ALL(o.permissions)))
   AND medicuria_identity.holds_job(p_cell,p_fac,p_admin,p_code) THEN
   RAISE EXCEPTION 'OWN_JOB_RIGHT_FORBIDDEN' USING ERRCODE='42501'; END IF;
  UPDATE medicuria_identity.role_profiles SET category=p_category,name_en=p_en,name_fr=p_fr,audiences=p_audiences,permissions=p_permissions,
   active=p_active,version=version+1,updated_by=p_admin,updated_at=clock_timestamp()
   WHERE cell_id=p_cell AND facility_id=p_fac AND profile_code=p_code AND version=p_expected RETURNING version INTO v_version;
 END IF;
 IF v_version IS NULL THEN RAISE EXCEPTION 'STALE_VERSION' USING ERRCODE='40001'; END IF;
 PERFORM medicuria_identity.append_admin_audit(p_cell,'PROFILE_SAVED',NULL,p_fac,p_admin,p_admin);
 RETURN v_version;
END $$;

CREATE OR REPLACE FUNCTION medicuria_identity.save_job_head_permissions(p_cell uuid,p_fac uuid,p_admin uuid,p_code text,p_permissions text[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity,pg_temp AS $$
BEGIN
 PERFORM medicuria_identity.assert_scope(p_cell,p_fac);
 PERFORM medicuria_identity.assert_authority(p_cell,p_fac,p_admin,'APPROVE');
 IF EXISTS(SELECT 1 FROM unnest(p_permissions) x(p) WHERE NOT EXISTS(SELECT 1 FROM medicuria_identity.permission_catalog c WHERE c.cell_id=p_cell AND c.permission=x.p AND c.active)) THEN
  RAISE EXCEPTION 'UNKNOWN_PERMISSION' USING ERRCODE='23514'; END IF;
 -- The job row is locked, so two people saving at once are compared with what is stored.
 PERFORM 1 FROM medicuria_identity.role_profiles WHERE cell_id=p_cell AND facility_id=p_fac AND profile_code=p_code FOR UPDATE;
 IF medicuria_identity.holds_job(p_cell,p_fac,p_admin,p_code) AND EXISTS(SELECT 1 FROM unnest(p_permissions) x(p) WHERE NOT EXISTS(
   SELECT 1 FROM medicuria_identity.job_head_permissions h WHERE h.cell_id=p_cell AND h.facility_id=p_fac AND h.profile_code=p_code AND x.p=ANY(h.permissions))) THEN
  RAISE EXCEPTION 'OWN_JOB_RIGHT_FORBIDDEN' USING ERRCODE='42501'; END IF;
 INSERT INTO medicuria_identity.job_head_permissions(cell_id,facility_id,profile_code,permissions,updated_by) VALUES(p_cell,p_fac,p_code,p_permissions,p_admin)
 ON CONFLICT(cell_id,facility_id,profile_code) DO UPDATE SET permissions=EXCLUDED.permissions,updated_by=EXCLUDED.updated_by,updated_at=clock_timestamp();
 PERFORM medicuria_identity.append_admin_audit(p_cell,'PROFILE_SAVED',NULL,p_fac,p_admin,p_admin);
END $$;
REVOKE ALL ON FUNCTION medicuria_identity.save_role_profile(uuid,uuid,uuid,text,bigint,text,text,text,text[],text[],boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_identity.save_job_head_permissions(uuid,uuid,uuid,text,text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_identity.save_role_profile(uuid,uuid,uuid,text,bigint,text,text,text,text[],text[],boolean) TO medicuria_identity_admin_runtime;
GRANT EXECUTE ON FUNCTION medicuria_identity.save_job_head_permissions(uuid,uuid,uuid,text,text[]) TO medicuria_identity_admin_runtime;
COMMIT;
