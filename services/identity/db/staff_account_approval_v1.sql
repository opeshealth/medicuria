-- MEDICURIA M33 additive: who approves a staff account, and how the two people hear of it (owner decision, December 2026: "Administrator adds
-- and human resources get a notification to approve"). Apply after staff_onboarding_v1.sql, as the same non-superuser owner role. Safe to
-- apply again. It names nobody: the installation fills staff_request_people for the accounts it creates itself.
--
-- 1. Who approves is a hospital setting (m33.staff.accountApprover, kept by the sign-in service). Its value is stamped on every request
--    (staff_account_people.approver, staff_assignments.approver), so a later change of the setting does not touch what already waits, and the
--    triggers below refuse every other person whichever function is used, the older screens included.
--      HUMAN_RESOURCES        a person who holds permission m33:staff_account_approve through a running approved job (JOB_HR_OFFICER), or an
--                             installed job account with that right. It gives nothing else: no m33_authorities or admin_authorities row.
--      SECOND_ADMINISTRATOR   the rule before this file: VERIFY and APPROVE.
--    Never a setting: nobody approves what they prepared, nor their own account or job.
-- 2. staff_notices holds the messages about a request, written in the transaction of the request or decision beside its m33_outbox row, one per
--    event and person. The sign-in service hands them to the notification service (M37) and tries again until it answers. The waiting list
--    never depends on them: it reads the requests.
BEGIN;
DO $g$ BEGIN
 IF to_regclass('medicuria_identity.staff_account_people') IS NULL THEN RAISE EXCEPTION 'apply staff_onboarding_v1.sql first'; END IF;
END $g$;

-- Requests made before this file keep the rule they were made under.
ALTER TABLE medicuria_identity.staff_account_people ADD COLUMN IF NOT EXISTS approver varchar(24) NOT NULL DEFAULT 'SECOND_ADMINISTRATOR'
 CHECK(approver IN('HUMAN_RESOURCES','SECOND_ADMINISTRATOR'));
-- NULL: a job given on the older access screens, decided by their own rule.
ALTER TABLE medicuria_identity.staff_assignments ADD COLUMN IF NOT EXISTS approver varchar(24) CHECK(approver IN('HUMAN_RESOURCES','SECOND_ADMINISTRATOR'));
ALTER TABLE medicuria_identity.staff_assignments ADD COLUMN IF NOT EXISTS decision_note varchar(500);

-- INSTALLATION ONLY (no runtime role writes it): the job accounts a stack is installed with have no staff account, so their name and, for the
-- HR ones, the right to approve are written here. Real staff need no row.
CREATE TABLE IF NOT EXISTS medicuria_identity.staff_request_people(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, person_id uuid NOT NULL,
 display_name varchar(240) NOT NULL CHECK(btrim(display_name)<>'' AND display_name !~ '[[:cntrl:]|]'),
 approves_staff_accounts boolean NOT NULL DEFAULT false,
 active boolean NOT NULL DEFAULT true, valid_until timestamptz NOT NULL,
 PRIMARY KEY(cell_id,facility_id,person_id));

CREATE TABLE IF NOT EXISTS medicuria_identity.staff_notices(
 notice_id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_id uuid NOT NULL REFERENCES medicuria_identity.m33_outbox(event_id),
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, account_id uuid NOT NULL REFERENCES medicuria_identity.staff_account_people(account_id),
 kind varchar(8) NOT NULL CHECK(kind IN('REQUEST','DECISION')),
 recipient uuid NOT NULL, sender uuid NOT NULL,
 -- What the message says: {approver,request,outcome,person,sender,department,jobs:[{en,fr,head}],reason}. No secret and nothing about a patient.
 facts jsonb NOT NULL CHECK(jsonb_typeof(facts)='object'),
 -- The message it went out in. Requests of one person waiting together go out as one message, so 129 requests do not make 129 messages.
 message_id uuid,
 -- NOT_NEEDED: decided before the message was sent. FAILED: M37 refused it for good; the request is still in the waiting list.
 status varchar(10) NOT NULL DEFAULT 'PENDING' CHECK(status IN('PENDING','DELIVERED','NOT_NEEDED','FAILED')),
 attempts integer NOT NULL DEFAULT 0, next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp(), last_error varchar(120),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), delivered_at timestamptz,
 UNIQUE(event_id,recipient));
