-- MEDICURIA M33 additive: a person added on screen can sign in with exactly the rights of their approved job or jobs
-- (owner order 22 December 2026). Apply after job_roles_v1.sql and m33_account_lifecycle_guard_v1.sql, as the same non-superuser owner role.
-- Safe to apply again. It seeds nobody and no job: the installation calls install_job_access with the hospital's jobs.
--
-- Nothing here replaces what exists. A person is a workforce account (m33_screens_v1: one person submits, another verifies), a job is a
-- staff_assignment (job_roles_v1: one person proposes, another approves) and the approved jobs become the person's single workforce grant,
-- which the services read as before. This file joins the three in one transaction and adds the two things that were missing:
--   staff_account_people   the name and staff ID of the person behind an account (the account itself holds references only);
--   job_access, job_audience_access   what a job may do in each service, so the sign-in issuer can write each service's token. role_profiles
--                          holds one flat list and does not say which service a permission belongs to.
--
-- Never settings (AGENTS 5): nobody creates, approves or raises their own access; every change writes its audit row and its outbox row in the
-- same transaction; anything missing, expired, suspended or unreadable means no access. The first administrators come from the installation
-- (admin_authorities and m33_authorities): no function here writes those two tables.
-- Only audit kinds that already exist are used, because the installation applies the earlier files again and they restate their CHECK lists.
BEGIN;
DO $g$ BEGIN
 IF to_regprocedure('medicuria_identity.rebuild_assignment_grant(uuid,uuid,uuid,uuid)') IS NULL THEN RAISE EXCEPTION 'apply job_roles_v1.sql first'; END IF;
 IF to_regprocedure('medicuria_identity.m33_replay(uuid,uuid,text)') IS NULL THEN RAISE EXCEPTION 'apply m33_account_lifecycle_v1.sql first'; END IF;
 IF to_regclass('medicuria_identity.workforce_grants_feed') IS NULL OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_identity_grant_feed_reader') THEN
  RAISE EXCEPTION 'apply workforce_grant_feed_reader_v1.sql first'; END IF;
END $g$;

CREATE TABLE IF NOT EXISTS medicuria_identity.staff_account_people(
 account_id uuid PRIMARY KEY REFERENCES medicuria_identity.workforce_accounts(account_id),
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, subject_id uuid NOT NULL,
 staff_id varchar(16) NOT NULL CHECK(staff_id ~ '^[A-Z]{2,6}-[0-9]{6}-[0-9]$'),
 given_name varchar(120) NOT NULL CHECK(btrim(given_name)<>'' AND given_name !~ '[[:cntrl:]|]'),
 family_name varchar(120) NOT NULL CHECK(btrim(family_name)<>'' AND family_name !~ '[[:cntrl:]|]'),
 -- The request as a fingerprint: the same command id with another request is refused.
 command_id uuid NOT NULL, request_sha256 char(64) NOT NULL,
 decision_note varchar(500),
 created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,subject_id), UNIQUE(cell_id,staff_id), UNIQUE(cell_id,command_id),
 CHECK(created_by<>subject_id));

CREATE TABLE IF NOT EXISTS medicuria_identity.job_access(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, profile_code varchar(48) NOT NULL,
 -- The clinical services know the hospital by its tenant; the issuer writes it in the token.
 tenant_id uuid NOT NULL,
 -- Picks the home page and the menu only. It grants nothing.
 menu_key varchar(64) NOT NULL CHECK(menu_key ~ '^[a-z][a-z0-9]{1,63}$'),
 head_menu_key varchar(64) NOT NULL CHECK(head_menu_key ~ '^[a-z][a-z0-9]{1,63}$'),
 -- The job may open the patients registered at the facility (otherwise its clinical rights carry no patient).
 patient_scope boolean NOT NULL DEFAULT false,
 -- Administrator powers: sign in with the password, never the PIN (SPEC-staff-id-and-pin D6).
 password_only boolean NOT NULL DEFAULT false,
 -- What the person needs besides the sign-in before clinical work; recorded in clinical-core by other people, never granted from here.
 clinical_steps text[] NOT NULL DEFAULT '{}' CHECK(clinical_steps <@ ARRAY['PRACTITIONER_REGISTRATION','NOTE_SIGNING_AUTHORITY','MEDICATION_AUTHORITY','RESULT_AUTHORITY','WARD_ASSIGNMENT']),
 active boolean NOT NULL DEFAULT true, updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,profile_code),
 FOREIGN KEY(cell_id,facility_id,profile_code) REFERENCES medicuria_identity.role_profiles(cell_id,facility_id,profile_code));

-- department_head rows hold only what the head has beyond the job. An empty list means the service may be called with no permission.
CREATE TABLE IF NOT EXISTS medicuria_identity.job_audience_access(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, profile_code varchar(48) NOT NULL, department_head boolean NOT NULL,
 audience varchar(120) NOT NULL CHECK(audience ~ '^[a-z][a-z0-9-]{2,119}$'),
 permissions text[] NOT NULL CHECK(cardinality(permissions)<=512),
 PRIMARY KEY(cell_id,facility_id,profile_code,department_head,audience),
 FOREIGN KEY(cell_id,facility_id,profile_code) REFERENCES medicuria_identity.job_access(cell_id,facility_id,profile_code));

-- A refused request frees the staff ID that HR gave: the administrator corrects the request and prepares it again for the same person. The
-- refused one stays, names the account that replaced it, and leaves the list.
ALTER TABLE medicuria_identity.staff_account_people ADD COLUMN IF NOT EXISTS superseded_by uuid;
ALTER TABLE medicuria_identity.staff_account_people DROP CONSTRAINT IF EXISTS staff_account_people_cell_id_staff_id_key;
CREATE UNIQUE INDEX IF NOT EXISTS staff_account_people_one_staff_id ON medicuria_identity.staff_account_people(cell_id,staff_id) WHERE superseded_by IS NULL;

DROP TRIGGER IF EXISTS staff_account_people_no_delete ON medicuria_identity.staff_account_people;
CREATE TRIGGER staff_account_people_no_delete BEFORE DELETE OR TRUNCATE ON medicuria_identity.staff_account_people
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_identity.no_delete();
CREATE OR REPLACE FUNCTION medicuria_identity.staff_account_people_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.superseded_by IS NULL AND NEW.superseded_by IS NOT NULL AND to_jsonb(NEW)-'superseded_by'=to_jsonb(OLD)-'superseded_by'
  AND EXISTS(SELECT 1 FROM medicuria_identity.workforce_accounts w WHERE w.account_id=OLD.account_id AND w.status='REJECTED') THEN RETURN NEW; END IF;
 IF to_jsonb(NEW)-'decision_note' IS DISTINCT FROM to_jsonb(OLD)-'decision_note' OR OLD.decision_note IS NOT NULL THEN
  RAISE EXCEPTION 'ACCOUNT_IMMUTABLE' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS staff_account_people_guard ON medicuria_identity.staff_account_people;
CREATE TRIGGER staff_account_people_guard BEFORE UPDATE ON medicuria_identity.staff_account_people
 FOR EACH ROW EXECUTE FUNCTION medicuria_identity.staff_account_people_guard();

