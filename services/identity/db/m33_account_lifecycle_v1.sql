-- MEDICURIA M33 account and role lifecycle (drawing 15: Staff accounts Suspend / Reactivate / Change job or department / Close account,
-- Roles and permissions New role / Approve / Refuse / Propose a change / Retire). ADDITIVE. Apply after m33_screens_v1.sql, as the owner.
-- Called by the identity deployable (services/staff-signin, StaffAdminController) with SET LOCAL ROLE medicuria_identity_m33_screens_runtime.
--
-- Rules (not settings, AGENTS 5): nobody acts on their own account or approves their own proposal; every change writes the hash-chained
-- m33_screens_audit and an m33_outbox row in the same transaction; nothing is deleted (accounts are SUSPENDED or CLOSED, roles RETIRED).
-- Suspending and closing only take access away, so they apply at once (one authorised person). Reactivating and changing a job or
-- department give access, so they are proposed by one person and applied only when a second person approves.
-- Idempotent: every call carries the caller's command id; the same command replays its first answer.
BEGIN;

ALTER TABLE medicuria_identity.workforce_accounts DROP CONSTRAINT IF EXISTS workforce_accounts_status_check;
ALTER TABLE medicuria_identity.workforce_accounts ADD CONSTRAINT workforce_accounts_status_check
 CHECK(status IN('PENDING_VERIFICATION','ACTIVE','REJECTED','SUSPENDED','CLOSED'));

ALTER TABLE medicuria_identity.m33_screens_audit DROP CONSTRAINT IF EXISTS m33_screens_audit_kind_check;
ALTER TABLE medicuria_identity.m33_screens_audit ADD CONSTRAINT m33_screens_audit_kind_check CHECK(kind IN('ACCOUNT_SUBMITTED','ACCOUNT_VERIFIED','ACCOUNT_REJECTED',
 'PRIVILEGE_REQUESTED','PRIVILEGE_APPROVED','PRIVILEGE_REJECTED','PRIVILEGE_WITHDRAWN','SESSION_REVOKED',
 'ACCOUNT_SUSPENDED','ACCOUNT_CLOSED','ACCOUNT_CHANGE_PROPOSED','ACCOUNT_CHANGE_APPLIED','ACCOUNT_CHANGE_REJECTED',
 'ROLE_PROPOSED','ROLE_APPROVED','ROLE_REJECTED','ROLE_RETIRED'));

CREATE TABLE IF NOT EXISTS medicuria_identity.m33_account_changes(
 change_id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 account_id uuid NOT NULL REFERENCES medicuria_identity.workforce_accounts(account_id),
 kind varchar(12) NOT NULL CHECK(kind IN('SUSPEND','CLOSE','REACTIVATE','CHANGE_JOB')),
 roles text[], organization varchar(120),
 reason varchar(500) NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 5 AND 500),
 status varchar(10) NOT NULL CHECK(status IN('PROPOSED','APPLIED','REJECTED')),
 proposed_by uuid NOT NULL, proposed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 decided_by uuid, decided_at timestamptz, decision_note varchar(500),
 CHECK(kind<>'CHANGE_JOB' OR (roles IS NOT NULL OR organization IS NOT NULL)),
 CHECK((status='PROPOSED')=(decided_at IS NULL)),
 CHECK(decided_by IS NULL OR decided_by<>proposed_by),
 CHECK(kind IN('REACTIVATE','CHANGE_JOB') OR status='APPLIED'));
CREATE UNIQUE INDEX IF NOT EXISTS m33_account_change_one_open ON medicuria_identity.m33_account_changes(account_id) WHERE status='PROPOSED';