CREATE INDEX IF NOT EXISTS staff_notices_waiting ON medicuria_identity.staff_notices(cell_id,next_attempt_at) WHERE status='PENDING';
CREATE INDEX IF NOT EXISTS staff_notices_message ON medicuria_identity.staff_notices(message_id);
CREATE INDEX IF NOT EXISTS staff_notices_account ON medicuria_identity.staff_notices(account_id);

DO $policy$
DECLARE tab text;
BEGIN
 FOREACH tab IN ARRAY ARRAY['staff_request_people','staff_notices'] LOOP
  EXECUTE format('REVOKE ALL ON medicuria_identity.%I FROM PUBLIC',tab);
  EXECUTE format('ALTER TABLE medicuria_identity.%I ENABLE ROW LEVEL SECURITY',tab);
  EXECUTE format('ALTER TABLE medicuria_identity.%I FORCE ROW LEVEL SECURITY',tab);
  EXECUTE format('DROP POLICY IF EXISTS m33_cell_scope ON medicuria_identity.%I',tab);
  EXECUTE format('CREATE POLICY m33_cell_scope ON medicuria_identity.%I USING(cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid) WITH CHECK(cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid)',tab);
 END LOOP;
END $policy$;

-- May this person decide requests stamped p_kind? A suspended or closed account may not.
CREATE OR REPLACE FUNCTION medicuria_identity.staff_may_approve(p_cell uuid,p_fac uuid,p_who uuid,p_kind text) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT COALESCE(CASE p_kind
  WHEN 'HUMAN_RESOURCES' THEN
   EXISTS(SELECT 1 FROM medicuria_identity.staff_request_people q WHERE q.cell_id=p_cell AND q.facility_id=p_fac AND q.person_id=p_who
     AND q.approves_staff_accounts AND q.active AND q.valid_until>clock_timestamp())
   OR ('m33:staff_account_approve'=ANY(medicuria_identity.assignment_permissions(p_cell,p_fac,p_who))
    AND NOT EXISTS(SELECT 1 FROM medicuria_identity.workforce_accounts w WHERE w.cell_id=p_cell AND w.facility_id=p_fac AND w.subject_id=p_who
      AND (w.status<>'ACTIVE' OR w.expires_at<=clock_timestamp())))
  WHEN 'SECOND_ADMINISTRATOR' THEN
   EXISTS(SELECT 1 FROM medicuria_identity.m33_authorities m WHERE m.cell_id=p_cell AND m.facility_id=p_fac AND m.admin_id=p_who
     AND m.active AND m.can_verify AND m.valid_until>clock_timestamp())
   AND EXISTS(SELECT 1 FROM medicuria_identity.admin_authorities g WHERE g.cell_id=p_cell AND g.facility_id=p_fac AND g.admin_id=p_who
     AND g.active AND g.can_approve AND g.valid_until>clock_timestamp())
  END,false)
$$;

-- Everybody who may decide such a request now, except the two people who never may.
CREATE OR REPLACE FUNCTION medicuria_identity.staff_approvers(p_cell uuid,p_fac uuid,p_kind text,p_not uuid[]) RETURNS SETOF uuid LANGUAGE sql STABLE AS $$
 SELECT c.id FROM (
   SELECT q.person_id AS id FROM medicuria_identity.staff_request_people q WHERE q.cell_id=p_cell AND q.facility_id=p_fac AND q.approves_staff_accounts
   UNION SELECT a.actor_id FROM medicuria_identity.staff_assignments a WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.status='ACTIVE'
   UNION SELECT m.admin_id FROM medicuria_identity.m33_authorities m WHERE m.cell_id=p_cell AND m.facility_id=p_fac AND m.can_verify) c
 WHERE c.id<>ALL(p_not) AND medicuria_identity.staff_may_approve(p_cell,p_fac,c.id,p_kind)
$$;

-- A name for a message or a list: the staff account's, else the installed account's, else NULL (the screen then says "name not known").
CREATE OR REPLACE FUNCTION medicuria_identity.staff_person_name(p_cell uuid,p_fac uuid,p_who uuid) RETURNS text LANGUAGE sql STABLE AS $$
 SELECT COALESCE((SELECT given_name||' '||family_name FROM medicuria_identity.staff_account_people WHERE cell_id=p_cell AND subject_id=p_who),
  (SELECT display_name FROM medicuria_identity.staff_request_people WHERE cell_id=p_cell AND facility_id=p_fac AND person_id=p_who))