-- No direct read for any runtime role: every read goes through the functions below, which check who asks.
DO $policy$
DECLARE tab text;
BEGIN
 FOREACH tab IN ARRAY ARRAY['staff_account_people','job_access','job_audience_access'] LOOP
  EXECUTE format('REVOKE ALL ON medicuria_identity.%I FROM PUBLIC',tab);
  EXECUTE format('ALTER TABLE medicuria_identity.%I ENABLE ROW LEVEL SECURITY',tab);
  EXECUTE format('ALTER TABLE medicuria_identity.%I FORCE ROW LEVEL SECURITY',tab);
  EXECUTE format('DROP POLICY IF EXISTS m33_cell_scope ON medicuria_identity.%I',tab);
  EXECUTE format('CREATE POLICY m33_cell_scope ON medicuria_identity.%I USING(cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid) WITH CHECK(cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid)',tab);
 END LOOP;
END $policy$;

-- PREFIX-NNNNNN-C with the Damm check digit of org.medicuria.signin.StaffId (the test compares the two).
CREATE OR REPLACE FUNCTION medicuria_identity.staff_id_text(p_prefix text,p_sequence int) RETURNS text LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE t int[]:=ARRAY[[0,3,1,7,5,9,8,6,4,2],[7,0,9,2,1,5,4,8,6,3],[4,2,0,6,8,7,1,3,5,9],[1,7,5,0,9,8,3,4,2,6],[6,1,2,3,0,4,5,9,7,8],
  [3,6,7,4,2,0,9,5,8,1],[5,8,6,9,7,2,0,1,3,4],[8,9,4,5,3,6,2,0,1,7],[9,4,3,8,6,1,7,2,0,5],[2,5,8,1,4,3,6,7,9,0]];
 d text; c int:=0; i int;
BEGIN
 IF p_prefix IS NULL OR p_prefix !~ '^[A-Z]{2,6}$' OR p_sequence IS NULL OR p_sequence NOT BETWEEN 1 AND 999999 THEN
  RAISE EXCEPTION 'STAFF_ID_INVALID' USING ERRCODE='22023'; END IF;
 d:=lpad(p_sequence::text,6,'0');
 FOR i IN 1..6 LOOP c:=t[c+1][substr(d,i,1)::int+1]; END LOOP;
 RETURN p_prefix||'-'||d||'-'||c;
END $$;

-- An assignment without an end date is stored with this instant and shown as "no end".
CREATE OR REPLACE FUNCTION medicuria_identity.no_end() RETURNS timestamptz LANGUAGE sql IMMUTABLE AS $$ SELECT '2099-12-31 00:00:00+00'::timestamptz $$;

-- Replaced by staff_request_reader (staff_account_approval_v1.sql), which also admits the people who approve for Human Resources.
DROP FUNCTION IF EXISTS medicuria_identity.staff_register_reader(uuid,uuid,uuid);

-- One command, one answer: the replay row and the durable hand-off. The audit rows are written by the functions this file calls.
CREATE OR REPLACE FUNCTION medicuria_identity.staff_command_done(p_cell uuid,p_fac uuid,p_cmd uuid,p_op text,p_target uuid,p_result text,
 p_event text,p_by uuid,p_payload jsonb) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_event uuid:=gen_random_uuid();
BEGIN
 INSERT INTO medicuria_identity.m33_commands(cell_id,command_id,operation,target,result) VALUES(p_cell,p_cmd,p_op,p_target,p_result);
 INSERT INTO medicuria_identity.m33_outbox(event_id,cell_id,facility_id,event_type,subject_ref,payload)
  VALUES(v_event,p_cell,p_fac,p_event,p_target,(p_payload-'department')||jsonb_build_object('actor',p_by));
 -- Who has to hear of it, in the same transaction (staff_account_approval_v1.sql).
 PERFORM medicuria_identity.staff_notify(p_cell,p_fac,v_event,p_event,p_by,p_payload);
 RETURN p_result;
END $$;
-- Two requests with one command id run one after the other, so the second finds the first one's answer.
CREATE OR REPLACE FUNCTION medicuria_identity.staff_command_lock(p_cell uuid,p_cmd uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 IF p_cmd IS NULL THEN RAISE EXCEPTION 'COMMAND_ID_REQUIRED' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('m33command:'||p_cell::text||':'||p_cmd::text,0));
END $$;
-- The same command id must name the same thing.
CREATE OR REPLACE FUNCTION medicuria_identity.staff_command_same(p_cell uuid,p_cmd uuid,p_target uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_identity.m33_commands WHERE cell_id=p_cell AND command_id=p_cmd AND target=p_target) THEN
  RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23505'; END IF;
END $$;

-- INSTALLATION ONLY (no runtime role may call it). p_jobs: one object per job, department-head flag and service, as init/identity-init.sh builds it:
--  {code,category,name_en,name_fr,menu_key,password_only,clinical_steps,patient_scope,head,audience,permissions}.
-- p_operations and p_clinical name the two services that read the workforce grant: their permissions form the job's profile. A profile that an
-- administrator has edited is left as edited, and permission_catalog entries that were switched off stay off.
CREATE OR REPLACE FUNCTION medicuria_identity.install_job_access(p_cell uuid,p_fac uuid,p_tenant uuid,p_jobs jsonb,p_operations text,p_clinical text)
RETURNS integer LANGUAGE plpgsql SET search_path=pg_catalog,medicuria_identity AS $$
DECLARE v_by uuid:=md5('medicuria-job-access-installation')::uuid; j record; v_base text[]; v_head text[]; v_aud text[]; n integer:=0;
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
 INSERT INTO medicuria_identity.permission_catalog(cell_id,permission)
  SELECT DISTINCT p_cell,p FROM pg_temp.job_access_in i CROSS JOIN LATERAL unnest(string_to_array(NULLIF(i.permissions,''),',')) p
  ON CONFLICT(cell_id,permission) DO NOTHING;
 FOR j IN SELECT code,min(category) AS category,min(name_en) AS name_en,min(name_fr) AS name_fr,min(menu_key) AS menu_key,
    bool_or(password_only) AS password_only,min(clinical_steps) AS clinical_steps,bool_or(patient_scope) AS patient_scope
   FROM pg_temp.job_access_in GROUP BY code ORDER BY code LOOP
  SELECT array_agg(DISTINCT p ORDER BY p) FILTER (WHERE NOT i.head),array_agg(DISTINCT p ORDER BY p) INTO v_base,v_head
   FROM pg_temp.job_access_in i CROSS JOIN LATERAL unnest(string_to_array(NULLIF(i.permissions,''),',')) p
   WHERE i.code=j.code AND i.audience IN(p_operations,p_clinical);
  -- A job that works in neither service still needs one grant row, which carries its period: it lists what the job holds elsewhere.
  IF v_base IS NULL THEN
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
  SELECT array_agg(x ORDER BY x) INTO v_head FROM unnest(v_head) x WHERE x<>ALL(v_base);
  IF v_head IS NULL THEN
   DELETE FROM medicuria_identity.job_head_permissions WHERE cell_id=p_cell AND facility_id=p_fac AND profile_code=j.code AND updated_by=v_by;
  ELSE
   INSERT INTO medicuria_identity.job_head_permissions AS h(cell_id,facility_id,profile_code,permissions,updated_by) VALUES(p_cell,p_fac,j.code,v_head,v_by)
   ON CONFLICT(cell_id,facility_id,profile_code) DO UPDATE SET permissions=EXCLUDED.permissions,updated_at=clock_timestamp()
    WHERE h.updated_by=v_by AND h.permissions IS DISTINCT FROM EXCLUDED.permissions;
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

