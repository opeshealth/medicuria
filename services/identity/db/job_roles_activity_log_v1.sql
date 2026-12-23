-- MEDICURIA M33 additive: who may read the activity log (docs/specs/SPEC-advanced-audit-log.md, decision of 23 December 2026).
-- Apply after staff_onboarding_v1.sql, as the same owner. Seeds nothing. Safe to apply again.
--
-- Two rights of the audit service: m34:activity_all reads the log of the whole hospital, m34:activity_department the log of the departments the
-- person leads (the audit service works out which). Which jobs hold them is not fixed here: job-accounts.catalog gives the starting choice and the
-- job's profile and its department-head list (save_job_head_permissions) hold it afterwards, so an administrator adds or removes either right
-- for a job like any other permission. Two functions of staff_onboarding_v1.sql are replaced for that; nothing else in them changes:
--   install_job_access     writes the two rights into the profile and the head list although they belong to the audit service;
--   staff_audience_rights  the audit service receives them only while the profile or the head list of a running job holds them.
BEGIN;
DO $g$ BEGIN
 IF to_regclass('medicuria_identity.job_audience_access') IS NULL THEN RAISE EXCEPTION 'apply staff_onboarding_v1.sql first'; END IF;
END $g$;

-- INSTALLATION ONLY, as before.
CREATE OR REPLACE FUNCTION medicuria_identity.install_job_access(p_cell uuid,p_fac uuid,p_tenant uuid,p_jobs jsonb,p_operations text,p_clinical text)
RETURNS integer LANGUAGE plpgsql SET search_path=pg_catalog,medicuria_identity AS $$
DECLARE v_by uuid:=md5('medicuria-job-access-installation')::uuid; j record; v_base text[]; v_head text[]; v_aud text[]; n integer:=0;
 v_new text[];