$$;

-- Why this person cannot decide a waiting request; NULL when they can.
CREATE OR REPLACE FUNCTION medicuria_identity.staff_decision_block(p_cell uuid,p_fac uuid,p_who uuid,p_kind text,p_maker uuid,p_subject uuid) RETURNS text
LANGUAGE sql STABLE AS $$
 SELECT CASE WHEN p_maker=p_who THEN 'YOU_PREPARED_IT' WHEN p_subject=p_who THEN 'IT_IS_YOURS'
  WHEN medicuria_identity.staff_may_approve(p_cell,p_fac,p_who,p_kind) THEN NULL
  WHEN p_kind='HUMAN_RESOURCES' THEN 'HUMAN_RESOURCES_DECIDES' ELSE 'SECOND_ADMINISTRATOR_DECIDES' END
$$;
CREATE OR REPLACE FUNCTION medicuria_identity.staff_decision_allowed(p_cell uuid,p_fac uuid,p_who uuid,p_kind text,p_maker uuid,p_subject uuid) RETURNS void
LANGUAGE plpgsql STABLE AS $$
DECLARE v text:=medicuria_identity.staff_decision_block(p_cell,p_fac,p_who,p_kind,p_maker,p_subject);
BEGIN
 IF v IN('YOU_PREPARED_IT','IT_IS_YOURS') THEN RAISE EXCEPTION 'MAKER_CHECKER_VIOLATION' USING ERRCODE='42501'; END IF;
 IF v IS NOT NULL THEN RAISE EXCEPTION 'APPROVER_DENIED:%',p_kind USING ERRCODE='42501'; END IF;
END $$;

-- The stamped rule, checked again on the row itself, whichever function or screen makes the decision. The stamp never changes.
CREATE OR REPLACE FUNCTION medicuria_identity.staff_account_approver_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE o medicuria_identity.staff_account_people;
BEGIN
 IF OLD.status='PENDING_VERIFICATION' AND NEW.status<>OLD.status THEN
  SELECT * INTO o FROM medicuria_identity.staff_account_people WHERE account_id=NEW.account_id;
  IF FOUND THEN PERFORM medicuria_identity.staff_decision_allowed(NEW.cell_id,NEW.facility_id,NEW.verified_by,o.approver,o.created_by,o.subject_id); END IF;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS staff_account_approver_guard ON medicuria_identity.workforce_accounts;
CREATE TRIGGER staff_account_approver_guard BEFORE UPDATE ON medicuria_identity.workforce_accounts
 FOR EACH ROW EXECUTE FUNCTION medicuria_identity.staff_account_approver_guard();
CREATE OR REPLACE FUNCTION medicuria_identity.staff_job_approver_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.approver IS DISTINCT FROM OLD.approver AND (OLD.approver IS NOT NULL OR OLD.status<>'PENDING') THEN RAISE EXCEPTION 'APPROVER_IMMUTABLE' USING ERRCODE='55000'; END IF;
 IF OLD.approver IS NOT NULL AND OLD.status='PENDING' AND NEW.status<>OLD.status THEN
  PERFORM medicuria_identity.staff_decision_allowed(NEW.cell_id,NEW.facility_id,NEW.decided_by,OLD.approver,OLD.requested_by,OLD.actor_id); END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS staff_job_approver_guard ON medicuria_identity.staff_assignments;
CREATE TRIGGER staff_job_approver_guard BEFORE UPDATE ON medicuria_identity.staff_assignments
 FOR EACH ROW EXECUTE FUNCTION medicuria_identity.staff_job_approver_guard();