-- The jobs an administrator may give, with what else the person will need and the rights each one gives (head_permissions: added for the head of department).
CREATE OR REPLACE FUNCTION medicuria_identity.staff_jobs(p_cell uuid,p_fac uuid,p_by uuid) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
 PERFORM medicuria_identity.staff_request_reader(p_cell,p_fac,p_by);
 RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object('code',r.profile_code,'name_en',r.name_en,'name_fr',r.name_fr,'category',r.category,
   'has_head_rights',EXISTS(SELECT 1 FROM medicuria_identity.job_audience_access h WHERE h.cell_id=r.cell_id AND h.facility_id=r.facility_id
     AND h.profile_code=r.profile_code AND h.department_head AND cardinality(h.permissions)>0),
   'permissions',COALESCE((SELECT jsonb_agg(DISTINCT p ORDER BY p) FROM medicuria_identity.job_audience_access h CROSS JOIN LATERAL unnest(h.permissions) p
     WHERE h.cell_id=r.cell_id AND h.facility_id=r.facility_id AND h.profile_code=r.profile_code AND NOT h.department_head),'[]'::jsonb),
   'head_permissions',COALESCE((SELECT jsonb_agg(DISTINCT p ORDER BY p) FROM medicuria_identity.job_audience_access h CROSS JOIN LATERAL unnest(h.permissions) p
     WHERE h.cell_id=r.cell_id AND h.facility_id=r.facility_id AND h.profile_code=r.profile_code AND h.department_head),'[]'::jsonb),
   'password_only',j.password_only,'clinical_steps',to_jsonb(j.clinical_steps)) ORDER BY r.name_en)
  FROM medicuria_identity.job_access j JOIN medicuria_identity.role_profiles r USING(cell_id,facility_id,profile_code)
  WHERE j.cell_id=p_cell AND j.facility_id=p_fac AND j.active AND r.active),'[]'::jsonb);
END $$;

-- Only an installed, active job may be given: a profile without job_access has no rights a token could carry.
CREATE OR REPLACE FUNCTION medicuria_identity.staff_job_known(p_cell uuid,p_fac uuid,p_code text) RETURNS void LANGUAGE plpgsql STABLE AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_identity.job_access j JOIN medicuria_identity.role_profiles r USING(cell_id,facility_id,profile_code)
   WHERE j.cell_id=p_cell AND j.facility_id=p_fac AND j.profile_code=p_code AND j.active AND r.active) THEN
  RAISE EXCEPTION 'JOB_NOT_FOUND' USING ERRCODE='P0002'; END IF;
END $$;

-- First person (maker): the account and its jobs wait for a second person. Gives no access.
-- p_staff_id is the ID HR's counter gave, or NULL: the next number after p_floor (the highest one the sign-in database knows) is then taken here.
-- p_jobs: [{"code":"JOB_NURSE","head":false}], one to five different jobs. Returns the account id.
-- p_approver: who approves, from the hospital setting; stamped on the account and its jobs. p_department_name: only for the message to the approver.
DROP FUNCTION IF EXISTS medicuria_identity.create_staff_account(uuid,uuid,uuid,uuid,text,text,text,boolean,text,integer,uuid,jsonb,timestamptz,timestamptz);
CREATE OR REPLACE FUNCTION medicuria_identity.create_staff_account(p_cmd uuid,p_cell uuid,p_fac uuid,p_by uuid,p_given text,p_family text,
 p_staff_id text,p_staff_id_used boolean,p_prefix text,p_floor int,p_department uuid,p_jobs jsonb,p_from timestamptz,p_until timestamptz,
 p_approver text,p_department_name text) RETURNS uuid
LANGUAGE plpgsql AS $$
DECLARE o medicuria_identity.staff_account_people; v_sha text; v_account uuid:=gen_random_uuid(); v_subject uuid:=gen_random_uuid();
 v_staff text; v_from timestamptz; v_until timestamptz:=COALESCE(p_until,medicuria_identity.no_end()); x jsonb;
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 PERFORM medicuria_identity.staff_command_lock(p_cell,p_cmd);
 v_sha:=encode(sha256(convert_to(jsonb_build_array(p_fac,p_by,btrim(p_given),btrim(p_family),p_staff_id,p_department,p_jobs,p_from,p_until)::text,'UTF8')),'hex');
 SELECT * INTO o FROM medicuria_identity.staff_account_people WHERE cell_id=p_cell AND command_id=p_cmd;
 IF FOUND THEN
  IF o.request_sha256<>v_sha THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23505'; END IF;
  RETURN o.account_id; END IF;
 IF medicuria_identity.m33_replay(p_cell,p_cmd,'STAFF_ACCOUNT_CREATE') IS NOT NULL THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23505'; END IF;
 PERFORM medicuria_identity.m33s_authority(p_cell,p_fac,p_by,'ONBOARD');
 IF p_department IS NULL OR p_given IS NULL OR p_family IS NULL OR jsonb_typeof(p_jobs) IS DISTINCT FROM 'array' OR jsonb_array_length(p_jobs) NOT BETWEEN 1 AND 5
  OR (SELECT count(DISTINCT e->>'code')<>count(*) FROM jsonb_array_elements(p_jobs) e) THEN RAISE EXCEPTION 'INVALID_REQUEST' USING ERRCODE='22023'; END IF;
 v_from:=COALESCE(p_from,clock_timestamp());
 IF v_until<=v_from OR v_until<=clock_timestamp() THEN RAISE EXCEPTION 'ASSIGNMENT_IN_THE_PAST' USING ERRCODE='23514'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('m33staffid:'||p_cell::text,0));
 IF p_staff_id IS NULL THEN
  v_staff:=medicuria_identity.staff_id_text(p_prefix,1+GREATEST(COALESCE(p_floor,0),COALESCE((SELECT max(split_part(staff_id,'-',2)::int)
   FROM medicuria_identity.staff_account_people WHERE cell_id=p_cell AND staff_id LIKE p_prefix||'-%'),0)));
 ELSE
  v_staff:=p_staff_id;
  IF v_staff !~ '^[A-Z]{2,6}-[0-9]{6}-[0-9]$' OR medicuria_identity.staff_id_text(split_part(v_staff,'-',1),split_part(v_staff,'-',2)::int)<>v_staff THEN
   RAISE EXCEPTION 'STAFF_ID_INVALID' USING ERRCODE='22023'; END IF;
  UPDATE medicuria_identity.staff_account_people old SET superseded_by=v_account FROM medicuria_identity.workforce_accounts w
   WHERE old.cell_id=p_cell AND old.facility_id=p_fac AND old.staff_id=v_staff AND old.superseded_by IS NULL AND w.account_id=old.account_id AND w.status='REJECTED';
  IF p_staff_id_used IS DISTINCT FROM false OR EXISTS(SELECT 1 FROM medicuria_identity.staff_account_people WHERE cell_id=p_cell AND staff_id=v_staff AND superseded_by IS NULL) THEN
   RAISE EXCEPTION 'STAFF_ID_TAKEN' USING ERRCODE='23505'; END IF;
 END IF;
 -- The account holds references only; its own end is open because each job carries its period.
 PERFORM medicuria_identity.submit_workforce_account(v_account,p_cell,p_fac,v_subject,'dept-'||p_department::text,'staff-id:'||v_staff,'hr-record:'||v_staff,
  'hr-record:'||v_staff,'{}'::text[],medicuria_identity.no_end(),p_by);
 INSERT INTO medicuria_identity.staff_account_people(account_id,cell_id,facility_id,subject_id,staff_id,given_name,family_name,command_id,request_sha256,created_by,approver)
  VALUES(v_account,p_cell,p_fac,v_subject,v_staff,btrim(p_given),btrim(p_family),p_cmd,v_sha,p_by,p_approver);
 FOR x IN SELECT e FROM jsonb_array_elements(p_jobs) e LOOP
  PERFORM medicuria_identity.staff_job_known(p_cell,p_fac,x->>'code');
  PERFORM medicuria_identity.propose_assignment(gen_random_uuid(),p_cell,p_fac,v_subject,x->>'code','dept-'||p_department::text,NULL,
   COALESCE((x->>'head')::boolean,false),v_from,v_until,p_by);
 END LOOP;
 UPDATE medicuria_identity.staff_assignments SET approver=p_approver WHERE cell_id=p_cell AND facility_id=p_fac AND actor_id=v_subject;
 PERFORM medicuria_identity.staff_command_done(p_cell,p_fac,p_cmd,'STAFF_ACCOUNT_CREATE',v_account,'PENDING_VERIFICATION','STAFF_ACCOUNT_CREATED',p_by,
  jsonb_build_object('accountId',v_account,'subjectId',v_subject,'department',left(p_department_name,120)));
 RETURN v_account;
