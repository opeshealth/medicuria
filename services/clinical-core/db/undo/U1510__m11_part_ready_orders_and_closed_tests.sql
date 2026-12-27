-- MEDICURIA U1510 - takes V1510 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again. That version also works
-- with V1510 in place, so this is needed only to remove it. It stops when a test was closed or a report was released for part of an order: those facts stay.
-- The migrator's list (medicuria_migrator.applied) still names V1510 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE lab_test_closures, lab_sendouts, lab_reports, lab_orders IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS (SELECT 1 FROM lab_test_closures) THEN RAISE EXCEPTION 'tests were closed: keep V1510'; END IF;
 IF EXISTS (SELECT 1 FROM lab_reports p JOIN lab_orders o USING (tenant_id,facility_id,order_id) WHERE o.status<>'VERIFIED') THEN
  RAISE EXCEPTION 'a part of an order was reported: keep V1510'; END IF;
 IF EXISTS (SELECT 1 FROM lab_sendouts WHERE test_code IS NOT NULL) THEN RAISE EXCEPTION 'send-outs name their test: keep V1510'; END IF;
END $u$;
CREATE OR REPLACE FUNCTION lab_expected_result_action_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE
 item lab_order_items%ROWTYPE;
 ord lab_orders%ROWTYPE;
 previous lab_expected_result_actions%ROWTYPE;
 owner_before uuid;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'expected-result history is append-only' USING ERRCODE='23514'; END IF;
 SELECT * INTO STRICT item FROM lab_order_items WHERE (tenant_id,facility_id,item_id)=(NEW.tenant_id,NEW.facility_id,NEW.item_id);
 -- Same serialization key as report release and order cancellation. One transition per item revision.
 PERFORM pg_advisory_xact_lock(hashtextextended(item.tenant_id::text || item.facility_id::text || item.order_id::text,143));
 SELECT * INTO STRICT ord FROM lab_orders WHERE (tenant_id,facility_id,order_id)=(item.tenant_id,item.facility_id,item.order_id);
 IF ord.status='CANCELLED' OR EXISTS (SELECT FROM lab_reports WHERE (tenant_id,facility_id,order_id)=(item.tenant_id,item.facility_id,item.order_id)) THEN
  RAISE EXCEPTION 'expected_result_closed' USING ERRCODE='23514';
 END IF;
 SELECT * INTO previous FROM lab_expected_result_actions WHERE (tenant_id,facility_id,item_id)=(NEW.tenant_id,NEW.facility_id,NEW.item_id) ORDER BY revision DESC LIMIT 1;
 IF NEW.revision <> COALESCE(previous.revision,0)+1 THEN RAISE EXCEPTION 'expected_result_revision' USING ERRCODE='23514'; END IF;
 owner_before := COALESCE(previous.owner_id,ord.ordering_clinician_id);
 IF NEW.action IN ('ACCEPT','DECLINE') THEN
  IF NEW.actor_id IS DISTINCT FROM previous.offered_to THEN RAISE EXCEPTION 'not_recipient' USING ERRCODE='42501'; END IF;
 ELSIF NEW.actor_id <> owner_before THEN RAISE EXCEPTION 'owner required' USING ERRCODE='42501';
 END IF;
 NEW.owner_id := CASE WHEN NEW.action='ACCEPT' THEN NEW.actor_id ELSE owner_before END;
 IF NEW.action='OFFER' THEN
  IF NEW.offered_to IS NULL OR NEW.offered_to=owner_before THEN RAISE EXCEPTION 'invalid recipient' USING ERRCODE='23514'; END IF;
 ELSIF NEW.action IN ('ACCEPT','DECLINE') THEN NEW.offered_to := NULL;
 ELSE NEW.offered_to := previous.offered_to;
 END IF;
 IF NEW.action='PLAN' THEN
  IF previous.due_at IS NOT NULL OR NEW.due_at IS NULL OR NEW.due_at < ord.requested_at OR NEW.policy_ref IS NULL THEN
   RAISE EXCEPTION 'invalid expected-result plan' USING ERRCODE='23514';
  END IF;
 ELSE
  NEW.due_at := previous.due_at;
  NEW.policy_ref := previous.policy_ref;
 END IF;
 RETURN NEW;
END
$guard$;
CREATE OR REPLACE FUNCTION lab_panel_release_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tenant_id::text || NEW.facility_id::text || NEW.order_id::text, 143));
 IF NOT lab_panel_complete(NEW.tenant_id,NEW.facility_id,NEW.order_id,TG_TABLE_NAME='lab_reports' AND to_jsonb(NEW)->>'amends_report_id' IS NOT NULL) THEN
  RAISE EXCEPTION 'results_incomplete' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION lab_panel_complete(t uuid,f uuid,o uuid,correction boolean DEFAULT false) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS (SELECT FROM lab_order_items i WHERE (i.tenant_id,i.facility_id,i.order_id)=(t,f,o))
 AND NOT EXISTS (
  SELECT FROM lab_order_items i JOIN lab_config_versions c
    ON (c.tenant_id,c.facility_id,c.config_id)=(i.tenant_id,i.facility_id,i.test_config_id)
   JOIN lab_orders d ON (d.tenant_id,d.facility_id,d.order_id)=(i.tenant_id,i.facility_id,i.order_id)
  WHERE (i.tenant_id,i.facility_id,i.order_id)=(t,f,o)
    AND CASE
     WHEN c.required_analytes IS NULL THEN NOT (correction AND EXISTS (
      SELECT FROM lab_results r WHERE (r.tenant_id,r.facility_id,r.order_id,r.test_code)=(t,f,o,i.test_code) AND r.status='VERIFIED'))
     -- empty lines allowed: one verified line of the test is enough
     WHEN d.empty_lines_allowed THEN NOT EXISTS (
      SELECT FROM lab_results r WHERE (r.tenant_id,r.facility_id,r.order_id,r.test_code)=(t,f,o,i.test_code)
       AND r.analyte_code=ANY(c.required_analytes) AND r.status='VERIFIED')
     ELSE EXISTS (
      SELECT FROM unnest(c.required_analytes) a WHERE NOT EXISTS (
       SELECT FROM lab_results r WHERE (r.tenant_id,r.facility_id,r.order_id,r.test_code,r.analyte_code)=(t,f,o,i.test_code,a)
        AND r.status='VERIFIED'))
    END)
 AND NOT EXISTS (SELECT FROM lab_results r WHERE (r.tenant_id,r.facility_id,r.order_id)=(t,f,o) AND r.status='ENTERED')
$$;
DROP TRIGGER lab_specimens_closed_guard ON lab_specimens;
DROP FUNCTION lab_specimens_closed_guard();
DROP FUNCTION lab_item_awaited(uuid,uuid,uuid);
DROP FUNCTION lab_order_reportable(uuid,uuid,uuid,boolean);
DROP FUNCTION lab_test_complete(uuid,uuid,uuid,text,boolean);
DROP POLICY IF EXISTS m11_part_ready_outbox_insert ON clinical_outbox;
DROP TABLE lab_test_closures;
DROP FUNCTION lab_test_closures_guard();
ALTER TABLE lab_sendouts DROP COLUMN test_code;
COMMIT;