-- INTERNAL. The decision itself, as verify_workforce_account and decide_assignment make it, for a person the stamp names rather than one with
-- an administrator authority. The guards above run on both updates.
CREATE OR REPLACE FUNCTION medicuria_identity.staff_decide_job(p_assignment uuid,p_by uuid,p_approve boolean,p_note text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE a medicuria_identity.staff_assignments;
BEGIN
 SELECT * INTO a FROM medicuria_identity.staff_assignments WHERE assignment_id=p_assignment FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'ASSIGNMENT_NOT_FOUND' USING ERRCODE='P0002'; END IF;
 IF a.status<>'PENDING' THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='55000'; END IF;
 PERFORM medicuria_identity.staff_decision_allowed(a.cell_id,a.facility_id,p_by,COALESCE(a.approver,'SECOND_ADMINISTRATOR'),a.requested_by,a.actor_id);
 IF p_approve AND a.ends_at<=clock_timestamp() THEN RAISE EXCEPTION 'REQUEST_EXPIRED' USING ERRCODE='55000'; END IF;
 UPDATE medicuria_identity.staff_assignments SET status=CASE WHEN p_approve THEN 'ACTIVE' ELSE 'REJECTED' END,decided_by=p_by,decided_at=clock_timestamp(),
  decision_note=left(NULLIF(btrim(p_note),''),500) WHERE assignment_id=p_assignment;
 IF p_approve THEN PERFORM medicuria_identity.rebuild_assignment_grant(a.cell_id,a.facility_id,a.actor_id,p_by); END IF;
 PERFORM medicuria_identity.append_admin_audit(a.cell_id,CASE WHEN p_approve THEN 'GRANT_APPROVED' ELSE 'GRANT_REJECTED' END,p_assignment,a.facility_id,a.actor_id,p_by);
END $$;
CREATE OR REPLACE FUNCTION medicuria_identity.staff_decide_account(p_account uuid,p_by uuid,p_approve boolean) RETURNS text LANGUAGE plpgsql AS $$
DECLARE w medicuria_identity.workforce_accounts; o medicuria_identity.staff_account_people; v text:=CASE WHEN p_approve THEN 'ACTIVE' ELSE 'REJECTED' END;
BEGIN
 SELECT * INTO w FROM medicuria_identity.workforce_accounts WHERE account_id=p_account FOR UPDATE;
 SELECT * INTO o FROM medicuria_identity.staff_account_people WHERE account_id=p_account;
 IF w.status<>'PENDING_VERIFICATION' THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='55000'; END IF;
 PERFORM medicuria_identity.staff_decision_allowed(w.cell_id,w.facility_id,p_by,o.approver,o.created_by,o.subject_id);
 UPDATE medicuria_identity.workforce_accounts SET status=v,verified_by=p_by,verified_at=clock_timestamp() WHERE account_id=p_account;
 PERFORM medicuria_identity.m33s_audit(w.cell_id,CASE WHEN p_approve THEN 'ACCOUNT_VERIFIED' ELSE 'ACCOUNT_REJECTED' END,w.facility_id,p_account,p_by);
 RETURN v;
END $$;

-- INTERNAL, called by staff_command_done in the transaction of the request or decision: one row per person to tell.
CREATE OR REPLACE FUNCTION medicuria_identity.staff_notify(p_cell uuid,p_fac uuid,p_event uuid,p_type text,p_by uuid,p_payload jsonb) RETURNS void LANGUAGE plpgsql AS $$
DECLARE o medicuria_identity.staff_account_people; v_job uuid; v_maker uuid; v_kind text; v_facts jsonb;
BEGIN
 IF p_type NOT IN('STAFF_ACCOUNT_CREATED','STAFF_JOB_PROPOSED','STAFF_ACCOUNT_APPROVED','STAFF_ACCOUNT_REFUSED','STAFF_JOB_APPROVED','STAFF_JOB_REFUSED') THEN RETURN; END IF;
 SELECT * INTO o FROM medicuria_identity.staff_account_people WHERE cell_id=p_cell AND subject_id=(p_payload->>'subjectId')::uuid;
 v_job:=(p_payload->>'assignmentId')::uuid;
 v_maker:=o.created_by; v_kind:=o.approver;
 IF v_job IS NOT NULL THEN SELECT requested_by,approver INTO v_maker,v_kind FROM medicuria_identity.staff_assignments WHERE assignment_id=v_job; END IF;
 v_facts:=jsonb_build_object('approver',COALESCE(v_kind,'SECOND_ADMINISTRATOR'),'request',CASE WHEN v_job IS NULL THEN 'ACCOUNT' ELSE 'JOB' END,'person',o.given_name||' '||o.family_name,
  'sender',medicuria_identity.staff_person_name(p_cell,p_fac,p_by),'department',NULLIF(btrim(p_payload->>'department'),''),'reason',NULLIF(btrim(p_payload->>'reason'),''),
  'outcome',CASE WHEN p_type LIKE '%\_APPROVED' THEN 'APPROVED' WHEN p_type LIKE '%\_REFUSED' THEN 'REFUSED' END,
  'jobs',(SELECT jsonb_agg(jsonb_build_object('en',r.name_en,'fr',r.name_fr,'head',a.department_head) ORDER BY a.created_at,a.profile_code)
    FROM medicuria_identity.staff_assignments a JOIN medicuria_identity.role_profiles r USING(cell_id,facility_id,profile_code)
    WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=o.subject_id AND (v_job IS NULL OR a.assignment_id=v_job)));
 IF p_type IN('STAFF_ACCOUNT_CREATED','STAFF_JOB_PROPOSED') THEN
  INSERT INTO medicuria_identity.staff_notices(event_id,cell_id,facility_id,account_id,kind,recipient,sender,facts)
   SELECT p_event,p_cell,p_fac,o.account_id,'REQUEST',x,p_by,v_facts FROM medicuria_identity.staff_approvers(p_cell,p_fac,v_kind,ARRAY[v_maker,o.subject_id]) x;
 ELSE
  -- Decided: a request message that has not gone out yet is not needed any more.
  UPDATE medicuria_identity.staff_notices n SET status='NOT_NEEDED' FROM medicuria_identity.m33_outbox e
   WHERE e.event_id=n.event_id AND n.account_id=o.account_id AND n.kind='REQUEST' AND n.status='PENDING' AND n.message_id IS NULL
    AND (e.payload->>'assignmentId') IS NOT DISTINCT FROM v_job::text;
  INSERT INTO medicuria_identity.staff_notices(event_id,cell_id,facility_id,account_id,kind,recipient,sender,facts)
   VALUES(p_event,p_cell,p_fac,o.account_id,'DECISION',v_maker,p_by,v_facts);
 END IF;
END $$;

-- How many people can decide a request made by p_by now (0: the screen says that nobody can approve yet).
CREATE OR REPLACE FUNCTION medicuria_identity.staff_approver_count(p_cell uuid,p_fac uuid,p_by uuid,p_kind text) RETURNS integer LANGUAGE plpgsql AS $$
BEGIN
 PERFORM medicuria_identity.staff_request_reader(p_cell,p_fac,p_by);
 RETURN (SELECT count(*) FROM medicuria_identity.staff_approvers(p_cell,p_fac,p_kind,ARRAY[p_by]));
END $$;

-- For the sender in the sign-in service. Takes the messages that are due, each with its notices, and holds them for p_lease seconds.
-- Notices of one sender to one person that wait together become one message (a refusal always has its own, because its reason must be read).
CREATE OR REPLACE FUNCTION medicuria_identity.staff_notices_lease(p_cell uuid,p_limit integer,p_lease integer) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_ids uuid[];
BEGIN
 IF p_cell IS NULL OR p_cell IS DISTINCT FROM NULLIF(current_setting('medicuria.cell',true),'')::uuid THEN RAISE EXCEPTION 'SCOPE_DENIED' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('m33notices:'||p_cell::text,0));
 UPDATE medicuria_identity.staff_notices n SET message_id=g.first FROM (
   SELECT notice_id,first_value(notice_id) OVER (PARTITION BY facility_id,recipient,sender,kind,facts->>'request',CASE WHEN facts->>'outcome'='REFUSED' THEN notice_id END
     ORDER BY created_at,notice_id) AS first FROM medicuria_identity.staff_notices WHERE cell_id=p_cell AND status='PENDING' AND message_id IS NULL) g
  WHERE g.notice_id=n.notice_id;
 SELECT array_agg(m) INTO v_ids FROM (SELECT message_id AS m FROM medicuria_identity.staff_notices WHERE cell_id=p_cell AND status='PENDING' AND next_attempt_at<=clock_timestamp()
  GROUP BY message_id ORDER BY min(created_at) LIMIT LEAST(GREATEST(p_limit,1),100)) x;
 UPDATE medicuria_identity.staff_notices SET next_attempt_at=clock_timestamp()+make_interval(secs=>p_lease) WHERE cell_id=p_cell AND message_id=ANY(v_ids);
 RETURN COALESCE((SELECT jsonb_agg(m.o) FROM (SELECT jsonb_build_object('message',message_id,'facility',min(facility_id::text),'recipient',min(recipient::text),'kind',min(kind),
   'account',min(account_id::text),'count',count(*),'facts',(jsonb_agg(facts ORDER BY created_at,notice_id))) AS o
  FROM medicuria_identity.staff_notices WHERE cell_id=p_cell AND message_id=ANY(v_ids) GROUP BY message_id) m),'[]'::jsonb);