BEGIN
 PERFORM medicuria_identity.assert_scope(p_cell,p_fac);
 IF p_tenant IS NULL OR p_jobs IS NULL OR jsonb_typeof(p_jobs)<>'array' THEN RAISE EXCEPTION 'INVALID_REQUEST' USING ERRCODE='22023'; END IF;
 CREATE TEMP TABLE IF NOT EXISTS job_access_in(code text,category text,name_en text,name_fr text,menu_key text,password_only boolean,
  clinical_steps text,patient_scope boolean,head boolean,audience text,permissions text) ON COMMIT DROP;
 DELETE FROM pg_temp.job_access_in;
 INSERT INTO pg_temp.job_access_in SELECT * FROM jsonb_to_recordset(p_jobs) AS x(code text,category text,name_en text,name_fr text,menu_key text,
  password_only boolean,clinical_steps text,patient_scope boolean,head boolean,audience text,permissions text);
 -- No wildcard and nothing a service would not recognise as a permission.
 IF EXISTS(SELECT 1 FROM pg_temp.job_access_in i CROSS JOIN LATERAL unnest(string_to_array(NULLIF(i.permissions,''),',')) p WHERE p !~ '^[a-z][a-z0-9_.:-]{1,95}$') THEN
  RAISE EXCEPTION 'UNKNOWN_PERMISSION' USING ERRCODE='23514'; END IF;
 -- The rights to the activity log that this installation has never had: they are also added to the jobs an administrator has edited, once.
 -- Afterwards such a job keeps what the administrator decides.
 SELECT array_agg(DISTINCT p) INTO v_new FROM pg_temp.job_access_in i CROSS JOIN LATERAL unnest(string_to_array(NULLIF(i.permissions,''),',')) p
  WHERE p LIKE 'm34:activity\_%' AND NOT EXISTS(SELECT 1 FROM medicuria_identity.permission_catalog c WHERE c.cell_id=p_cell AND c.permission=p);
 INSERT INTO medicuria_identity.permission_catalog(cell_id,permission)
  SELECT DISTINCT p_cell,p FROM pg_temp.job_access_in i CROSS JOIN LATERAL unnest(string_to_array(NULLIF(i.permissions,''),',')) p
  ON CONFLICT(cell_id,permission) DO NOTHING;
 FOR j IN SELECT code,min(category) AS category,min(name_en) AS name_en,min(name_fr) AS name_fr,min(menu_key) AS menu_key,
    bool_or(password_only) AS password_only,min(clinical_steps) AS clinical_steps,bool_or(patient_scope) AS patient_scope
   FROM pg_temp.job_access_in GROUP BY code ORDER BY code LOOP
  SELECT array_agg(DISTINCT p ORDER BY p) FILTER (WHERE NOT i.head),array_agg(DISTINCT p ORDER BY p) INTO v_base,v_head
   FROM pg_temp.job_access_in i CROSS JOIN LATERAL unnest(string_to_array(NULLIF(i.permissions,''),',')) p
   WHERE i.code=j.code AND (i.audience IN(p_operations,p_clinical) OR p LIKE 'm34:activity\_%');
  -- A job that works in neither service still needs one grant row, which carries its period: it lists what the job holds elsewhere.
  IF NOT EXISTS(SELECT 1 FROM unnest(v_base) p WHERE p NOT LIKE 'm34:activity\_%') THEN
   SELECT array_agg(DISTINCT p ORDER BY p) INTO v_base FROM pg_temp.job_access_in i
    CROSS JOIN LATERAL unnest(string_to_array(NULLIF(i.permissions,''),',')) p WHERE i.code=j.code AND NOT i.head; END IF;
  IF v_base IS NULL THEN RAISE EXCEPTION 'JOB_WITHOUT_PERMISSION:%',j.code USING ERRCODE='23514'; END IF;
  -- Audiences of the profile are for display only: the short names the profile table knows.
  SELECT array_agg(DISTINCT s) INTO v_aud FROM (SELECT regexp_replace(audience,'^.*-','') AS s FROM pg_temp.job_access_in WHERE code=j.code) x
   WHERE s=ANY(ARRAY['clinical','operations','pharmacy','nutrition','audit','integration','offline','reliability','analytics','scheduling','referrals','programmes','specialty']);
  INSERT INTO medicuria_identity.role_profiles AS r(cell_id,facility_id,profile_code,category,name_en,name_fr,audiences,permissions,updated_by)
   VALUES(p_cell,p_fac,j.code,j.category,j.name_en,j.name_fr,COALESCE(v_aud,ARRAY['operations']),v_base,v_by)
  ON CONFLICT(cell_id,facility_id,profile_code) DO UPDATE SET category=EXCLUDED.category,name_en=EXCLUDED.name_en,name_fr=EXCLUDED.name_fr,
    audiences=EXCLUDED.audiences,permissions=EXCLUDED.permissions,version=r.version+1,updated_at=clock_timestamp()
   WHERE r.updated_by=v_by AND (r.category,r.name_en,r.name_fr,r.audiences,r.permissions)
    IS DISTINCT FROM (EXCLUDED.category,EXCLUDED.name_en,EXCLUDED.name_fr,EXCLUDED.audiences,EXCLUDED.permissions);
  UPDATE medicuria_identity.role_profiles r SET permissions=r.permissions||a.add,version=r.version+1,updated_at=clock_timestamp()
   FROM (SELECT array_agg(x) AS add FROM unnest(v_base) x WHERE x=ANY(v_new)) a
   WHERE r.cell_id=p_cell AND r.facility_id=p_fac AND r.profile_code=j.code AND r.updated_by<>v_by AND a.add IS NOT NULL
    AND NOT r.permissions && a.add AND cardinality(r.permissions)+cardinality(a.add)<=512;
  SELECT array_agg(x ORDER BY x) INTO v_head FROM unnest(v_head) x WHERE x<>ALL(v_base);
  IF v_head IS NULL THEN
   DELETE FROM medicuria_identity.job_head_permissions WHERE cell_id=p_cell AND facility_id=p_fac AND profile_code=j.code AND updated_by=v_by;
  ELSE
   INSERT INTO medicuria_identity.job_head_permissions AS h(cell_id,facility_id,profile_code,permissions,updated_by) VALUES(p_cell,p_fac,j.code,v_head,v_by)
   ON CONFLICT(cell_id,facility_id,profile_code) DO UPDATE SET permissions=EXCLUDED.permissions,updated_at=clock_timestamp()
    WHERE h.updated_by=v_by AND h.permissions IS DISTINCT FROM EXCLUDED.permissions;
   UPDATE medicuria_identity.job_head_permissions h SET permissions=h.permissions||a.add,updated_at=clock_timestamp()
    FROM (SELECT array_agg(x) AS add FROM unnest(v_head) x WHERE x=ANY(v_new)) a
    WHERE h.cell_id=p_cell AND h.facility_id=p_fac AND h.profile_code=j.code AND h.updated_by<>v_by AND a.add IS NOT NULL
     AND NOT h.permissions && a.add AND cardinality(h.permissions)+cardinality(a.add)<=512;
  END IF;
  INSERT INTO medicuria_identity.job_access(cell_id,facility_id,profile_code,tenant_id,menu_key,head_menu_key,patient_scope,password_only,clinical_steps)
   VALUES(p_cell,p_fac,j.code,p_tenant,j.menu_key,j.menu_key||'2',j.patient_scope,j.password_only,COALESCE(string_to_array(NULLIF(j.clinical_steps,''),','),'{}'))
  ON CONFLICT(cell_id,facility_id,profile_code) DO UPDATE SET tenant_id=EXCLUDED.tenant_id,menu_key=EXCLUDED.menu_key,head_menu_key=EXCLUDED.head_menu_key,
   patient_scope=EXCLUDED.patient_scope,password_only=EXCLUDED.password_only,clinical_steps=EXCLUDED.clinical_steps,updated_at=clock_timestamp();
  n:=n+1;
 END LOOP;
 DELETE FROM medicuria_identity.job_audience_access a WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.profile_code IN(SELECT code FROM pg_temp.job_access_in);
 INSERT INTO medicuria_identity.job_audience_access(cell_id,facility_id,profile_code,department_head,audience,permissions)
  SELECT p_cell,p_fac,i.code,i.head,i.audience,COALESCE(array_agg(DISTINCT p ORDER BY p) FILTER (WHERE p IS NOT NULL),'{}')
   FROM pg_temp.job_access_in i LEFT JOIN LATERAL unnest(string_to_array(NULLIF(i.permissions,''),',')) p ON true GROUP BY i.code,i.head,i.audience;
 RETURN n;