END $$;

-- Second person (checker), of the kind stamped on the request: the account and all its waiting jobs, together. Never the maker and never the person concerned.
CREATE OR REPLACE FUNCTION medicuria_identity.decide_staff_account(p_cmd uuid,p_cell uuid,p_fac uuid,p_account uuid,p_by uuid,p_approve boolean,p_note text)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE o medicuria_identity.staff_account_people; prev text; v text; a uuid;
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 PERFORM medicuria_identity.staff_command_lock(p_cell,p_cmd);
 prev:=medicuria_identity.m33_replay(p_cell,p_cmd,'STAFF_ACCOUNT_DECIDE');
 IF prev IS NOT NULL THEN
  PERFORM medicuria_identity.staff_command_same(p_cell,p_cmd,p_account);
  IF prev<>(CASE WHEN p_approve THEN 'ACTIVE' ELSE 'REJECTED' END) THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23505'; END IF;
  RETURN prev; END IF;
 IF p_approve IS NULL THEN RAISE EXCEPTION 'INVALID_REQUEST' USING ERRCODE='22023'; END IF;
 IF NOT p_approve AND (p_note IS NULL OR char_length(btrim(p_note))<5) THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE='22023'; END IF;
 SELECT * INTO o FROM medicuria_identity.staff_account_people WHERE account_id=p_account AND cell_id=p_cell AND facility_id=p_fac FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'ACCOUNT_NOT_FOUND' USING ERRCODE='P0002'; END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_identity.workforce_accounts WHERE account_id=p_account AND status='PENDING_VERIFICATION') THEN
  RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='55000'; END IF;
 v:=medicuria_identity.staff_decide_account(p_account,p_by,p_approve);
 FOR a IN SELECT assignment_id FROM medicuria_identity.staff_assignments WHERE cell_id=p_cell AND facility_id=p_fac AND actor_id=o.subject_id AND status='PENDING' LOOP
  PERFORM medicuria_identity.staff_decide_job(a,p_by,p_approve,p_note);
 END LOOP;
 IF NULLIF(btrim(p_note),'') IS NOT NULL THEN UPDATE medicuria_identity.staff_account_people SET decision_note=left(btrim(p_note),500) WHERE account_id=p_account; END IF;
 RETURN medicuria_identity.staff_command_done(p_cell,p_fac,p_cmd,'STAFF_ACCOUNT_DECIDE',p_account,v,
  CASE WHEN p_approve THEN 'STAFF_ACCOUNT_APPROVED' ELSE 'STAFF_ACCOUNT_REFUSED' END,p_by,
  jsonb_build_object('accountId',p_account,'subjectId',o.subject_id,'reason',left(btrim(p_note),500)));
END $$;

-- Another job for a person who has an account: proposed by one person, decided by another. The assignment id is the command id.
DROP FUNCTION IF EXISTS medicuria_identity.propose_staff_job(uuid,uuid,uuid,uuid,uuid,text,uuid,boolean,timestamptz,timestamptz);
CREATE OR REPLACE FUNCTION medicuria_identity.propose_staff_job(p_cmd uuid,p_cell uuid,p_fac uuid,p_account uuid,p_by uuid,p_code text,p_department uuid,
 p_head boolean,p_from timestamptz,p_until timestamptz,p_approver text,p_department_name text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE o medicuria_identity.staff_account_people; a medicuria_identity.staff_assignments; v_from timestamptz:=COALESCE(p_from,clock_timestamp());
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 PERFORM medicuria_identity.staff_command_lock(p_cell,p_cmd);
 SELECT * INTO o FROM medicuria_identity.staff_account_people WHERE account_id=p_account AND cell_id=p_cell AND facility_id=p_fac;
 IF NOT FOUND THEN RAISE EXCEPTION 'ACCOUNT_NOT_FOUND' USING ERRCODE='P0002'; END IF;
 IF medicuria_identity.m33_replay(p_cell,p_cmd,'STAFF_JOB_PROPOSE') IS NOT NULL THEN
  SELECT * INTO a FROM medicuria_identity.staff_assignments WHERE assignment_id=p_cmd;
  IF (a.actor_id,a.profile_code,a.department,a.department_head,a.ends_at,a.requested_by) IS DISTINCT FROM
    (o.subject_id,p_code::varchar,('dept-'||p_department::text)::varchar,COALESCE(p_head,false),COALESCE(p_until,medicuria_identity.no_end()),p_by)
   OR (p_from IS NOT NULL AND a.starts_at<>p_from) THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23505'; END IF;
  RETURN 'PENDING'; END IF;
 IF p_department IS NULL THEN RAISE EXCEPTION 'INVALID_REQUEST' USING ERRCODE='22023'; END IF;
 IF COALESCE(p_until,medicuria_identity.no_end())<=v_from THEN RAISE EXCEPTION 'ASSIGNMENT_IN_THE_PAST' USING ERRCODE='23514'; END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_identity.workforce_accounts WHERE account_id=p_account AND status='ACTIVE') THEN
  RAISE EXCEPTION 'ACCOUNT_NOT_ACTIVE' USING ERRCODE='55000'; END IF;
 PERFORM medicuria_identity.staff_job_known(p_cell,p_fac,p_code);
 IF EXISTS(SELECT 1 FROM medicuria_identity.staff_assignments WHERE cell_id=p_cell AND facility_id=p_fac AND actor_id=o.subject_id AND profile_code=p_code AND status='PENDING') THEN
  RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='55000'; END IF;
 PERFORM medicuria_identity.propose_assignment(p_cmd,p_cell,p_fac,o.subject_id,p_code,'dept-'||p_department::text,NULL,COALESCE(p_head,false),v_from,
  COALESCE(p_until,medicuria_identity.no_end()),p_by);
 UPDATE medicuria_identity.staff_assignments SET approver=p_approver WHERE assignment_id=p_cmd;
 RETURN medicuria_identity.staff_command_done(p_cell,p_fac,p_cmd,'STAFF_JOB_PROPOSE',p_cmd,'PENDING','STAFF_JOB_PROPOSED',p_by,
  jsonb_build_object('accountId',p_account,'subjectId',o.subject_id,'assignmentId',p_cmd,'department',left(p_department_name,120)));
