-- MEDICURIA M33 additive: closing the sign-in of a person who leaves, on the order of the HR service (owner request, 22 December 2026).
-- Apply after m33_account_lifecycle_guard_v1.sql, as the owner. Safe to apply again.
--
-- HR has already checked who may end an employment and has a second person's approval (medicuria_hr.leaving_cases). This function carries that
-- order out through the same account table, change record, hash-chained audit and outbox as an administrator's Suspend and Close, so nothing
-- about an account is recorded in two ways. It can only take access away: SUSPEND and CLOSE. REOPEN gives nothing back by itself; it writes
-- the usual REACTIVATE proposal, which a second person with the VERIFY authority still has to approve (m33_decide_account_change).
-- Nobody is ever the author of an order about themselves. The order id is the command id: a repeated order gives the first answer again.
--
-- medicuria_identity_leaving_runtime is a role of its own, so the web server's login cannot call this without an administrator's authority.
BEGIN;
DO $g$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_identity_leaving_runtime') THEN
  RAISE EXCEPTION 'create the role first: CREATE ROLE medicuria_identity_leaving_runtime NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS'; END IF;
 IF to_regprocedure('medicuria_identity.m33_replay(uuid,uuid,text)') IS NULL THEN RAISE EXCEPTION 'apply m33_account_lifecycle_v1.sql first'; END IF;
END $g$;

-- The guard of m33_account_lifecycle_guard_v1.sql with one more move: CLOSED -> SUSPENDED, for somebody who comes back. A suspended account
-- cannot sign in either, so the move gives no access; only an approved REACTIVATE does.
CREATE OR REPLACE FUNCTION medicuria_identity.m33s_account_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.account_id,NEW.cell_id,NEW.facility_id,NEW.subject_id,NEW.evidence_ref,NEW.contact_ref,NEW.employment_ref,NEW.expires_at,NEW.submitted_by)
  IS DISTINCT FROM (OLD.account_id,OLD.cell_id,OLD.facility_id,OLD.subject_id,OLD.evidence_ref,OLD.contact_ref,OLD.employment_ref,OLD.expires_at,OLD.submitted_by) THEN
  RAISE EXCEPTION 'ACCOUNT_IMMUTABLE' USING ERRCODE='55000'; END IF;
 IF OLD.status='PENDING_VERIFICATION' THEN
  IF (NEW.roles,NEW.organization) IS DISTINCT FROM (OLD.roles,OLD.organization) THEN RAISE EXCEPTION 'ACCOUNT_IMMUTABLE' USING ERRCODE='55000'; END IF;
  RETURN NEW;
 END IF;
 IF (NEW.verified_by,NEW.verified_at) IS DISTINCT FROM (OLD.verified_by,OLD.verified_at) THEN RAISE EXCEPTION 'ACCOUNT_IMMUTABLE' USING ERRCODE='55000'; END IF;
 IF NEW.status=OLD.status THEN
  IF OLD.status<>'ACTIVE' THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='55000'; END IF;
  RETURN NEW;
 END IF;
 IF (NEW.roles,NEW.organization) IS DISTINCT FROM (OLD.roles,OLD.organization) THEN RAISE EXCEPTION 'ACCOUNT_IMMUTABLE' USING ERRCODE='55000'; END IF;
 IF NOT ((OLD.status='ACTIVE' AND NEW.status IN('SUSPENDED','CLOSED')) OR (OLD.status='SUSPENDED' AND NEW.status IN('ACTIVE','CLOSED'))
   OR (OLD.status='CLOSED' AND NEW.status='SUSPENDED')) THEN
  RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;

