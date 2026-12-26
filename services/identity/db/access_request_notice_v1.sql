-- MEDICURIA M33 additive: the approver is told that an access request waits, and the person who asked is told the answer, as for an account change
-- (account_change_notice). Apply after access_decisions_v1.sql, as the same owner. Safe to apply again.
-- On a stack that already runs it is applied when the new sign-in service runs (deploy/release/deploy.sh): an earlier service words these notices
-- as a new staff account. Nobody is told twice: the first notice is written when the reason is stored, which submit_grant_request_with_reason does
-- once per request, in the same transaction. When the person concerned has no staff account the request works as before, without a notice.
-- Undo (also before going back to an earlier sign-in service):
--   DROP TRIGGER access_request_waits ON medicuria_identity.grant_requests; DROP TRIGGER access_request_decided ON medicuria_identity.grant_requests;
--   DROP FUNCTION medicuria_identity.access_request_notice();
BEGIN;
CREATE OR REPLACE FUNCTION medicuria_identity.access_request_notice() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE o medicuria_identity.staff_account_people; v_event uuid; v_kind text; v_facts jsonb;
BEGIN
 SELECT * INTO o FROM medicuria_identity.staff_account_people WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND subject_id=NEW.actor_id;
 IF NOT FOUND THEN RETURN NULL; END IF;
 v_event:=gen_random_uuid(); v_kind:=medicuria_identity.access_approver(NEW.cell_id);
 v_facts:=jsonb_build_object('approver',v_kind,'request','ACCESS','person',o.given_name||' '||o.family_name,'access',NEW.request_id);
 IF NEW.status='PENDING' THEN
  INSERT INTO medicuria_identity.m33_outbox(event_id,cell_id,facility_id,event_type,subject_ref,payload)
   VALUES(v_event,NEW.cell_id,NEW.facility_id,'ACCESS_REQUEST_WAITS',NEW.request_id,jsonb_build_object('requestId',NEW.request_id));
  -- Never the person who asked and never the person it is for: nobody decides their own access.
  INSERT INTO medicuria_identity.staff_notices(event_id,cell_id,facility_id,account_id,kind,recipient,sender,facts)
   SELECT v_event,NEW.cell_id,NEW.facility_id,o.account_id,'REQUEST',x,NEW.requested_by,v_facts||jsonb_build_object('reason',NEW.reason,
     'sender',medicuria_identity.staff_person_name(NEW.cell_id,NEW.facility_id,NEW.requested_by))
    FROM medicuria_identity.staff_approvers(NEW.cell_id,NEW.facility_id,v_kind,ARRAY[NEW.requested_by,NEW.actor_id]) x;
 ELSE
  UPDATE medicuria_identity.staff_notices SET status='NOT_NEEDED' WHERE account_id=o.account_id AND kind='REQUEST' AND status='PENDING' AND message_id IS NULL
   AND facts->>'access'=NEW.request_id::text;
  INSERT INTO medicuria_identity.m33_outbox(event_id,cell_id,facility_id,event_type,subject_ref,payload)
   VALUES(v_event,NEW.cell_id,NEW.facility_id,'ACCESS_REQUEST_DECIDED',NEW.request_id,jsonb_build_object('requestId',NEW.request_id));
  -- No reason of a refusal here: decide_grant_request keeps none.
  INSERT INTO medicuria_identity.staff_notices(event_id,cell_id,facility_id,account_id,kind,recipient,sender,facts)
   VALUES(v_event,NEW.cell_id,NEW.facility_id,o.account_id,'DECISION',NEW.requested_by,NEW.decided_by,v_facts||jsonb_build_object(
    'sender',medicuria_identity.staff_person_name(NEW.cell_id,NEW.facility_id,NEW.decided_by),'outcome',CASE NEW.status WHEN 'APPROVED' THEN 'APPROVED' ELSE 'REFUSED' END));
 END IF;
 RETURN NULL;
END $$;
ALTER FUNCTION medicuria_identity.access_request_notice() SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity,pg_temp;
REVOKE ALL ON FUNCTION medicuria_identity.access_request_notice() FROM PUBLIC;
DROP TRIGGER IF EXISTS access_request_waits ON medicuria_identity.grant_requests;
CREATE TRIGGER access_request_waits AFTER UPDATE OF reason ON medicuria_identity.grant_requests FOR EACH ROW
 WHEN (NEW.status='PENDING' AND OLD.reason IS NULL AND NEW.reason IS NOT NULL) EXECUTE FUNCTION medicuria_identity.access_request_notice();
DROP TRIGGER IF EXISTS access_request_decided ON medicuria_identity.grant_requests;
CREATE TRIGGER access_request_decided AFTER UPDATE OF status ON medicuria_identity.grant_requests FOR EACH ROW
 WHEN (OLD.status='PENDING' AND NEW.status IN('APPROVED','REJECTED')) EXECUTE FUNCTION medicuria_identity.access_request_notice();
COMMIT;