END $$;
-- Both functions below answer '<status> <subject id>': the caller then ends that person's sessions, so their next sign-in carries the change.
DROP FUNCTION IF EXISTS medicuria_identity.decide_staff_job(uuid,uuid,uuid,uuid,uuid,boolean);
CREATE OR REPLACE FUNCTION medicuria_identity.decide_staff_job(p_cmd uuid,p_cell uuid,p_fac uuid,p_assignment uuid,p_by uuid,p_approve boolean,p_note text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE a medicuria_identity.staff_assignments; prev text; v text:=CASE WHEN p_approve THEN 'ACTIVE' ELSE 'REJECTED' END;
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 PERFORM medicuria_identity.staff_command_lock(p_cell,p_cmd);
 prev:=medicuria_identity.m33_replay(p_cell,p_cmd,'STAFF_JOB_DECIDE');
 IF prev IS NOT NULL THEN
  PERFORM medicuria_identity.staff_command_same(p_cell,p_cmd,p_assignment);
  IF split_part(prev,' ',1)<>v THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23505'; END IF;
  RETURN prev; END IF;
 IF p_approve IS NULL THEN RAISE EXCEPTION 'INVALID_REQUEST' USING ERRCODE='22023'; END IF;
 IF NOT p_approve AND (p_note IS NULL OR char_length(btrim(p_note))<5) THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE='22023'; END IF;
 SELECT s.* INTO a FROM medicuria_identity.staff_assignments s JOIN medicuria_identity.staff_account_people o ON o.cell_id=s.cell_id AND o.subject_id=s.actor_id
  WHERE s.assignment_id=p_assignment AND s.cell_id=p_cell AND s.facility_id=p_fac;
 IF NOT FOUND THEN RAISE EXCEPTION 'ASSIGNMENT_NOT_FOUND' USING ERRCODE='P0002'; END IF;
 -- The first jobs are decided with the account; a job is given only to a person whose account is approved and open.
 IF a.status<>'PENDING' THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='55000'; END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_identity.workforce_accounts WHERE cell_id=p_cell AND facility_id=p_fac AND subject_id=a.actor_id AND status='ACTIVE') THEN
  RAISE EXCEPTION 'ACCOUNT_NOT_ACTIVE' USING ERRCODE='55000'; END IF;
 PERFORM medicuria_identity.staff_decide_job(p_assignment,p_by,p_approve,p_note);
 RETURN medicuria_identity.staff_command_done(p_cell,p_fac,p_cmd,'STAFF_JOB_DECIDE',p_assignment,v||' '||a.actor_id,
  CASE WHEN p_approve THEN 'STAFF_JOB_APPROVED' ELSE 'STAFF_JOB_REFUSED' END,p_by,
  jsonb_build_object('subjectId',a.actor_id,'assignmentId',p_assignment,'reason',left(btrim(p_note),500)));
