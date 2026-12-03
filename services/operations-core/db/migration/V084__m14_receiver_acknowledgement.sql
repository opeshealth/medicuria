-- Existing completed handovers retain their original evidence. New receipts require an authenticated receiver.
-- WHO Surgical Safety Checklist sign-out (already gated by V083) feeds an SBAR handover with one named accountable receiver,
-- read-back by that receiver (Joint Commission NPSG.02.05.01, now PC.02.02.01) and an audited, reasoned reassignment.
-- The clinical text is written by the clinician; nothing here generates or defaults it.
BEGIN;
CREATE TABLE medicuria_operations.m14_handover_requests (
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, case_id uuid NOT NULL,
 request_id uuid NOT NULL, revision bigint NOT NULL CHECK (revision>0), submitted_by uuid NOT NULL,
 receiver_id uuid NOT NULL CHECK (receiver_id<>submitted_by), receiver_name varchar(200) NOT NULL,
 destination_code varchar(80) NOT NULL, submitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 situation varchar(1000) NOT NULL CHECK(length(btrim(situation))>0), background varchar(1000) NOT NULL CHECK(length(btrim(background))>0),
 assessment varchar(1000) NOT NULL CHECK(length(btrim(assessment))>0), recommendation varchar(1000) NOT NULL CHECK(length(btrim(recommendation))>0),
 reassign_reason varchar(500),
 CONSTRAINT m14_request_reassign_reason CHECK((revision=1 AND reassign_reason IS NULL) OR (revision>1 AND length(btrim(COALESCE(reassign_reason,'')))>=8)),
 PRIMARY KEY(cell_id,facility_id,case_id,request_id), UNIQUE(cell_id,facility_id,case_id,revision),
 FOREIGN KEY(cell_id,facility_id,case_id) REFERENCES medicuria_operations.m14_cases(cell_id,facility_id,case_id)
);
ALTER TABLE medicuria_operations.m14_handover_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.m14_handover_requests FORCE ROW LEVEL SECURITY;
CREATE POLICY m14_handover_scope ON medicuria_operations.m14_handover_requests TO medicuria_operations_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid
   AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid
   AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid
   AND submitted_by=NULLIF(current_setting('medicuria.m14_actor',true),'')::uuid);
REVOKE ALL ON medicuria_operations.m14_handover_requests FROM PUBLIC;
GRANT SELECT,INSERT ON medicuria_operations.m14_handover_requests TO medicuria_operations_runtime;
CREATE INDEX m14_request_receiver ON medicuria_operations.m14_handover_requests(cell_id,facility_id,receiver_id);
-- The roster (workforce_grants, written only by the identity issuer) is the single source for "current, active and on shift here".
CREATE FUNCTION medicuria_operations.m14_receiver_on_shift(c uuid,f uuid,who uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM medicuria_operations.workforce_grants g WHERE g.cell_id=c AND g.facility_id=f AND g.actor_id=who AND g.active
  AND 'm14:receive'=ANY(g.permissions) AND g.shift_from<=clock_timestamp() AND g.shift_until>clock_timestamp() AND g.valid_until>clock_timestamp())
$$;
REVOKE ALL ON FUNCTION medicuria_operations.m14_receiver_on_shift(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_operations.m14_receiver_on_shift(uuid,uuid,uuid) TO medicuria_operations_runtime;
-- Serialize independent request and receipt writers on the same case, including older clients.
CREATE FUNCTION medicuria_operations.m14_request_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE latest bigint;
BEGIN
 PERFORM 1 FROM medicuria_operations.m14_cases WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND case_id=NEW.case_id AND state='RECOVERY' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'm14_handover_wrong_case_state'; END IF;
 SELECT COALESCE(max(revision),0) INTO latest FROM medicuria_operations.m14_handover_requests
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND case_id=NEW.case_id;
 IF NEW.revision<>latest+1 THEN RAISE EXCEPTION 'm14_stale_handover_request'; END IF;
 -- nobody who has sent this handover may later be named as its receiver, so a colleague cannot route it back to the sender
 IF EXISTS(SELECT 1 FROM medicuria_operations.m14_handover_requests p WHERE p.cell_id=NEW.cell_id AND p.facility_id=NEW.facility_id
    AND p.case_id=NEW.case_id AND p.submitted_by=NEW.receiver_id) THEN RAISE EXCEPTION 'm14_independent_receiver_required'; END IF;
 IF NOT medicuria_operations.m14_receiver_on_shift(NEW.cell_id,NEW.facility_id,NEW.receiver_id) THEN RAISE EXCEPTION 'm14_receiver_not_on_shift'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER m14_request_current BEFORE INSERT ON medicuria_operations.m14_handover_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_request_guard();
REVOKE ALL ON FUNCTION medicuria_operations.m14_request_guard() FROM PUBLIC;
CREATE TRIGGER m14_request_eligibility BEFORE INSERT ON medicuria_operations.m14_handover_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_handover_guard();
CREATE TRIGGER m14_request_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m14_handover_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation();

ALTER TABLE medicuria_operations.m14_handovers ADD COLUMN request_id uuid, ADD COLUMN acknowledged_by uuid,
 ADD COLUMN identity_confirmed boolean, ADD COLUMN read_back varchar(1000),
 ADD CONSTRAINT m14_handover_read_back CHECK(request_id IS NULL OR (acknowledged_by IS NOT NULL AND identity_confirmed IS TRUE AND length(btrim(COALESCE(read_back,'')))>0)),
 ADD FOREIGN KEY (cell_id,facility_id,case_id,request_id) REFERENCES medicuria_operations.m14_handover_requests(cell_id,facility_id,case_id,request_id);
CREATE FUNCTION medicuria_operations.m14_receiver_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r medicuria_operations.m14_handover_requests%ROWTYPE;
BEGIN
 PERFORM 1 FROM medicuria_operations.m14_cases WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND case_id=NEW.case_id FOR UPDATE;
 SELECT * INTO r FROM medicuria_operations.m14_handover_requests WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND case_id=NEW.case_id ORDER BY revision DESC LIMIT 1;
 IF NOT FOUND OR r.request_id IS DISTINCT FROM NEW.request_id OR NEW.acknowledged_by IS DISTINCT FROM r.receiver_id
   OR NEW.acknowledged_by IS DISTINCT FROM NULLIF(current_setting('medicuria.m14_actor',true),'')::uuid
   OR ROW(NEW.receiver_id,NEW.receiver_name,NEW.completed_by,NEW.destination_code)
      IS DISTINCT FROM ROW(r.receiver_id,r.receiver_name,r.submitted_by,r.destination_code) THEN
  RAISE EXCEPTION 'm14_receiver_acknowledgement_required';
 END IF;
 IF NOT medicuria_operations.m14_receiver_on_shift(NEW.cell_id,NEW.facility_id,NEW.acknowledged_by) THEN RAISE EXCEPTION 'm14_receiver_not_on_shift'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER m14_receiver_guard BEFORE INSERT ON medicuria_operations.m14_handovers
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_receiver_guard();
REVOKE ALL ON FUNCTION medicuria_operations.m14_receiver_guard() FROM PUBLIC;
COMMIT;
