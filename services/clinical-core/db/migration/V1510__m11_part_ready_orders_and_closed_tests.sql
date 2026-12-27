-- MEDICURIA V1510 - M11 laboratory: one missing sample no longer holds the results of the other samples of the same order.
-- Before: an order with blood and urine counted as ready only when every test was verified. The verified blood stayed out of the report until the urine came.
-- 1. lab_test_closures: a test the laboratory no longer waits for, with who, when and why. SAMPLE_NOT_COMING: the awaited sample was closed with a reason.
--    OUTSIDE_RESULT: the reviewed answer of an outside laboratory stands for the test. Append-only; a closed sample that still comes needs a new request.
-- 2. lab_sendouts.test_code: which ordered test was sent out (null: an older send-out, or words that name no single test of the order).
-- 3. A report may be released when every test that has a verified value is complete; the tests whose sample is still missing follow as a new version of the report.
--    A test whose sample is in the laboratory holds the first report until it has its own verified line, as before.
--    Unchanged: only verified values enter a report, every verified value of the order is in it, and a value waiting for validation holds its own test.
-- 4. An ordered test stays on the doctor's list of awaited results until it is reported or closed, also when another test of the order is reported.
-- No row is changed. The clinical service from before this file works on this schema as it did.
-- Apply R1510 straight after this file
-- Undo: undo/U1510__m11_part_ready_orders_and_closed_tests.sql
BEGIN;
ALTER TABLE lab_sendouts ADD COLUMN test_code text;
ALTER TABLE lab_sendouts ADD CONSTRAINT lab_sendouts_test_of_order FOREIGN KEY (tenant_id, facility_id, order_id, test_code)
 REFERENCES lab_order_items(tenant_id, facility_id, order_id, test_code);
COMMENT ON COLUMN lab_sendouts.test_code IS 'The ordered test that was sent out; its reviewed answer closes that test. Null when no single test of the order was named';

CREATE TABLE lab_test_closures (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 order_id uuid NOT NULL,
 test_code text NOT NULL,
 command_id uuid NOT NULL,
 closure_kind text NOT NULL CHECK (closure_kind IN ('SAMPLE_NOT_COMING','OUTSIDE_RESULT')),
 specimen_id uuid,
 sendout_id uuid,
 reason_code text CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 note text CHECK (note = btrim(note) AND length(note) BETWEEN 3 AND 300),
 closed_by uuid NOT NULL,
 closed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, order_id, test_code),
 FOREIGN KEY (tenant_id, facility_id, order_id, test_code) REFERENCES lab_order_items(tenant_id, facility_id, order_id, test_code),
 FOREIGN KEY (tenant_id, facility_id, specimen_id, order_id) REFERENCES lab_specimens(tenant_id, facility_id, specimen_id, order_id),
 FOREIGN KEY (tenant_id, facility_id, sendout_id) REFERENCES lab_sendouts(tenant_id, facility_id, sendout_id),
 CHECK ((closure_kind = 'SAMPLE_NOT_COMING') = (specimen_id IS NOT NULL AND reason_code IS NOT NULL)),
 CHECK ((closure_kind = 'OUTSIDE_RESULT') = (sendout_id IS NOT NULL))
);
CREATE INDEX lab_test_closures_specimen_idx ON lab_test_closures(tenant_id, facility_id, specimen_id) WHERE specimen_id IS NOT NULL;
CREATE INDEX lab_test_closures_sendout_idx ON lab_test_closures(tenant_id, facility_id, sendout_id) WHERE sendout_id IS NOT NULL;
ALTER TABLE lab_test_closures ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_test_closures FORCE ROW LEVEL SECURITY;
REVOKE ALL ON lab_test_closures FROM PUBLIC;

CREATE FUNCTION lab_test_closures_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'closed tests are only ever added to' USING ERRCODE = '23514'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tenant_id::text || NEW.facility_id::text || NEW.order_id::text, 143));
 IF NOT EXISTS (SELECT FROM lab_orders o WHERE (o.tenant_id,o.facility_id,o.order_id)=(NEW.tenant_id,NEW.facility_id,NEW.order_id)
   AND o.status NOT IN ('REQUESTED','CANCELLED','VERIFIED')) THEN
  RAISE EXCEPTION 'order_state' USING ERRCODE = '23514';
 END IF;
 IF NEW.closure_kind = 'SAMPLE_NOT_COMING' THEN
  -- Only a sample that is still awaited, and only a test of that sample. A verified value is never put aside.
  IF NOT EXISTS (SELECT FROM lab_specimens s JOIN lab_order_items i ON (i.tenant_id,i.facility_id,i.order_id)=(s.tenant_id,s.facility_id,s.order_id)
    JOIN lab_config_versions c ON (c.tenant_id,c.facility_id,c.config_id)=(i.tenant_id,i.facility_id,i.test_config_id)
    WHERE (s.tenant_id,s.facility_id,s.specimen_id,s.order_id)=(NEW.tenant_id,NEW.facility_id,NEW.specimen_id,NEW.order_id)
     AND s.status='AWAITING_COLLECTION' AND i.test_code=NEW.test_code AND c.specimen_type_code=s.specimen_type_code)
   OR EXISTS (SELECT FROM lab_results r WHERE (r.tenant_id,r.facility_id,r.order_id,r.test_code)=(NEW.tenant_id,NEW.facility_id,NEW.order_id,NEW.test_code)
    AND r.status IN ('ENTERED','VERIFIED')) THEN
   RAISE EXCEPTION 'specimen_state' USING ERRCODE = '23514';
  END IF;
 ELSIF NOT EXISTS (SELECT FROM lab_sendouts s WHERE (s.tenant_id,s.facility_id,s.sendout_id,s.order_id)=(NEW.tenant_id,NEW.facility_id,NEW.sendout_id,NEW.order_id)
   AND s.status='REVIEWED' AND s.reason_code<>'CONFIRMATION') THEN
  RAISE EXCEPTION 'sendout_state' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
