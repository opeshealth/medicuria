-- MEDICURIA V620 - M11 laboratory: tests sent to outside laboratories (drawing 6-laboratory.html, "Sent out tests", 17 December 2026).
--
-- lab_outside_laboratories: the hospital's register of outside laboratories (hospital reference data). A laboratory is PROPOSED by one person
--   and APPROVED by a DIFFERENT person (the database refuses approved_by = proposed_by). It is never deleted: removal is a status change
--   (INACTIVE) by an administrator. Identity (name, tests done, telephone) is immutable; a change is a new entry.
-- lab_sendouts: one test of a laboratory order sent out. Status moves TO_SEND -> SENT -> RESULT_RECEIVED -> REVIEWED, or TO_SEND/SENT -> CANCELLED,
--   one version step at a time. Never deleted; identity immutable.
-- lab_sendout_events: APPEND-ONLY record of every step (dispatch with courier and temperature, the outside result as written on their report,
--   the review, the cancellation). The outside result is only ever added, never edited.

CREATE TABLE lab_outside_laboratories (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 outside_lab_id uuid NOT NULL,
 command_id uuid NOT NULL,
 name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
 tests_done text CHECK (tests_done IS NULL OR length(btrim(tests_done)) BETWEEN 1 AND 500),
 telephone text CHECK (telephone IS NULL OR telephone ~ '^[0-9+() .\-]{3,40}$'),
 status text NOT NULL DEFAULT 'PROPOSED' CHECK (status IN ('PROPOSED','ACTIVE','INACTIVE')),
 version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
 proposed_by uuid NOT NULL,
 proposed_at timestamptz NOT NULL,
 approved_by uuid,
 approved_at timestamptz,
 PRIMARY KEY (tenant_id, facility_id, outside_lab_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 CHECK ((approved_by IS NULL) = (approved_at IS NULL)),
 CHECK (approved_by IS NULL OR approved_by <> proposed_by),
 CHECK (status = 'PROPOSED' OR approved_by IS NOT NULL)
);
CREATE UNIQUE INDEX lab_outside_laboratories_name_uq ON lab_outside_laboratories(tenant_id, facility_id, lower(btrim(name))) WHERE status <> 'INACTIVE';
ALTER TABLE lab_outside_laboratories ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_outside_laboratories FORCE ROW LEVEL SECURITY;
REVOKE ALL ON lab_outside_laboratories FROM PUBLIC;

CREATE FUNCTION lab_outside_laboratories_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'outside laboratories are never deleted' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.outside_lab_id,NEW.command_id,NEW.name,NEW.tests_done,NEW.telephone,NEW.proposed_by,NEW.proposed_at)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.outside_lab_id,OLD.command_id,OLD.name,OLD.tests_done,OLD.telephone,OLD.proposed_by,OLD.proposed_at) THEN
  RAISE EXCEPTION 'outside laboratory identity is immutable' USING ERRCODE = '23514';
 END IF;
 IF OLD.approved_by IS NOT NULL AND ROW(NEW.approved_by,NEW.approved_at) IS DISTINCT FROM ROW(OLD.approved_by,OLD.approved_at) THEN
  RAISE EXCEPTION 'approval is recorded once' USING ERRCODE = '23514';
 END IF;
 IF NOT ((OLD.status='PROPOSED' AND NEW.status='ACTIVE') OR (OLD.status IN ('PROPOSED','ACTIVE') AND NEW.status='INACTIVE')) THEN
  RAISE EXCEPTION 'outside laboratory status cannot move from % to %', OLD.status, NEW.status USING ERRCODE = '23514';
 END IF;
 IF NEW.version <> OLD.version + 1 THEN RAISE EXCEPTION 'outside laboratory version must advance by one' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER lab_outside_laboratories_guard BEFORE UPDATE OR DELETE ON lab_outside_laboratories FOR EACH ROW EXECUTE FUNCTION lab_outside_laboratories_guard();