CREATE TABLE IF NOT EXISTS medicuria_identity.m33_role_definitions(
 definition_id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 role_code varchar(64) NOT NULL CHECK(role_code ~ '^[a-z][a-z0-9_.:-]{1,63}$'),
 version integer NOT NULL CHECK(version>=1),
 name varchar(120) NOT NULL CHECK(btrim(name)<>''),
 permissions_text varchar(2000) NOT NULL CHECK(btrim(permissions_text)<>''),
 scope varchar(40) NOT NULL CHECK(btrim(scope)<>''),
 limits_text varchar(2000),
 reason varchar(500),
 status varchar(10) NOT NULL DEFAULT 'SUBMITTED' CHECK(status IN('SUBMITTED','ACTIVE','REJECTED','SUPERSEDED','RETIRED')),
 proposed_by uuid NOT NULL, proposed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 decided_by uuid, decided_at timestamptz, decision_note varchar(500),
 retired_by uuid, retired_at timestamptz, retire_reason varchar(500),
 UNIQUE(cell_id,role_code,version),
 CHECK(decided_by IS NULL OR decided_by<>proposed_by),
 CHECK((status='SUBMITTED')=(decided_by IS NULL)),
 CHECK((status='RETIRED')=(retired_at IS NOT NULL)));
CREATE UNIQUE INDEX IF NOT EXISTS m33_role_one_active ON medicuria_identity.m33_role_definitions(cell_id,role_code) WHERE status='ACTIVE';
CREATE UNIQUE INDEX IF NOT EXISTS m33_role_one_open ON medicuria_identity.m33_role_definitions(cell_id,role_code) WHERE status='SUBMITTED';

-- Durable hand-off for other services (for example sign-in refusing a suspended account): written in the transaction of the change.
CREATE TABLE IF NOT EXISTS medicuria_identity.m33_outbox(
 event_id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 event_type varchar(40) NOT NULL, subject_ref uuid NOT NULL, payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(), published_at timestamptz);

-- Replay table for command ids: the first answer of each command.
CREATE TABLE IF NOT EXISTS medicuria_identity.m33_commands(
 cell_id uuid NOT NULL, command_id uuid NOT NULL, operation varchar(40) NOT NULL, target uuid NOT NULL, result text NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(), PRIMARY KEY(cell_id,command_id));

CREATE OR REPLACE FUNCTION medicuria_identity.m33_lifecycle_immutable() RETURNS trigger LANGUAGE plpgsql
AS $$ BEGIN RAISE EXCEPTION 'M33_EVIDENCE_IMMUTABLE' USING ERRCODE='42501'; END $$;
DROP TRIGGER IF EXISTS m33_commands_no_change ON medicuria_identity.m33_commands;
CREATE TRIGGER m33_commands_no_change BEFORE UPDATE OR DELETE ON medicuria_identity.m33_commands FOR EACH ROW EXECUTE FUNCTION medicuria_identity.m33_lifecycle_immutable();
DROP TRIGGER IF EXISTS m33_changes_no_delete ON medicuria_identity.m33_account_changes;
CREATE TRIGGER m33_changes_no_delete BEFORE DELETE ON medicuria_identity.m33_account_changes FOR EACH ROW EXECUTE FUNCTION medicuria_identity.m33_lifecycle_immutable();
DROP TRIGGER IF EXISTS m33_roles_no_delete ON medicuria_identity.m33_role_definitions;
CREATE TRIGGER m33_roles_no_delete BEFORE DELETE ON medicuria_identity.m33_role_definitions FOR EACH ROW EXECUTE FUNCTION medicuria_identity.m33_lifecycle_immutable();
DROP TRIGGER IF EXISTS m33_accounts_no_delete ON medicuria_identity.workforce_accounts;
CREATE TRIGGER m33_accounts_no_delete BEFORE DELETE ON medicuria_identity.workforce_accounts FOR EACH ROW EXECUTE FUNCTION medicuria_identity.m33_lifecycle_immutable();

