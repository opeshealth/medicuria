-- MEDICURIA V1291 (M14, additive): what other departments hand to theatre.
--  * m14_ward_preparations: the ward nurse's "Before theatre" form (3-nurse.html): six ticks, last food and last drink. Add-only, a new check is a new
--    row. Theatre reads it on the case before it confirms the patient ready. It never replaces the theatre readiness review (V082).
--  * m14_theatre_requests: another department asks theatre for a patient (emergency: "Transferred to theatre"). It is not a case: the surgeon books
--    the case, because procedure, side and surgeon are clinical choices. One request per source record. It ends once, booked or closed with a reason.
-- Audit and outbox through m14_audit_events / m14_outbox in the same transaction (M14WardLinkService). FORCE RLS.
BEGIN;
CREATE TABLE medicuria_operations.m14_ward_preparations(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, preparation_id uuid NOT NULL, case_id uuid NOT NULL,
 name_band boolean NOT NULL CHECK(name_band), consent_signed boolean NOT NULL CHECK(consent_signed), site_marked boolean NOT NULL CHECK(site_marked),
 allergies_written boolean NOT NULL CHECK(allergies_written), jewellery_removed boolean NOT NULL CHECK(jewellery_removed), vitals_taken boolean NOT NULL CHECK(vitals_taken),
 last_food_at timestamptz NOT NULL, last_drink_at timestamptz NOT NULL,
 recorded_by uuid NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,preparation_id),
 FOREIGN KEY(cell_id,facility_id,case_id) REFERENCES medicuria_operations.m14_cases(cell_id,facility_id,case_id),
 CONSTRAINT m14_ward_prep_not_future CHECK(last_food_at<=recorded_at+interval '5 minutes' AND last_drink_at<=recorded_at+interval '5 minutes')
);
CREATE INDEX m14_ward_preparations_case ON medicuria_operations.m14_ward_preparations(cell_id,facility_id,case_id,recorded_at);
CREATE FUNCTION medicuria_operations.m14_ward_prep_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_cases c WHERE c.cell_id=NEW.cell_id AND c.facility_id=NEW.facility_id AND c.case_id=NEW.case_id
    AND c.state IN('PROPOSED','BOOKED','PRE_OP_VERIFIED')) THEN RAISE EXCEPTION 'm14_ward_prep_wrong_case_state'; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m14_ward_prep_guard() FROM PUBLIC;
CREATE TRIGGER m14_ward_prep_guard BEFORE INSERT ON medicuria_operations.m14_ward_preparations FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_ward_prep_guard();
CREATE TRIGGER m14_ward_prep_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m14_ward_preparations FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation();
CREATE TRIGGER m14_ward_prep_no_truncate BEFORE TRUNCATE ON medicuria_operations.m14_ward_preparations FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation();

CREATE TABLE medicuria_operations.m14_theatre_requests(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, request_id uuid NOT NULL,
 source varchar(12) NOT NULL CHECK(source IN('EMERGENCY')), source_ref uuid NOT NULL,
 patient_ref varchar(160) NOT NULL CHECK(length(btrim(patient_ref))>0), reason varchar(1000) NOT NULL CHECK(length(btrim(reason))>=3),
 requested_by uuid NOT NULL, requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 closed_by uuid, closed_at timestamptz, close_reason varchar(500), case_id uuid,
 PRIMARY KEY(cell_id,facility_id,request_id),
 UNIQUE(cell_id,facility_id,source,source_ref),
 FOREIGN KEY(cell_id,facility_id,case_id) REFERENCES medicuria_operations.m14_cases(cell_id,facility_id,case_id),
 CONSTRAINT m14_theatre_request_closed CHECK((closed_by IS NULL)=(closed_at IS NULL) AND (closed_by IS NULL)=(case_id IS NULL AND close_reason IS NULL)
  AND (close_reason IS NULL OR length(btrim(close_reason))>=3))
);
CREATE INDEX m14_theatre_requests_open ON medicuria_operations.m14_theatre_requests(cell_id,facility_id,requested_at) WHERE closed_at IS NULL;
CREATE INDEX m14_theatre_requests_case ON medicuria_operations.m14_theatre_requests(cell_id,facility_id,case_id);
-- The request itself never changes; it is ended once.
CREATE FUNCTION medicuria_operations.m14_theatre_request_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF ROW(NEW.cell_id,NEW.facility_id,NEW.request_id,NEW.source,NEW.source_ref,NEW.patient_ref,NEW.reason,NEW.requested_by,NEW.requested_at)
    IS DISTINCT FROM ROW(OLD.cell_id,OLD.facility_id,OLD.request_id,OLD.source,OLD.source_ref,OLD.patient_ref,OLD.reason,OLD.requested_by,OLD.requested_at)
    OR OLD.closed_at IS NOT NULL THEN RAISE EXCEPTION 'm14_theatre_request_closed'; END IF;
 IF NEW.case_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_cases c WHERE c.cell_id=NEW.cell_id AND c.facility_id=NEW.facility_id
    AND c.case_id=NEW.case_id AND c.patient_ref=NEW.patient_ref) THEN RAISE EXCEPTION 'm14_theatre_request_other_patient'; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m14_theatre_request_guard() FROM PUBLIC;
CREATE TRIGGER m14_theatre_request_guard BEFORE UPDATE ON medicuria_operations.m14_theatre_requests FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_theatre_request_guard();
CREATE TRIGGER m14_theatre_request_no_delete BEFORE DELETE ON medicuria_operations.m14_theatre_requests FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation();
CREATE TRIGGER m14_theatre_request_no_truncate BEFORE TRUNCATE ON medicuria_operations.m14_theatre_requests FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation();
-- The ward reads the theatre record of one patient.
CREATE INDEX m14_cases_patient ON medicuria_operations.m14_cases(cell_id,facility_id,patient_ref,created_at);

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['m14_ward_preparations','m14_theatre_requests'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',t);
  EXECUTE format('CREATE POLICY operations_scoped_domain ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',t);
 END LOOP;
END $$;
GRANT SELECT,INSERT ON medicuria_operations.m14_ward_preparations,medicuria_operations.m14_theatre_requests TO medicuria_operations_runtime;
GRANT UPDATE(closed_by,closed_at,close_reason,case_id) ON medicuria_operations.m14_theatre_requests TO medicuria_operations_runtime;
SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