END $$;
-- Taking a job away needs one person with the authority to revoke, never the person concerned.
CREATE OR REPLACE FUNCTION medicuria_identity.end_staff_job(p_cmd uuid,p_cell uuid,p_fac uuid,p_assignment uuid,p_by uuid,p_reason text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE a medicuria_identity.staff_assignments; prev text;
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 PERFORM medicuria_identity.staff_command_lock(p_cell,p_cmd);
 prev:=medicuria_identity.m33_replay(p_cell,p_cmd,'STAFF_JOB_END');
 IF prev IS NOT NULL THEN PERFORM medicuria_identity.staff_command_same(p_cell,p_cmd,p_assignment); RETURN prev; END IF;
 IF p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 5 AND 500 THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE='22023'; END IF;
 SELECT s.* INTO a FROM medicuria_identity.staff_assignments s JOIN medicuria_identity.staff_account_people o ON o.cell_id=s.cell_id AND o.subject_id=s.actor_id
  WHERE s.assignment_id=p_assignment AND s.cell_id=p_cell AND s.facility_id=p_fac;
 IF NOT FOUND THEN RAISE EXCEPTION 'ASSIGNMENT_NOT_FOUND' USING ERRCODE='P0002'; END IF;
 IF a.status<>'ACTIVE' THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='55000'; END IF;
 PERFORM medicuria_identity.end_assignment(p_assignment,p_cell,p_fac,p_by);
 RETURN medicuria_identity.staff_command_done(p_cell,p_fac,p_cmd,'STAFF_JOB_END',p_assignment,'ENDED '||a.actor_id,'STAFF_JOB_ENDED',p_by,
  jsonb_build_object('subjectId',a.actor_id,'assignmentId',p_assignment,'reason',btrim(p_reason)));
END $$;

-- Suspending or closing an account also stops its workforce grant, in the same transaction, so the services that read the grant stop too.
-- Reactivating (approved by a second person) gives back the jobs that are still running.
CREATE OR REPLACE FUNCTION medicuria_identity.staff_account_grant_follow() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,medicuria_identity AS $$
DECLARE v_fac text:=current_setting('medicuria.facility',true); v_by uuid;
BEGIN
 IF NEW.status=OLD.status OR NOT EXISTS(SELECT 1 FROM medicuria_identity.staff_account_people WHERE account_id=NEW.account_id) THEN RETURN NULL; END IF;
 PERFORM set_config('medicuria.facility',NEW.facility_id::text,true);
 IF NEW.status IN('SUSPENDED','CLOSED') THEN
  -- revoked_by: the person who asked for the change (the lifecycle row written just before), never the account holder.
  SELECT proposed_by INTO v_by FROM medicuria_identity.m33_account_changes WHERE account_id=NEW.account_id AND status='APPLIED' ORDER BY proposed_at DESC LIMIT 1;
  UPDATE medicuria_identity.workforce_grants SET active=false,grant_revision=grant_revision+1,revoked_at=clock_timestamp(),
    revoked_by=COALESCE(v_by,NEW.verified_by),reviewed_at=clock_timestamp()
   WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND actor_id=NEW.subject_id AND active AND source_ref LIKE 'job-assignment:%';
  IF FOUND THEN PERFORM medicuria_identity.append_admin_audit(NEW.cell_id,'GRANT_REVOKED',NEW.account_id,NEW.facility_id,NEW.subject_id,COALESCE(v_by,NEW.verified_by)); END IF;
 ELSIF NEW.status='ACTIVE' AND OLD.status='SUSPENDED' THEN
  SELECT decided_by INTO v_by FROM medicuria_identity.m33_account_changes WHERE account_id=NEW.account_id AND decided_by IS NOT NULL ORDER BY decided_at DESC LIMIT 1;
  PERFORM medicuria_identity.rebuild_assignment_grant(NEW.cell_id,NEW.facility_id,NEW.subject_id,COALESCE(v_by,NEW.verified_by));
  PERFORM medicuria_identity.append_admin_audit(NEW.cell_id,'GRANT_APPROVED',NEW.account_id,NEW.facility_id,NEW.subject_id,COALESCE(v_by,NEW.verified_by));
 END IF;
 PERFORM set_config('medicuria.facility',COALESCE(v_fac,''),true);
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS staff_account_grant_follow ON medicuria_identity.workforce_accounts;
CREATE TRIGGER staff_account_grant_follow AFTER UPDATE OF status ON medicuria_identity.workforce_accounts
 FOR EACH ROW EXECUTE FUNCTION medicuria_identity.staff_account_grant_follow();

-- Whoever rebuilds a job grant (ending one of two jobs, a changed profile): while the account is not open the grant stays off.
CREATE OR REPLACE FUNCTION medicuria_identity.staff_grant_needs_open_account() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,medicuria_identity AS $$
BEGIN
 IF NEW.active AND NEW.source_ref LIKE 'job-assignment:%' AND EXISTS(SELECT 1 FROM medicuria_identity.staff_account_people o
   JOIN medicuria_identity.workforce_accounts w USING(account_id) WHERE o.cell_id=NEW.cell_id AND o.subject_id=NEW.actor_id AND w.status<>'ACTIVE') THEN
  NEW.active:=false; NEW.revoked_at:=clock_timestamp(); NEW.revoked_by:=NEW.approved_by; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS staff_grant_needs_open_account ON medicuria_identity.workforce_grants;
CREATE TRIGGER staff_grant_needs_open_account BEFORE INSERT OR UPDATE ON medicuria_identity.workforce_grants
 FOR EACH ROW EXECUTE FUNCTION medicuria_identity.staff_grant_needs_open_account();

-- Who may hand over a one-time password: the onboarding administrator, never the person it is for, and only once the account is approved and
-- at least one job is approved and has not ended. Returns {subject,staff_id,password_only}.
CREATE OR REPLACE FUNCTION medicuria_identity.staff_account_for_password(p_cell uuid,p_fac uuid,p_account uuid,p_by uuid) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE o medicuria_identity.staff_account_people; v_only boolean;
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 PERFORM medicuria_identity.m33s_authority(p_cell,p_fac,p_by,'ONBOARD');
 SELECT * INTO o FROM medicuria_identity.staff_account_people WHERE account_id=p_account AND cell_id=p_cell AND facility_id=p_fac;
 IF NOT FOUND THEN RAISE EXCEPTION 'ACCOUNT_NOT_FOUND' USING ERRCODE='P0002'; END IF;
 IF o.subject_id=p_by THEN RAISE EXCEPTION 'SELF_CHANGE_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_identity.workforce_accounts WHERE account_id=p_account AND status='ACTIVE' AND expires_at>clock_timestamp()) THEN
  RAISE EXCEPTION 'ACCOUNT_NOT_ACTIVE' USING ERRCODE='55000'; END IF;
 SELECT bool_or(COALESCE(j.password_only,false)) INTO v_only FROM medicuria_identity.staff_assignments a
  LEFT JOIN medicuria_identity.job_access j USING(cell_id,facility_id,profile_code)
  WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=o.subject_id AND a.status='ACTIVE' AND a.ends_at>clock_timestamp();
 IF v_only IS NULL THEN RAISE EXCEPTION 'NO_APPROVED_JOB' USING ERRCODE='55000'; END IF;
 RETURN jsonb_build_object('subject',o.subject_id,'staff_id',o.staff_id,'password_only',v_only);
END $$;

-- The register: every person added here, or one of them. The sign-in half of the state is added by the identity service.
CREATE OR REPLACE FUNCTION medicuria_identity.staff_accounts(p_cell uuid,p_fac uuid,p_by uuid,p_account uuid,p_limit int) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_all boolean:=medicuria_identity.staff_request_reader(p_cell,p_fac,p_by); -- false: Human Resources, who see only the requests they decide
BEGIN
 RETURN COALESCE((SELECT jsonb_agg(x.o ORDER BY x.created_at DESC) FROM (
  SELECT o.created_at,jsonb_build_object('account_id',o.account_id,'user_ref',o.subject_id,'staff_id',o.staff_id,'given_name',o.given_name,'family_name',o.family_name,
   'account_status',w.status,'created_by',o.created_by,'created_at',o.created_at,'decided_by',w.verified_by,'decided_at',w.verified_at,'decision_note',o.decision_note,
   'approver',o.approver,'created_by_name',medicuria_identity.staff_person_name(p_cell,p_fac,o.created_by),'decided_by_name',medicuria_identity.staff_person_name(p_cell,p_fac,w.verified_by),
   'can_be_decided_by_you',w.status='PENDING_VERIFICATION' AND medicuria_identity.staff_decision_block(p_cell,p_fac,p_by,o.approver,o.created_by,o.subject_id) IS NULL,
   'decision_block',CASE WHEN w.status='PENDING_VERIFICATION' THEN medicuria_identity.staff_decision_block(p_cell,p_fac,p_by,o.approver,o.created_by,o.subject_id) END,
   'jobs',COALESCE((SELECT jsonb_agg(jsonb_build_object('assignment_id',a.assignment_id,'code',a.profile_code,'name_en',r.name_en,'name_fr',r.name_fr,
      'department_id',CASE WHEN a.department LIKE 'dept-%' THEN substr(a.department,6) END,'department_head',a.department_head,
      'starts_at',a.starts_at,'ends_at',CASE WHEN a.ends_at<medicuria_identity.no_end() THEN a.ends_at END,
      'status',CASE WHEN a.status='ACTIVE' AND a.ends_at<=clock_timestamp() THEN 'EXPIRED' WHEN a.status='ACTIVE' AND a.starts_at>clock_timestamp() THEN 'NOT_STARTED' ELSE a.status END,
      -- The first jobs are decided with the account, so only a job added to an open account is decided alone.
      'can_be_decided_by_you',a.status='PENDING' AND w.status='ACTIVE' AND medicuria_identity.staff_decision_block(p_cell,p_fac,p_by,COALESCE(a.approver,'SECOND_ADMINISTRATOR'),a.requested_by,a.actor_id) IS NULL,
      'decision_block',CASE WHEN a.status='PENDING' AND w.status='ACTIVE' THEN medicuria_identity.staff_decision_block(p_cell,p_fac,p_by,COALESCE(a.approver,'SECOND_ADMINISTRATOR'),a.requested_by,a.actor_id) END,
      'requested_at',a.created_at,'requested_by_name',medicuria_identity.staff_person_name(p_cell,p_fac,a.requested_by),'decision_note',a.decision_note,
      'requested_by',a.requested_by,'decided_by',a.decided_by) ORDER BY a.created_at,a.profile_code)
     FROM medicuria_identity.staff_assignments a JOIN medicuria_identity.role_profiles r USING(cell_id,facility_id,profile_code)
     WHERE a.cell_id=o.cell_id AND a.facility_id=o.facility_id AND a.actor_id=o.subject_id),'[]'::jsonb),
   'clinical_steps',COALESCE((SELECT jsonb_agg(DISTINCT s) FROM medicuria_identity.staff_assignments a JOIN medicuria_identity.job_access j USING(cell_id,facility_id,profile_code)
     CROSS JOIN LATERAL unnest(j.clinical_steps) s WHERE a.cell_id=o.cell_id AND a.facility_id=o.facility_id AND a.actor_id=o.subject_id
      AND a.status IN('PENDING','ACTIVE') AND a.ends_at>clock_timestamp()),'[]'::jsonb)) AS o
  FROM medicuria_identity.staff_account_people o JOIN medicuria_identity.workforce_accounts w USING(account_id)
  WHERE o.cell_id=p_cell AND o.facility_id=p_fac AND (CASE WHEN p_account IS NULL THEN o.superseded_by IS NULL ELSE o.account_id=p_account END)
   AND (v_all OR o.approver='HUMAN_RESOURCES' OR EXISTS(SELECT 1 FROM medicuria_identity.staff_assignments s WHERE s.cell_id=o.cell_id AND s.facility_id=o.facility_id
     AND s.actor_id=o.subject_id AND s.approver='HUMAN_RESOURCES'))
  ORDER BY o.created_at DESC LIMIT LEAST(GREATEST(p_limit,1),500)) x),'[]'::jsonb);
END $$;

-- INTERNAL: is the account open, and is the person's one grant what their running jobs say now? A job that started or ended since the last
-- change makes the grant be rebuilt here (in the name of the person who approved that job), so no one has to do it by hand.
-- Returns the facility, or NULL: no access.
CREATE OR REPLACE FUNCTION medicuria_identity.staff_access_current(p_cell uuid,p_actor uuid) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE v_fac uuid; v_perms text[]; g medicuria_identity.workforce_grants; v_until timestamptz; v_by uuid; v_id uuid;
BEGIN
 IF p_cell IS NULL OR p_actor IS NULL OR p_cell IS DISTINCT FROM NULLIF(current_setting('medicuria.cell',true),'')::uuid THEN RETURN NULL; END IF;
 SELECT o.facility_id INTO v_fac FROM medicuria_identity.staff_account_people o JOIN medicuria_identity.workforce_accounts w USING(account_id)
  WHERE o.cell_id=p_cell AND o.subject_id=p_actor AND w.status='ACTIVE' AND w.expires_at>clock_timestamp();
 IF v_fac IS NULL THEN RETURN NULL; END IF;
 PERFORM set_config('medicuria.facility',v_fac::text,true);
 v_perms:=medicuria_identity.assignment_permissions(p_cell,v_fac,p_actor);
 SELECT * INTO g FROM medicuria_identity.workforce_grants WHERE cell_id=p_cell AND facility_id=v_fac AND actor_id=p_actor;
 SELECT min(ends_at) INTO v_until FROM medicuria_identity.staff_assignments
  WHERE cell_id=p_cell AND facility_id=v_fac AND actor_id=p_actor AND status='ACTIVE' AND starts_at<=clock_timestamp() AND ends_at>clock_timestamp();
 IF g.actor_id IS NOT NULL AND g.active AND g.permissions=v_perms AND g.valid_until=v_until AND g.source_ref LIKE 'job-assignment:%' THEN RETURN v_fac; END IF;
 IF cardinality(v_perms)=0 AND (g.actor_id IS NULL OR NOT g.active) THEN RETURN NULL; END IF;
 -- Something changed: one caller at a time rebuilds it, and looks again first.
 PERFORM pg_advisory_xact_lock(hashtextextended('m33grant:'||p_cell::text||':'||p_actor::text,0));
 SELECT * INTO g FROM medicuria_identity.workforce_grants WHERE cell_id=p_cell AND facility_id=v_fac AND actor_id=p_actor;
 IF g.actor_id IS NOT NULL AND g.active AND g.permissions=v_perms AND g.valid_until IS NOT DISTINCT FROM v_until AND g.source_ref LIKE 'job-assignment:%' THEN RETURN v_fac; END IF;
 -- A grant that somebody gave by hand (M33-S03) is never replaced from here.
 IF g.actor_id IS NOT NULL AND g.active AND g.source_ref NOT LIKE 'job-assignment:%' THEN RETURN NULL; END IF;
 SELECT assignment_id,decided_by INTO v_id,v_by FROM medicuria_identity.staff_assignments WHERE cell_id=p_cell AND facility_id=v_fac AND actor_id=p_actor
  AND status IN('ACTIVE','ENDED') ORDER BY (status='ACTIVE' AND ends_at>clock_timestamp()) DESC,decided_at DESC LIMIT 1;
 IF v_by IS NULL THEN RETURN NULL; END IF;
 PERFORM medicuria_identity.rebuild_assignment_grant(p_cell,v_fac,p_actor,v_by);
 PERFORM medicuria_identity.append_admin_audit(p_cell,CASE WHEN cardinality(v_perms)=0 THEN 'GRANT_REVOKED' ELSE 'GRANT_APPROVED' END,v_id,v_fac,p_actor,v_by);
 RETURN CASE WHEN cardinality(v_perms)=0 THEN NULL ELSE v_fac END;
END $$;

-- INTERNAL: the person's rights in each service, from their running approved jobs. A permission switched off in the catalog is left out; a
-- permission an administrator removed from the job's profile is left out of the two services that read the grant.
CREATE OR REPLACE FUNCTION medicuria_identity.staff_audience_rights(p_cell uuid,p_fac uuid,p_actor uuid) RETURNS TABLE(audience text,permissions text[])
LANGUAGE sql STABLE AS $$
 WITH held AS (
  SELECT x.audience,x.permissions FROM medicuria_identity.staff_assignments a
   JOIN medicuria_identity.job_access j USING(cell_id,facility_id,profile_code)
   JOIN medicuria_identity.role_profiles r USING(cell_id,facility_id,profile_code)
   JOIN medicuria_identity.job_audience_access x ON x.cell_id=a.cell_id AND x.facility_id=a.facility_id AND x.profile_code=a.profile_code AND (a.department_head OR NOT x.department_head)
   WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=p_actor AND a.status='ACTIVE' AND j.active AND r.active
    AND a.starts_at<=clock_timestamp() AND a.ends_at>clock_timestamp())
 SELECT h.audience::text,COALESCE(array_agg(DISTINCT p ORDER BY p) FILTER (WHERE p IS NOT NULL
   AND EXISTS(SELECT 1 FROM medicuria_identity.permission_catalog c WHERE c.cell_id=p_cell AND c.permission=p AND c.active)
   AND (h.audience !~ '-(operations|clinical)$' OR p=ANY(medicuria_identity.assignment_permissions(p_cell,p_fac,p_actor)))),'{}')
  FROM held h LEFT JOIN LATERAL unnest(h.permissions) p ON true GROUP BY h.audience
$$;

-- For the sign-in issuer (through the identity service, redeem secret): one line in the form of its personas file,
--  menu|name|subject|tenant|facility|cell|audience=permission,...;audience=...|grant revision|end of the access in epoch seconds
-- NULL means no access: unknown person, account not approved, suspended or closed, no approved job running now.
CREATE OR REPLACE FUNCTION medicuria_identity.staff_entitlements(p_cell uuid,p_actor uuid) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_fac uuid:=medicuria_identity.staff_access_current(p_cell,p_actor); g medicuria_identity.workforce_grants; v_name text; v_menu text; v_tenant uuid; v_rights text;
BEGIN
 IF v_fac IS NULL THEN RETURN NULL; END IF;
 SELECT * INTO g FROM medicuria_identity.workforce_grants WHERE cell_id=p_cell AND facility_id=v_fac AND actor_id=p_actor AND active AND valid_until>clock_timestamp();
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT given_name||' '||family_name INTO v_name FROM medicuria_identity.staff_account_people WHERE cell_id=p_cell AND subject_id=p_actor;
 -- The first job given picks the home page.
 SELECT CASE WHEN a.department_head THEN j.head_menu_key ELSE j.menu_key END,j.tenant_id INTO v_menu,v_tenant
  FROM medicuria_identity.staff_assignments a JOIN medicuria_identity.job_access j USING(cell_id,facility_id,profile_code)
  WHERE a.cell_id=p_cell AND a.facility_id=v_fac AND a.actor_id=p_actor AND a.status='ACTIVE' AND j.active
   AND a.starts_at<=clock_timestamp() AND a.ends_at>clock_timestamp() ORDER BY a.created_at,a.profile_code LIMIT 1;
 SELECT string_agg(audience||'='||array_to_string(permissions,','),';' ORDER BY audience) INTO v_rights FROM medicuria_identity.staff_audience_rights(p_cell,v_fac,p_actor);
 IF v_menu IS NULL OR v_tenant IS NULL OR v_rights IS NULL OR v_name IS NULL THEN RETURN NULL; END IF;
 RETURN concat_ws('|',v_menu,v_name,p_actor,v_tenant,v_fac,p_cell,v_rights,g.grant_revision,floor(extract(epoch FROM g.valid_until))::bigint);
END $$;

-- For clinical-core, read at every request as the existing grant feed reader: no row means no access.
CREATE OR REPLACE FUNCTION medicuria_identity.staff_clinical_rights(p_cell uuid,p_tenant uuid,p_fac uuid,p_actor uuid)
RETURNS TABLE(permissions text[],patient_scope boolean) LANGUAGE plpgsql AS $$
BEGIN
 IF medicuria_identity.staff_access_current(p_cell,p_actor) IS DISTINCT FROM p_fac OR p_fac IS NULL THEN RETURN; END IF;
 RETURN QUERY SELECT r.permissions,EXISTS(SELECT 1 FROM medicuria_identity.staff_assignments a JOIN medicuria_identity.job_access j USING(cell_id,facility_id,profile_code)
    WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=p_actor AND a.status='ACTIVE' AND j.active AND j.patient_scope AND j.tenant_id=p_tenant
     AND a.starts_at<=clock_timestamp() AND a.ends_at>clock_timestamp())
  FROM medicuria_identity.staff_audience_rights(p_cell,p_fac,p_actor) r
  WHERE r.audience ~ '-clinical$' AND cardinality(r.permissions)>0
   AND EXISTS(SELECT 1 FROM medicuria_identity.job_access j WHERE j.cell_id=p_cell AND j.facility_id=p_fac AND j.tenant_id=p_tenant);
END $$;

DO $f$
DECLARE s text; v_role text;
BEGIN
 FOREACH s IN ARRAY ARRAY[
  'staff_account_people_guard()|','staff_id_text(text,integer)|','no_end()|',
  'staff_command_done(uuid,uuid,uuid,text,uuid,text,text,uuid,jsonb)|','staff_command_lock(uuid,uuid)|','staff_command_same(uuid,uuid,uuid)|',
  'install_job_access(uuid,uuid,uuid,jsonb,text,text)|','staff_job_known(uuid,uuid,text)|','staff_account_grant_follow()|','staff_grant_needs_open_account()|',
  'staff_access_current(uuid,uuid)|','staff_audience_rights(uuid,uuid,uuid)|',
  'staff_jobs(uuid,uuid,uuid)|medicuria_identity_m33_screens_runtime',
  'create_staff_account(uuid,uuid,uuid,uuid,text,text,text,boolean,text,integer,uuid,jsonb,timestamptz,timestamptz,text,text)|medicuria_identity_m33_screens_runtime',
  'decide_staff_account(uuid,uuid,uuid,uuid,uuid,boolean,text)|medicuria_identity_m33_screens_runtime',
  'propose_staff_job(uuid,uuid,uuid,uuid,uuid,text,uuid,boolean,timestamptz,timestamptz,text,text)|medicuria_identity_m33_screens_runtime',
  'decide_staff_job(uuid,uuid,uuid,uuid,uuid,boolean,text)|medicuria_identity_m33_screens_runtime',
  'end_staff_job(uuid,uuid,uuid,uuid,uuid,text)|medicuria_identity_m33_screens_runtime',
  'staff_account_for_password(uuid,uuid,uuid,uuid)|medicuria_identity_m33_screens_runtime',
  'staff_accounts(uuid,uuid,uuid,uuid,integer)|medicuria_identity_m33_screens_runtime',
  'staff_entitlements(uuid,uuid)|medicuria_identity_m33_screens_runtime',
  'staff_clinical_rights(uuid,uuid,uuid,uuid)|medicuria_identity_grant_feed_reader'] LOOP
  v_role:=split_part(s,'|',2); s:=split_part(s,'|',1);
  EXECUTE 'REVOKE ALL ON FUNCTION medicuria_identity.'||s||' FROM PUBLIC';
  IF v_role<>'' THEN
   EXECUTE 'ALTER FUNCTION medicuria_identity.'||s||' SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity,pg_temp';
   EXECUTE format('GRANT EXECUTE ON FUNCTION medicuria_identity.%s TO %I',s,v_role);
  END IF;
 END LOOP;
END $f$;
COMMIT;