REVOKE ALL ON FUNCTION lab_test_closures_guard() FROM PUBLIC;
CREATE TRIGGER lab_test_closures_guard BEFORE INSERT OR UPDATE OR DELETE ON lab_test_closures FOR EACH ROW EXECUTE FUNCTION lab_test_closures_guard();

-- A closed sample is not taken any more: its tests are out of the order.
CREATE FUNCTION lab_specimens_closed_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF EXISTS (SELECT FROM lab_test_closures x WHERE (x.tenant_id,x.facility_id,x.specimen_id)=(NEW.tenant_id,NEW.facility_id,NEW.specimen_id)) THEN
  RAISE EXCEPTION 'specimen_closed' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
REVOKE ALL ON FUNCTION lab_specimens_closed_guard() FROM PUBLIC;
CREATE TRIGGER lab_specimens_closed_guard BEFORE UPDATE OF status ON lab_specimens FOR EACH ROW
 WHEN (OLD.status='AWAITING_COLLECTION') EXECUTE FUNCTION lab_specimens_closed_guard();

-- One ordered test is complete: the rule of V143 and V1213 for a single test. An entered value waiting for validation holds its own test.
CREATE FUNCTION lab_test_complete(t uuid,f uuid,o uuid,code text,correction boolean DEFAULT false) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT NOT EXISTS (SELECT FROM lab_results r WHERE (r.tenant_id,r.facility_id,r.order_id,r.test_code)=(t,f,o,code) AND r.status='ENTERED')
 AND EXISTS (
  SELECT FROM lab_order_items i JOIN lab_config_versions c ON (c.tenant_id,c.facility_id,c.config_id)=(i.tenant_id,i.facility_id,i.test_config_id)
   JOIN lab_orders d ON (d.tenant_id,d.facility_id,d.order_id)=(i.tenant_id,i.facility_id,i.order_id)
  WHERE (i.tenant_id,i.facility_id,i.order_id,i.test_code)=(t,f,o,code)
   AND CASE
    WHEN c.required_analytes IS NULL THEN correction AND EXISTS (
     SELECT FROM lab_results r WHERE (r.tenant_id,r.facility_id,r.order_id,r.test_code)=(t,f,o,code) AND r.status='VERIFIED')
    WHEN d.empty_lines_allowed THEN EXISTS (
     SELECT FROM lab_results r WHERE (r.tenant_id,r.facility_id,r.order_id,r.test_code)=(t,f,o,code)
      AND r.analyte_code=ANY(c.required_analytes) AND r.status='VERIFIED')
    ELSE NOT EXISTS (
     SELECT FROM unnest(c.required_analytes) a WHERE NOT EXISTS (
      SELECT FROM lab_results r WHERE (r.tenant_id,r.facility_id,r.order_id,r.test_code,r.analyte_code)=(t,f,o,code,a) AND r.status='VERIFIED'))
   END)
$$;
REVOKE ALL ON FUNCTION lab_test_complete(uuid,uuid,uuid,text,boolean) FROM PUBLIC;

-- The whole order: every test complete or closed, and nothing waiting for validation. Same signature as V143, so its grant stays.
CREATE OR REPLACE FUNCTION lab_panel_complete(t uuid,f uuid,o uuid,correction boolean DEFAULT false) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS (SELECT FROM lab_order_items i WHERE (i.tenant_id,i.facility_id,i.order_id)=(t,f,o))
 AND NOT EXISTS (
  SELECT FROM lab_order_items i WHERE (i.tenant_id,i.facility_id,i.order_id)=(t,f,o)
   AND NOT EXISTS (SELECT FROM lab_test_closures x WHERE (x.tenant_id,x.facility_id,x.order_id,x.test_code)=(t,f,o,i.test_code))
   AND NOT lab_test_complete(t,f,o,i.test_code,correction))
 AND NOT EXISTS (SELECT FROM lab_results r WHERE (r.tenant_id,r.facility_id,r.order_id)=(t,f,o) AND r.status='ENTERED')