CREATE OR REPLACE FUNCTION medicuria_identity.m33_replay(p_cell uuid,p_cmd uuid,p_op text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE r medicuria_identity.m33_commands;
BEGIN
 IF p_cmd IS NULL THEN RAISE EXCEPTION 'COMMAND_ID_REQUIRED' USING ERRCODE='22023'; END IF;
 SELECT * INTO r FROM medicuria_identity.m33_commands WHERE cell_id=p_cell AND command_id=p_cmd;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF r.operation<>p_op THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23505'; END IF;
 RETURN r.result;
END $$;
CREATE OR REPLACE FUNCTION medicuria_identity.m33_done(p_cell uuid,p_fac uuid,p_cmd uuid,p_op text,p_target uuid,p_result text,
 p_kind text,p_subject uuid,p_actor uuid,p_payload jsonb) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO medicuria_identity.m33_commands(cell_id,command_id,operation,target,result) VALUES(p_cell,p_cmd,p_op,p_target,p_result);
 PERFORM medicuria_identity.m33s_audit(p_cell,p_kind,p_fac,p_subject,p_actor);
 INSERT INTO medicuria_identity.m33_outbox(event_id,cell_id,facility_id,event_type,subject_ref,payload)
  VALUES(gen_random_uuid(),p_cell,p_fac,p_kind,p_subject,p_payload||jsonb_build_object('actor',p_actor));
 RETURN p_result;
END $$;

-- Maker step for an account. SUSPEND and CLOSE apply now; REACTIVATE and CHANGE_JOB wait for a second person. Returns the change status.
CREATE OR REPLACE FUNCTION medicuria_identity.m33_change_account(p_cmd uuid,p_cell uuid,p_fac uuid,p_account uuid,p_kind text,
 p_roles text[],p_org text,p_reason text,p_by uuid) RETURNS text LANGUAGE plpgsql AS $$
DECLARE a medicuria_identity.workforce_accounts; prev text; v_status text; v_new text;
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 prev:=medicuria_identity.m33_replay(p_cell,p_cmd,'ACCOUNT_CHANGE');
 IF prev IS NOT NULL THEN RETURN prev; END IF;
 PERFORM medicuria_identity.m33s_authority(p_cell,p_fac,p_by,'ONBOARD');
 IF p_kind NOT IN('SUSPEND','CLOSE','REACTIVATE','CHANGE_JOB') THEN RAISE EXCEPTION 'INVALID_REQUEST' USING ERRCODE='22023'; END IF;
 IF p_reason IS NULL OR char_length(btrim(p_reason))<5 THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE='22023'; END IF;
 SELECT * INTO a FROM medicuria_identity.workforce_accounts WHERE account_id=p_account AND cell_id=p_cell AND facility_id=p_fac FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'ACCOUNT_NOT_FOUND' USING ERRCODE='P0002'; END IF;
 IF p_by=a.subject_id THEN RAISE EXCEPTION 'SELF_CHANGE_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF (p_kind='SUSPEND' AND a.status<>'ACTIVE') OR (p_kind='CLOSE' AND a.status NOT IN('ACTIVE','SUSPENDED'))
  OR (p_kind='REACTIVATE' AND a.status<>'SUSPENDED') OR (p_kind='CHANGE_JOB' AND a.status<>'ACTIVE') THEN
  RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='55000'; END IF;
 IF p_kind='CHANGE_JOB' THEN
  IF p_roles IS NULL AND (p_org IS NULL OR btrim(p_org)='') THEN RAISE EXCEPTION 'INVALID_REQUEST' USING ERRCODE='22023'; END IF;
  IF EXISTS(SELECT 1 FROM unnest(COALESCE(p_roles,'{}')) r WHERE r IS NULL OR NOT EXISTS(
    SELECT 1 FROM medicuria_identity.m33_role_catalog c WHERE c.cell_id=p_cell AND c.role_code=r)
    OR EXISTS(SELECT 1 FROM medicuria_identity.m33_role_definitions d WHERE d.cell_id=p_cell AND d.role_code=r AND d.status='RETIRED')
     AND NOT EXISTS(SELECT 1 FROM medicuria_identity.m33_role_definitions d WHERE d.cell_id=p_cell AND d.role_code=r AND d.status='ACTIVE')) THEN
   RAISE EXCEPTION 'UNKNOWN_ROLE' USING ERRCODE='23514'; END IF;
 END IF;
 v_status:=CASE WHEN p_kind IN('SUSPEND','CLOSE') THEN 'APPLIED' ELSE 'PROPOSED' END;
 INSERT INTO medicuria_identity.m33_account_changes(change_id,cell_id,facility_id,account_id,kind,roles,organization,reason,status,proposed_by,decided_by,decided_at)
  VALUES(p_cmd,p_cell,p_fac,p_account,p_kind,p_roles,NULLIF(btrim(p_org),''),btrim(p_reason),v_status,p_by,NULL,
   CASE WHEN v_status='APPLIED' THEN clock_timestamp() END);
 IF v_status='APPLIED' THEN
  v_new:=CASE p_kind WHEN 'SUSPEND' THEN 'SUSPENDED' ELSE 'CLOSED' END;
  UPDATE medicuria_identity.workforce_accounts SET status=v_new WHERE account_id=p_account;
  RETURN medicuria_identity.m33_done(p_cell,p_fac,p_cmd,'ACCOUNT_CHANGE',p_account,'APPLIED',
   CASE p_kind WHEN 'SUSPEND' THEN 'ACCOUNT_SUSPENDED' ELSE 'ACCOUNT_CLOSED' END,p_account,p_by,
   jsonb_build_object('accountId',p_account,'subjectId',a.subject_id,'status',v_new,'changeId',p_cmd));
 END IF;
 RETURN medicuria_identity.m33_done(p_cell,p_fac,p_cmd,'ACCOUNT_CHANGE',p_account,'PROPOSED','ACCOUNT_CHANGE_PROPOSED',p_account,p_by,
  jsonb_build_object('accountId',p_account,'kind',p_kind,'changeId',p_cmd));
END $$;

-- Checker step: a second person, never the proposer and never the account holder.
CREATE OR REPLACE FUNCTION medicuria_identity.m33_decide_account_change(p_cmd uuid,p_cell uuid,p_fac uuid,p_change uuid,p_by uuid,
 p_approve boolean,p_note text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE ch medicuria_identity.m33_account_changes; a medicuria_identity.workforce_accounts; prev text; v text;
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 prev:=medicuria_identity.m33_replay(p_cell,p_cmd,'ACCOUNT_DECISION');
 IF prev IS NOT NULL THEN RETURN prev; END IF;
 PERFORM medicuria_identity.m33s_authority(p_cell,p_fac,p_by,'VERIFY');
 SELECT * INTO ch FROM medicuria_identity.m33_account_changes WHERE change_id=p_change AND cell_id=p_cell AND facility_id=p_fac FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'ACCOUNT_NOT_FOUND' USING ERRCODE='P0002'; END IF;
 IF ch.status<>'PROPOSED' THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='55000'; END IF;
 SELECT * INTO a FROM medicuria_identity.workforce_accounts WHERE account_id=ch.account_id FOR UPDATE;
 IF p_by=ch.proposed_by OR p_by=a.subject_id THEN RAISE EXCEPTION 'MAKER_CHECKER_VIOLATION' USING ERRCODE='42501'; END IF;
 IF NOT p_approve AND (p_note IS NULL OR char_length(btrim(p_note))<5) THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE='22023'; END IF;
 v:=CASE WHEN p_approve THEN 'APPLIED' ELSE 'REJECTED' END;
 UPDATE medicuria_identity.m33_account_changes SET status=v,decided_by=p_by,decided_at=clock_timestamp(),decision_note=NULLIF(btrim(p_note),'')
  WHERE change_id=p_change;
 IF p_approve THEN
  IF (ch.kind='REACTIVATE' AND a.status<>'SUSPENDED') OR (ch.kind='CHANGE_JOB' AND a.status<>'ACTIVE') THEN
   RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='55000'; END IF;
  IF ch.kind='REACTIVATE' THEN UPDATE medicuria_identity.workforce_accounts SET status='ACTIVE' WHERE account_id=a.account_id;
  ELSE UPDATE medicuria_identity.workforce_accounts SET roles=COALESCE(ch.roles,roles),organization=COALESCE(ch.organization,organization) WHERE account_id=a.account_id;
  END IF;
 END IF;
 RETURN medicuria_identity.m33_done(p_cell,p_fac,p_cmd,'ACCOUNT_DECISION',p_change,v,
  CASE WHEN p_approve THEN 'ACCOUNT_CHANGE_APPLIED' ELSE 'ACCOUNT_CHANGE_REJECTED' END,a.account_id,p_by,
  jsonb_build_object('accountId',a.account_id,'subjectId',a.subject_id,'kind',ch.kind,'changeId',p_change,'result',v));
END $$;

-- Roles: a proposal (new role or a change = next version) by one person; approval by a second person puts it in the role catalog.
CREATE OR REPLACE FUNCTION medicuria_identity.m33_propose_role(p_cmd uuid,p_cell uuid,p_fac uuid,p_code text,p_name text,p_perms text,
 p_scope text,p_limits text,p_reason text,p_by uuid) RETURNS text LANGUAGE plpgsql AS $$
DECLARE prev text; v int;
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 prev:=medicuria_identity.m33_replay(p_cell,p_cmd,'ROLE_PROPOSE');
 IF prev IS NOT NULL THEN RETURN prev; END IF;
 PERFORM medicuria_identity.m33s_authority(p_cell,p_fac,p_by,'ONBOARD');
 IF p_code IS NULL OR p_code !~ '^[a-z][a-z0-9_.:-]{1,63}$' OR p_name IS NULL OR btrim(p_name)='' OR p_perms IS NULL OR btrim(p_perms)=''
  OR p_scope IS NULL OR btrim(p_scope)='' THEN RAISE EXCEPTION 'INVALID_REQUEST' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('m33role:'||p_cell::text||':'||p_code,0));
 SELECT COALESCE(max(version),0)+1 INTO v FROM medicuria_identity.m33_role_definitions WHERE cell_id=p_cell AND role_code=p_code;
 INSERT INTO medicuria_identity.m33_role_definitions(definition_id,cell_id,facility_id,role_code,version,name,permissions_text,scope,limits_text,reason,proposed_by)
  VALUES(p_cmd,p_cell,p_fac,p_code,v,btrim(p_name),btrim(p_perms),btrim(p_scope),NULLIF(btrim(p_limits),''),NULLIF(btrim(p_reason),''),p_by);
 RETURN medicuria_identity.m33_done(p_cell,p_fac,p_cmd,'ROLE_PROPOSE',p_cmd,'SUBMITTED','ROLE_PROPOSED',p_cmd,p_by,
  jsonb_build_object('roleCode',p_code,'version',v));
END $$;
CREATE OR REPLACE FUNCTION medicuria_identity.m33_decide_role(p_cmd uuid,p_cell uuid,p_fac uuid,p_def uuid,p_by uuid,p_approve boolean,p_note text)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE d medicuria_identity.m33_role_definitions; prev text; v text;
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 prev:=medicuria_identity.m33_replay(p_cell,p_cmd,'ROLE_DECISION');
 IF prev IS NOT NULL THEN RETURN prev; END IF;
 PERFORM medicuria_identity.m33s_authority(p_cell,p_fac,p_by,'VERIFY');
 SELECT * INTO d FROM medicuria_identity.m33_role_definitions WHERE definition_id=p_def AND cell_id=p_cell FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'ACCOUNT_NOT_FOUND' USING ERRCODE='P0002'; END IF;
 IF d.status<>'SUBMITTED' THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='55000'; END IF;
 IF p_by=d.proposed_by THEN RAISE EXCEPTION 'MAKER_CHECKER_VIOLATION' USING ERRCODE='42501'; END IF;
 IF NOT p_approve AND (p_note IS NULL OR char_length(btrim(p_note))<5) THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE='22023'; END IF;
 v:=CASE WHEN p_approve THEN 'ACTIVE' ELSE 'REJECTED' END;
 IF p_approve THEN
  UPDATE medicuria_identity.m33_role_definitions SET status='SUPERSEDED' WHERE cell_id=p_cell AND role_code=d.role_code AND status='ACTIVE';
  INSERT INTO medicuria_identity.m33_role_catalog(cell_id,role_code) VALUES(p_cell,d.role_code) ON CONFLICT DO NOTHING;
 END IF;
 UPDATE medicuria_identity.m33_role_definitions SET status=v,decided_by=p_by,decided_at=clock_timestamp(),decision_note=NULLIF(btrim(p_note),'')
  WHERE definition_id=p_def;
 RETURN medicuria_identity.m33_done(p_cell,p_fac,p_cmd,'ROLE_DECISION',p_def,v,CASE WHEN p_approve THEN 'ROLE_APPROVED' ELSE 'ROLE_REJECTED' END,
  p_def,p_by,jsonb_build_object('roleCode',d.role_code,'version',d.version,'result',v));
END $$;
-- Retire: status only, never deleted; accounts that hold the role keep it until changed, but no new account or job change may use it.
CREATE OR REPLACE FUNCTION medicuria_identity.m33_retire_role(p_cmd uuid,p_cell uuid,p_fac uuid,p_def uuid,p_by uuid,p_reason text)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE d medicuria_identity.m33_role_definitions; prev text;
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 prev:=medicuria_identity.m33_replay(p_cell,p_cmd,'ROLE_RETIRE');
 IF prev IS NOT NULL THEN RETURN prev; END IF;
 PERFORM medicuria_identity.m33s_authority(p_cell,p_fac,p_by,'VERIFY');
 IF p_reason IS NULL OR char_length(btrim(p_reason))<5 THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE='22023'; END IF;
 SELECT * INTO d FROM medicuria_identity.m33_role_definitions WHERE definition_id=p_def AND cell_id=p_cell FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'ACCOUNT_NOT_FOUND' USING ERRCODE='P0002'; END IF;
 IF d.status<>'ACTIVE' THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='55000'; END IF;
 UPDATE medicuria_identity.m33_role_definitions SET status='RETIRED',retired_by=p_by,retired_at=clock_timestamp(),retire_reason=btrim(p_reason) WHERE definition_id=p_def;
 RETURN medicuria_identity.m33_done(p_cell,p_fac,p_cmd,'ROLE_RETIRE',p_def,'RETIRED','ROLE_RETIRED',p_def,p_by,
  jsonb_build_object('roleCode',d.role_code,'version',d.version));
END $$;

DO $policy$
DECLARE tab text;
BEGIN
 FOREACH tab IN ARRAY ARRAY['m33_account_changes','m33_role_definitions','m33_outbox','m33_commands'] LOOP
  EXECUTE format('REVOKE ALL ON medicuria_identity.%I FROM PUBLIC',tab);
  EXECUTE format('GRANT SELECT ON medicuria_identity.%I TO medicuria_identity_m33_screens_runtime',tab);
  EXECUTE format('ALTER TABLE medicuria_identity.%I ENABLE ROW LEVEL SECURITY',tab);
  EXECUTE format('ALTER TABLE medicuria_identity.%I FORCE ROW LEVEL SECURITY',tab);
  EXECUTE format('DROP POLICY IF EXISTS m33s_cell_scope ON medicuria_identity.%I',tab);
  EXECUTE format('CREATE POLICY m33s_cell_scope ON medicuria_identity.%I USING(cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid) WITH CHECK(cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid)',tab);
 END LOOP;
END $policy$;
DO $fn$
DECLARE sig text;
BEGIN
 FOREACH sig IN ARRAY ARRAY[
  'm33_change_account(uuid,uuid,uuid,uuid,text,text[],text,text,uuid)',
  'm33_decide_account_change(uuid,uuid,uuid,uuid,uuid,boolean,text)',
  'm33_propose_role(uuid,uuid,uuid,text,text,text,text,text,text,uuid)',
  'm33_decide_role(uuid,uuid,uuid,uuid,uuid,boolean,text)',
  'm33_retire_role(uuid,uuid,uuid,uuid,uuid,text)',
  'm33_replay(uuid,uuid,text)',
  'm33_done(uuid,uuid,uuid,text,uuid,text,text,uuid,uuid,jsonb)']
 LOOP
  EXECUTE format('ALTER FUNCTION medicuria_identity.%s SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity',sig);
  EXECUTE format('REVOKE ALL ON FUNCTION medicuria_identity.%s FROM PUBLIC',sig);
  IF sig NOT LIKE 'm33_replay%' AND sig NOT LIKE 'm33_done%' THEN
   EXECUTE format('GRANT EXECUTE ON FUNCTION medicuria_identity.%s TO medicuria_identity_m33_screens_runtime',sig); END IF;
 END LOOP;
END $fn$;
COMMIT;