CREATE TABLE lab_sendouts (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 sendout_id uuid NOT NULL,
 command_id uuid NOT NULL,
 sendout_no bigint GENERATED ALWAYS AS IDENTITY,
 order_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 test_text text NOT NULL CHECK (length(btrim(test_text)) BETWEEN 1 AND 200),
 outside_lab_id uuid NOT NULL,
 reason_code text NOT NULL CHECK (reason_code IN ('NOT_DONE_ON_SITE','ANALYZER_OUT_OF_SERVICE','CONFIRMATION','DOCTOR_ASKED')),
 result_due_on date,
 quoted_price numeric(14,2) CHECK (quoted_price IS NULL OR quoted_price >= 0),
 status text NOT NULL DEFAULT 'TO_SEND' CHECK (status IN ('TO_SEND','SENT','RESULT_RECEIVED','REVIEWED','CANCELLED')),
 version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
 requested_by uuid NOT NULL,
 requested_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, sendout_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, order_id) REFERENCES lab_orders(tenant_id, facility_id, order_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 FOREIGN KEY (tenant_id, facility_id, outside_lab_id) REFERENCES lab_outside_laboratories(tenant_id, facility_id, outside_lab_id)
);
CREATE INDEX lab_sendouts_status_idx ON lab_sendouts(tenant_id, facility_id, status, requested_at DESC);
CREATE INDEX lab_sendouts_order_idx ON lab_sendouts(tenant_id, facility_id, order_id);
CREATE INDEX lab_sendouts_patient_idx ON lab_sendouts(tenant_id, patient_id);
CREATE INDEX lab_sendouts_lab_idx ON lab_sendouts(tenant_id, facility_id, outside_lab_id);
ALTER TABLE lab_sendouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_sendouts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON lab_sendouts FROM PUBLIC;

CREATE FUNCTION lab_sendouts_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'send-outs are never deleted' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.sendout_id,NEW.command_id,NEW.sendout_no,NEW.order_id,NEW.patient_id,NEW.test_text,NEW.outside_lab_id,
        NEW.reason_code,NEW.result_due_on,NEW.quoted_price,NEW.requested_by,NEW.requested_at)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.sendout_id,OLD.command_id,OLD.sendout_no,OLD.order_id,OLD.patient_id,OLD.test_text,OLD.outside_lab_id,
        OLD.reason_code,OLD.result_due_on,OLD.quoted_price,OLD.requested_by,OLD.requested_at) THEN
  RAISE EXCEPTION 'send-out identity is immutable' USING ERRCODE = '23514';
 END IF;
 IF NOT ((OLD.status='TO_SEND' AND NEW.status IN ('SENT','CANCELLED'))
      OR (OLD.status='SENT' AND NEW.status IN ('RESULT_RECEIVED','CANCELLED'))
      OR (OLD.status='RESULT_RECEIVED' AND NEW.status='REVIEWED')) THEN
  RAISE EXCEPTION 'send-out status cannot move from % to %', OLD.status, NEW.status USING ERRCODE = '23514';
 END IF;
 IF NEW.version <> OLD.version + 1 THEN RAISE EXCEPTION 'send-out version must advance by one' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER lab_sendouts_guard BEFORE UPDATE OR DELETE ON lab_sendouts FOR EACH ROW EXECUTE FUNCTION lab_sendouts_guard();

CREATE TABLE lab_sendout_events (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 event_id uuid NOT NULL,
 command_id uuid NOT NULL,
 sendout_id uuid NOT NULL,
 event_kind text NOT NULL CHECK (event_kind IN ('DISPATCHED','RESULT_RECEIVED','REVIEWED','CANCELLED')),
 courier_name text CHECK (courier_name IS NULL OR length(btrim(courier_name)) BETWEEN 1 AND 120),
 transport_temperature text CHECK (transport_temperature IS NULL OR transport_temperature IN ('COLD_2_8','ROOM','FROZEN')),
 container_count integer CHECK (container_count IS NULL OR container_count BETWEEN 1 AND 99),
 result_text text CHECK (result_text IS NULL OR length(btrim(result_text)) BETWEEN 1 AND 2000),
 their_report_no text CHECK (their_report_no IS NULL OR length(btrim(their_report_no)) BETWEEN 1 AND 80),
 report_matches boolean,
 note text CHECK (note IS NULL OR length(btrim(note)) BETWEEN 1 AND 500),
 performed_by uuid NOT NULL,
 performed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, event_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, sendout_id) REFERENCES lab_sendouts(tenant_id, facility_id, sendout_id),
 CHECK (event_kind <> 'DISPATCHED' OR (courier_name IS NOT NULL AND transport_temperature IS NOT NULL)),
 CHECK (event_kind <> 'RESULT_RECEIVED' OR result_text IS NOT NULL),
 CHECK (event_kind <> 'REVIEWED' OR report_matches IS TRUE),
 CHECK (event_kind <> 'CANCELLED' OR note IS NOT NULL)
);
CREATE INDEX lab_sendout_events_sendout_idx ON lab_sendout_events(tenant_id, facility_id, sendout_id, performed_at);
ALTER TABLE lab_sendout_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_sendout_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON lab_sendout_events FROM PUBLIC;
CREATE TRIGGER lab_sendout_events_append_only BEFORE UPDATE OR DELETE ON lab_sendout_events FOR EACH ROW EXECUTE FUNCTION lab_append_only_guard();