END $$;

-- INTERNAL, as before: the person's rights in each service, from their running approved jobs.
CREATE OR REPLACE FUNCTION medicuria_identity.staff_audience_rights(p_cell uuid,p_fac uuid,p_actor uuid) RETURNS TABLE(audience text,permissions text[])
LANGUAGE sql STABLE AS $$
 WITH mine AS MATERIALIZED (SELECT medicuria_identity.assignment_permissions(p_cell,p_fac,p_actor) AS perms),
 held AS (
  SELECT x.audience::text AS audience,x.permissions FROM medicuria_identity.staff_assignments a
   JOIN medicuria_identity.job_access j USING(cell_id,facility_id,profile_code)
   JOIN medicuria_identity.role_profiles r USING(cell_id,facility_id,profile_code)
   JOIN medicuria_identity.job_audience_access x ON x.cell_id=a.cell_id AND x.facility_id=a.facility_id AND x.profile_code=a.profile_code AND (a.department_head OR NOT x.department_head)
   WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=p_actor AND a.status='ACTIVE' AND j.active AND r.active
    AND a.starts_at<=clock_timestamp() AND a.ends_at>clock_timestamp()),
 -- A job to which an administrator added a right to the activity log reaches the audit service, whether or not the job used it before.
 audit AS (
  SELECT (SELECT min(x.audience::text) FROM medicuria_identity.job_audience_access x WHERE x.cell_id=p_cell AND x.facility_id=p_fac AND x.audience ~ '-audit$') AS audience,
   ARRAY(SELECT p FROM mine CROSS JOIN LATERAL unnest(mine.perms) p WHERE p LIKE 'm34:activity\_%') AS permissions
   WHERE EXISTS(SELECT 1 FROM held)),
 every AS (SELECT * FROM held UNION ALL SELECT * FROM audit WHERE audit.audience IS NOT NULL AND cardinality(audit.permissions)>0)
 SELECT h.audience,COALESCE(array_agg(DISTINCT p ORDER BY p) FILTER (WHERE p IS NOT NULL
   AND EXISTS(SELECT 1 FROM medicuria_identity.permission_catalog c WHERE c.cell_id=p_cell AND c.permission=p AND c.active)
   AND ((h.audience !~ '-(operations|clinical)$' AND p NOT LIKE 'm34:activity\_%') OR p=ANY(mine.perms))),'{}')
  FROM every h CROSS JOIN mine LEFT JOIN LATERAL unnest(h.permissions) p ON true GROUP BY h.audience
$$;

DO $f$
DECLARE s text;
BEGIN
 FOREACH s IN ARRAY ARRAY['install_job_access(uuid,uuid,uuid,jsonb,text,text)','staff_audience_rights(uuid,uuid,uuid)'] LOOP
  EXECUTE 'REVOKE ALL ON FUNCTION medicuria_identity.'||s||' FROM PUBLIC';
 END LOOP;
END $f$;
COMMIT;