END $$;
-- The answer of one try. p_final: M37 refused it for good.
CREATE OR REPLACE FUNCTION medicuria_identity.staff_notices_done(p_cell uuid,p_message uuid,p_error text,p_final boolean,p_retry integer) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
 IF p_cell IS NULL OR p_cell IS DISTINCT FROM NULLIF(current_setting('medicuria.cell',true),'')::uuid THEN RAISE EXCEPTION 'SCOPE_DENIED' USING ERRCODE='42501'; END IF;
 UPDATE medicuria_identity.staff_notices SET attempts=attempts+1,last_error=left(p_error,120),
   status=CASE WHEN p_error IS NULL THEN 'DELIVERED' WHEN p_final AND attempts+1>=8 THEN 'FAILED' ELSE status END,
   delivered_at=CASE WHEN p_error IS NULL THEN clock_timestamp() END,
   next_attempt_at=clock_timestamp()+make_interval(secs=>p_retry*LEAST(attempts+1,10))
  WHERE cell_id=p_cell AND message_id=p_message AND status='PENDING';
 IF p_error IS NULL THEN
  UPDATE medicuria_identity.m33_outbox e SET published_at=clock_timestamp() WHERE e.cell_id=p_cell AND e.published_at IS NULL
   AND EXISTS(SELECT 1 FROM medicuria_identity.staff_notices n WHERE n.event_id=e.event_id AND n.message_id=p_message);
 END IF;
 RETURN 'OK';
