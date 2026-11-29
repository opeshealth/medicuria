-- Existing completed handovers retain their original evidence. New receipts require an authenticated receiver.
BEGIN;
CREATE TABLE synqoria_operations.m14_handover_requests (
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, case_id uuid NOT NULL,
 request_id uuid NOT NULL, revision bigint NOT NULL CHECK (revision>0), submitted_by uuid NOT NULL,
 receiver_id uuid NOT NULL CHECK (receiver_id<>submitted_by), receiver_name varchar(200) NOT NULL,
 destination_code varchar(80) NOT NULL, submitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,case_id,request_id), UNIQUE(cell_id,facility_id,case_id,revision),
 FOREIGN KEY(cell_id,facility_id,case_id) REFERENCES synqoria_operations.m14_cases(cell_id,facility_id,case_id)
);
ALTER TABLE synqoria_operations.m14_handover_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE synqoria_operations.m14_handover_requests FORCE ROW LEVEL SECURITY;
CREATE POLICY m14_handover_scope ON synqoria_operations.m14_handover_requests TO synqoria_operations_runtime
 USING (cell_id=NULLIF(current_setting('synqoria.cell',true),'')::uuid
   AND facility_id=NULLIF(current_setting('synqoria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('synqoria.cell',true),'')::uuid
   AND facility_id=NULLIF(current_setting('synqoria.facility',true),'')::uuid
   AND submitted_by=NULLIF(current_setting('synqoria.m14_actor',true),'')::uuid);
REVOKE ALL ON synqoria_operations.m14_handover_requests FROM PUBLIC;
GRANT SELECT,INSERT ON synqoria_operations.m14_handover_requests TO synqoria_operations_runtime;
-- Serialize independent request and receipt writers on the same case, including older clients.
CREATE FUNCTION synqoria_operations.m14_request_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE latest bigint;
BEGIN
 PERFORM 1 FROM synqoria_operations.m14_cases WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND case_id=NEW.case_id AND state='RECOVERY' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'm14_handover_wrong_case_state'; END IF;
 SELECT COALESCE(max(revision),0) INTO latest FROM synqoria_operations.m14_handover_requests
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND case_id=NEW.case_id;
 IF NEW.revision<>latest+1 THEN RAISE EXCEPTION 'stale_handover_request'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER m14_request_current BEFORE INSERT ON synqoria_operations.m14_handover_requests
 FOR EACH ROW EXECUTE FUNCTION synqoria_operations.m14_request_guard();
REVOKE ALL ON FUNCTION synqoria_operations.m14_request_guard() FROM PUBLIC;
CREATE TRIGGER m14_request_eligibility BEFORE INSERT ON synqoria_operations.m14_handover_requests
 FOR EACH ROW EXECUTE FUNCTION synqoria_operations.m14_handover_guard();
CREATE TRIGGER m14_request_append_only BEFORE UPDATE OR DELETE ON synqoria_operations.m14_handover_requests
 FOR EACH ROW EXECUTE FUNCTION synqoria_operations.m14_forbid_mutation();

ALTER TABLE synqoria_operations.m14_handovers ADD COLUMN request_id uuid, ADD COLUMN acknowledged_by uuid,
 ADD FOREIGN KEY (cell_id,facility_id,case_id,request_id) REFERENCES synqoria_operations.m14_handover_requests(cell_id,facility_id,case_id,request_id);
CREATE FUNCTION synqoria_operations.m14_receiver_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r synqoria_operations.m14_handover_requests%ROWTYPE;
BEGIN
 PERFORM 1 FROM synqoria_operations.m14_cases WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND case_id=NEW.case_id FOR UPDATE;
 SELECT * INTO r FROM synqoria_operations.m14_handover_requests WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND case_id=NEW.case_id ORDER BY revision DESC LIMIT 1;
 IF NOT FOUND OR r.request_id IS DISTINCT FROM NEW.request_id OR NEW.acknowledged_by IS DISTINCT FROM r.receiver_id
   OR NEW.acknowledged_by IS DISTINCT FROM NULLIF(current_setting('synqoria.m14_actor',true),'')::uuid
   OR ROW(NEW.receiver_id,NEW.receiver_name,NEW.completed_by,NEW.destination_code)
      IS DISTINCT FROM ROW(r.receiver_id,r.receiver_name,r.submitted_by,r.destination_code) THEN
  RAISE EXCEPTION 'm14_receiver_acknowledgement_required';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER m14_receiver_guard BEFORE INSERT ON synqoria_operations.m14_handovers
 FOR EACH ROW EXECUTE FUNCTION synqoria_operations.m14_receiver_guard();
REVOKE ALL ON FUNCTION synqoria_operations.m14_receiver_guard() FROM PUBLIC;
COMMIT;
