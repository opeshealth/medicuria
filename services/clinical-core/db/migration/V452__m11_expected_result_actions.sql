-- Follow-up belongs to an ordered item even before collection. The first owner is its ordering clinician.
BEGIN;
CREATE TABLE lab_expected_result_actions (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 item_id uuid NOT NULL,
 revision integer NOT NULL CHECK (revision > 0),
 action text NOT NULL CHECK (action IN ('PLAN','OFFER','ACCEPT','DECLINE','CHASE')),
 actor_id uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 owner_id uuid NOT NULL,
 offered_to uuid,
 due_at timestamptz,
 policy_ref text CHECK (policy_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.-]{5,159}$'),
 chase_outcome text CHECK (chase_outcome IN ('CONTACTED_LAB','NO_RESPONSE','ESCALATED')),
 PRIMARY KEY (tenant_id,facility_id,item_id,revision),
 FOREIGN KEY (tenant_id,facility_id,item_id) REFERENCES lab_order_items (tenant_id,facility_id,item_id),
 CHECK (owner_id IS DISTINCT FROM offered_to),
 CHECK ((due_at IS NULL) = (policy_ref IS NULL)),
 CHECK ((action = 'CHASE') = (chase_outcome IS NOT NULL))
);
CREATE FUNCTION lab_expected_result_action_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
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
CREATE TRIGGER lab_expected_result_guard BEFORE INSERT OR UPDATE OR DELETE ON lab_expected_result_actions
 FOR EACH ROW EXECUTE FUNCTION lab_expected_result_action_guard();
ALTER TABLE lab_expected_result_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_expected_result_actions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON lab_expected_result_actions FROM PUBLIC;
-- New clinical writes must also honor the current M39 cell placement during fleet cutover.
CREATE TRIGGER m39_cell_write_fence BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON lab_expected_result_actions
 FOR EACH STATEMENT EXECUTE FUNCTION public.m39_require_cell_write_placement();
COMMIT;