END $$;

-- Who may read the requests: the two administrator authorities (everything), or a person who may approve for HR (the requests HR decides).
CREATE OR REPLACE FUNCTION medicuria_identity.staff_request_reader(p_cell uuid,p_fac uuid,p_by uuid) RETURNS boolean LANGUAGE plpgsql STABLE AS $$
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 IF EXISTS(SELECT 1 FROM medicuria_identity.m33_authorities a WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.admin_id=p_by
   AND a.active AND a.valid_until>clock_timestamp() AND (a.can_onboard OR a.can_verify)) THEN RETURN true; END IF;
 IF medicuria_identity.staff_may_approve(p_cell,p_fac,p_by,'HUMAN_RESOURCES') THEN RETURN false; END IF;
 RAISE EXCEPTION 'AUTHORITY_DENIED:REGISTER' USING ERRCODE='42501';
END $$;

DO $f$
DECLARE s text; v_run boolean;
BEGIN
 FOREACH s IN ARRAY ARRAY[
  'staff_may_approve(uuid,uuid,uuid,text)|','staff_approvers(uuid,uuid,text,uuid[])|','staff_person_name(uuid,uuid,uuid)|',
  'staff_decision_block(uuid,uuid,uuid,text,uuid,uuid)|','staff_decision_allowed(uuid,uuid,uuid,text,uuid,uuid)|',
  'staff_account_approver_guard()|','staff_job_approver_guard()|','staff_decide_job(uuid,uuid,boolean,text)|','staff_decide_account(uuid,uuid,boolean)|',
  'staff_notify(uuid,uuid,uuid,text,uuid,jsonb)|','staff_request_reader(uuid,uuid,uuid)|',
  'staff_approver_count(uuid,uuid,uuid,text)|run','staff_notices_lease(uuid,integer,integer)|run','staff_notices_done(uuid,uuid,text,boolean,integer)|run'] LOOP
  v_run:=split_part(s,'|',2)='run'; s:=split_part(s,'|',1);
  -- SECURITY DEFINER for the guards too: they run for whoever changes the row, and nobody reads these tables directly.
  EXECUTE 'ALTER FUNCTION medicuria_identity.'||s||' SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity,pg_temp';
  EXECUTE 'REVOKE ALL ON FUNCTION medicuria_identity.'||s||' FROM PUBLIC';
  IF v_run THEN EXECUTE 'GRANT EXECUTE ON FUNCTION medicuria_identity.'||s||' TO medicuria_identity_m33_screens_runtime'; END IF;
 END LOOP;
END $f$;
COMMIT;