-- Answers SUSPENDED, CLOSED, REOPEN_PROPOSED, or NO_ACCOUNT when the register holds no verified account of this person at this hospital.
CREATE OR REPLACE FUNCTION medicuria_identity.m33_leaving_access(p_order uuid,p_cell uuid,p_fac uuid,p_subject uuid,p_action text,p_by uuid)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE a medicuria_identity.workforce_accounts; prev text; v text; why text;
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 prev:=medicuria_identity.m33_replay(p_cell,p_order,'LEAVING_ACCESS');
 IF prev IS NOT NULL THEN RETURN prev; END IF;
 IF p_action IS NULL OR p_action NOT IN('SUSPEND','CLOSE','REOPEN') OR p_by IS NULL OR p_subject IS NULL THEN RAISE EXCEPTION 'INVALID_REQUEST' USING ERRCODE='22023'; END IF;
 IF p_by=p_subject THEN RAISE EXCEPTION 'SELF_CHANGE_FORBIDDEN' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM medicuria_identity.workforce_accounts WHERE cell_id=p_cell AND facility_id=p_fac AND subject_id=p_subject FOR UPDATE;
 IF NOT FOUND OR a.status='REJECTED' THEN RETURN 'NO_ACCOUNT'; END IF;
 -- A request that still waits could be approved after the person has left: the order stays open until somebody has refused it.
 IF a.status='PENDING_VERIFICATION' THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='55000'; END IF;
 IF p_action='REOPEN' THEN
  IF a.status='ACTIVE' THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='55000'; END IF;
  IF a.status='CLOSED' THEN UPDATE medicuria_identity.workforce_accounts SET status='SUSPENDED' WHERE account_id=a.account_id; END IF;
  -- A proposal that is already waiting is enough: there is one open change per account.
  IF NOT EXISTS(SELECT 1 FROM medicuria_identity.m33_account_changes c WHERE c.account_id=a.account_id AND c.status='PROPOSED') THEN
   INSERT INTO medicuria_identity.m33_account_changes(change_id,cell_id,facility_id,account_id,kind,reason,status,proposed_by)
    VALUES(p_order,p_cell,p_fac,a.account_id,'REACTIVATE','Back at the hospital (HR order '||p_order||')','PROPOSED',p_by);
  END IF;
  RETURN medicuria_identity.m33_done(p_cell,p_fac,p_order,'LEAVING_ACCESS',a.account_id,'REOPEN_PROPOSED','ACCOUNT_CHANGE_PROPOSED',a.account_id,p_by,
   jsonb_build_object('accountId',a.account_id,'kind','REACTIVATE','changeId',p_order));
 END IF;
 v:=CASE WHEN p_action='CLOSE' OR a.status='CLOSED' THEN 'CLOSED' ELSE 'SUSPENDED' END;
 why:=CASE p_action WHEN 'CLOSE' THEN 'Left the hospital (HR order ' ELSE 'Urgent removal (HR order ' END||p_order||')';
 IF a.status<>v THEN
  -- A waiting proposal (new job, reactivation) must not give access back to somebody who has left.
  UPDATE medicuria_identity.m33_account_changes SET status='REJECTED',decided_at=clock_timestamp(),decision_note=why WHERE account_id=a.account_id AND status='PROPOSED';
  INSERT INTO medicuria_identity.m33_account_changes(change_id,cell_id,facility_id,account_id,kind,reason,status,proposed_by,decided_at)
   VALUES(p_order,p_cell,p_fac,a.account_id,p_action,why,'APPLIED',p_by,clock_timestamp());
  UPDATE medicuria_identity.workforce_accounts SET status=v WHERE account_id=a.account_id;
 END IF;
 RETURN medicuria_identity.m33_done(p_cell,p_fac,p_order,'LEAVING_ACCESS',a.account_id,v,
  CASE v WHEN 'CLOSED' THEN 'ACCOUNT_CLOSED' ELSE 'ACCOUNT_SUSPENDED' END,a.account_id,p_by,
  jsonb_build_object('accountId',a.account_id,'subjectId',a.subject_id,'status',v,'changeId',p_order));
END $$;
ALTER FUNCTION medicuria_identity.m33_leaving_access(uuid,uuid,uuid,uuid,text,uuid) SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity;
REVOKE ALL ON FUNCTION medicuria_identity.m33_leaving_access(uuid,uuid,uuid,uuid,text,uuid) FROM PUBLIC;
GRANT USAGE ON SCHEMA medicuria_identity TO medicuria_identity_leaving_runtime;
GRANT EXECUTE ON FUNCTION medicuria_identity.m33_leaving_access(uuid,uuid,uuid,uuid,text,uuid) TO medicuria_identity_leaving_runtime;
COMMIT;