$$;

-- A report may go out: something is verified, every test with a verified value is complete, and no test without one is left behind while its sample is in the
-- laboratory. That last check is for the first report only: a correction of a wrong value never waits for another test.
CREATE FUNCTION lab_order_reportable(t uuid,f uuid,o uuid,correction boolean DEFAULT false) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS (SELECT FROM lab_orders d WHERE (d.tenant_id,d.facility_id,d.order_id)=(t,f,o) AND d.status NOT IN ('REQUESTED','CANCELLED'))
 AND EXISTS (SELECT FROM lab_results r WHERE (r.tenant_id,r.facility_id,r.order_id)=(t,f,o) AND r.status='VERIFIED')
 AND NOT EXISTS (
  SELECT FROM lab_order_items i WHERE (i.tenant_id,i.facility_id,i.order_id)=(t,f,o)
   AND EXISTS (SELECT FROM lab_results r WHERE (r.tenant_id,r.facility_id,r.order_id,r.test_code)=(t,f,o,i.test_code) AND r.status='VERIFIED')
   AND NOT lab_test_complete(t,f,o,i.test_code,correction)
   -- A closed test asks for no more lines; only a value of it that waits for validation still holds the report.
   AND (NOT EXISTS (SELECT FROM lab_test_closures x WHERE (x.tenant_id,x.facility_id,x.order_id,x.test_code)=(t,f,o,i.test_code))
    OR EXISTS (SELECT FROM lab_results r WHERE (r.tenant_id,r.facility_id,r.order_id,r.test_code)=(t,f,o,i.test_code) AND r.status='ENTERED')))
 AND (correction OR NOT EXISTS (
  SELECT FROM lab_order_items i JOIN lab_config_versions c ON (c.tenant_id,c.facility_id,c.config_id)=(i.tenant_id,i.facility_id,i.test_config_id)
   JOIN lab_specimens s ON (s.tenant_id,s.facility_id,s.order_id,s.specimen_type_code)=(i.tenant_id,i.facility_id,i.order_id,c.specimen_type_code)
  WHERE (i.tenant_id,i.facility_id,i.order_id)=(t,f,o) AND s.status='RECEIVED'
   AND NOT EXISTS (SELECT FROM lab_test_closures x WHERE (x.tenant_id,x.facility_id,x.order_id,x.test_code)=(t,f,o,i.test_code))
   AND NOT lab_test_complete(t,f,o,i.test_code,false)))
$$;
REVOKE ALL ON FUNCTION lab_order_reportable(uuid,uuid,uuid,boolean) FROM PUBLIC;

CREATE OR REPLACE FUNCTION lab_panel_release_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE ready boolean;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tenant_id::text || NEW.facility_id::text || NEW.order_id::text, 143));
 IF TG_TABLE_NAME='lab_reports' THEN
  ready := lab_order_reportable(NEW.tenant_id,NEW.facility_id,NEW.order_id,to_jsonb(NEW)->>'amends_report_id' IS NOT NULL);
 ELSE
  ready := lab_panel_complete(NEW.tenant_id,NEW.facility_id,NEW.order_id,false);
 END IF;
 IF NOT ready THEN RAISE EXCEPTION 'results_incomplete' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;

-- An ordered test is still awaited: not cancelled, not closed, and in no report. The report of a finished order covers all its tests, as before.
CREATE FUNCTION lab_item_awaited(t uuid,f uuid,item uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS (
  SELECT FROM lab_order_items i JOIN lab_orders o ON (o.tenant_id,o.facility_id,o.order_id)=(i.tenant_id,i.facility_id,i.order_id)
  WHERE (i.tenant_id,i.facility_id,i.item_id)=(t,f,item) AND o.status<>'CANCELLED'
   AND NOT EXISTS (SELECT FROM lab_test_closures x WHERE (x.tenant_id,x.facility_id,x.order_id,x.test_code)=(t,f,i.order_id,i.test_code))
   AND NOT EXISTS (
    SELECT FROM lab_reports p WHERE (p.tenant_id,p.facility_id,p.order_id)=(t,f,i.order_id)
     AND (o.status='VERIFIED' OR EXISTS (
      SELECT FROM lab_report_results rr JOIN lab_results r ON (r.tenant_id,r.facility_id,r.result_id)=(rr.tenant_id,rr.facility_id,rr.result_id)
      WHERE (rr.tenant_id,rr.facility_id,rr.report_id)=(t,f,p.report_id) AND r.test_code=i.test_code))))
$$;
REVOKE ALL ON FUNCTION lab_item_awaited(uuid,uuid,uuid) FROM PUBLIC;

-- V452 with the question asked for the test itself, not for its order.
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
 IF NOT lab_item_awaited(item.tenant_id,item.facility_id,item.item_id) THEN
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
COMMIT;
