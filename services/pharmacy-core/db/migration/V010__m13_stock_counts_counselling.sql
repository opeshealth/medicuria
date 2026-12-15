-- M13 pharmacy stock counts and counselling records (drawn pharmacy pages, 5-pharmacy.html). A count freezes the expected
-- quantity per batch/location when it starts (blind counting: expected values stay unreadable until the count is submitted),
-- the server computes the variance, a difference needs a reason before a second person can approve it, and approval applies the
-- variance only through the existing approved maker-checker stock movements and immutable ledger. Counselling is a waiting/done
-- record per patient, optionally tied to one dispense; it never feeds a dispensing decision.
BEGIN;

CREATE TABLE medicuria_pharmacy.stock_counts(
 count_id uuid NOT NULL,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 product_code varchar(80),
 scope_label varchar(120) NOT NULL CHECK(length(btrim(scope_label)) >= 1),
 status varchar(18) NOT NULL CHECK(status IN ('COUNTING','NEEDS_REASONS','WAITING_APPROVAL','APPROVED','REJECTED')),
 started_by uuid NOT NULL,
 started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 submitted_by uuid,
 submitted_at timestamptz,
 decided_by uuid,
 decided_at timestamptz,
 decision_note varchar(400),
 row_version integer NOT NULL DEFAULT 1,
 PRIMARY KEY(cell_id,facility_id,count_id),
 CHECK((status = 'COUNTING') = (submitted_at IS NULL)),
 CHECK(status <> 'WAITING_APPROVAL' OR submitted_at IS NOT NULL),
 CHECK(decided_by IS NULL OR decided_by <> started_by),
 CHECK((status IN ('APPROVED','REJECTED')) = (decided_by IS NOT NULL AND decided_at IS NOT NULL))
);
CREATE FUNCTION medicuria_pharmacy.guard_stock_count() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'stock counts are never deleted' USING ERRCODE = '42501'; END IF;
 IF (NEW.count_id,NEW.cell_id,NEW.facility_id,NEW.product_code,NEW.scope_label,NEW.started_by,NEW.started_at)
    IS DISTINCT FROM (OLD.count_id,OLD.cell_id,OLD.facility_id,OLD.product_code,OLD.scope_label,OLD.started_by,OLD.started_at) THEN
  RAISE EXCEPTION 'count scope is immutable' USING ERRCODE = '23514';
 END IF;
 IF OLD.status IN ('APPROVED','REJECTED') THEN RAISE EXCEPTION 'a decided count never changes' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER stock_counts_guard BEFORE UPDATE OR DELETE ON medicuria_pharmacy.stock_counts
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_stock_count();

CREATE TABLE medicuria_pharmacy.stock_count_lines(
 count_id uuid NOT NULL,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 batch_id uuid NOT NULL,
 location_code varchar(40) NOT NULL CHECK(location_code ~ '^[A-Z0-9_.-]{1,40}$'),
 product_code varchar(80) NOT NULL,
 batch_no varchar(60) NOT NULL,
 expiry_date date NOT NULL,
 unit varchar(20) NOT NULL,
 expected_on_hand numeric(18,4) NOT NULL CHECK(expected_on_hand >= 0),
 counted_on_hand numeric(18,4) CHECK(counted_on_hand >= 0),
 variance numeric(18,4),
 reason_code varchar(40),
 PRIMARY KEY(cell_id,facility_id,count_id,batch_id,location_code),
 FOREIGN KEY(cell_id,facility_id,count_id) REFERENCES medicuria_pharmacy.stock_counts(cell_id,facility_id,count_id),
 FOREIGN KEY(cell_id,facility_id,batch_id) REFERENCES medicuria_pharmacy.batches(cell_id,facility_id,batch_id),
 CHECK((counted_on_hand IS NULL) = (variance IS NULL)),
 CHECK(reason_code IS NULL OR length(btrim(reason_code)) >= 1)
);
CREATE FUNCTION medicuria_pharmacy.guard_count_line() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'count lines are never deleted' USING ERRCODE = '42501'; END IF;
 IF (NEW.count_id,NEW.cell_id,NEW.facility_id,NEW.batch_id,NEW.location_code,NEW.product_code,NEW.batch_no,NEW.expiry_date,NEW.unit,NEW.expected_on_hand)
    IS DISTINCT FROM (OLD.count_id,OLD.cell_id,OLD.facility_id,OLD.batch_id,OLD.location_code,OLD.product_code,OLD.batch_no,OLD.expiry_date,OLD.unit,OLD.expected_on_hand) THEN
  RAISE EXCEPTION 'the frozen expected quantity is immutable' USING ERRCODE = '23514';
 END IF;
 IF OLD.counted_on_hand IS NOT NULL AND NEW.counted_on_hand IS DISTINCT FROM OLD.counted_on_hand THEN
  RAISE EXCEPTION 'a counted quantity is recorded once' USING ERRCODE = '23514';
 END IF;
 IF NEW.variance IS NOT NULL AND NEW.counted_on_hand IS NOT NULL AND NEW.variance <> NEW.counted_on_hand - NEW.expected_on_hand THEN
  RAISE EXCEPTION 'variance is counted minus expected, computed by the service' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER stock_count_lines_guard BEFORE UPDATE OR DELETE ON medicuria_pharmacy.stock_count_lines
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_count_line();

CREATE TABLE medicuria_pharmacy.counselling_records(
 record_id uuid NOT NULL,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 patient_ref uuid NOT NULL,
 dispense_id uuid,
 topic varchar(200) NOT NULL CHECK(length(btrim(topic)) >= 3),
 note varchar(1000),
 status varchar(10) NOT NULL CHECK(status IN ('WAITING','DONE')),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 done_by uuid,
 done_at timestamptz,
 done_note varchar(1000),
 row_version integer NOT NULL DEFAULT 1,
 PRIMARY KEY(cell_id,facility_id,record_id),
 FOREIGN KEY(cell_id,facility_id,dispense_id) REFERENCES medicuria_pharmacy.dispenses(cell_id,facility_id,dispense_id),
 CHECK((status = 'DONE') = (done_by IS NOT NULL AND done_at IS NOT NULL))
);
CREATE FUNCTION medicuria_pharmacy.guard_counselling() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'counselling records are never deleted' USING ERRCODE = '42501'; END IF;
 IF (NEW.record_id,NEW.cell_id,NEW.facility_id,NEW.patient_ref,NEW.dispense_id,NEW.topic,NEW.recorded_by,NEW.recorded_at)
    IS DISTINCT FROM (OLD.record_id,OLD.cell_id,OLD.facility_id,OLD.patient_ref,OLD.dispense_id,OLD.topic,OLD.recorded_by,OLD.recorded_at) THEN
  RAISE EXCEPTION 'counselling identity is immutable' USING ERRCODE = '23514';
 END IF;
 IF OLD.status = 'DONE' THEN RAISE EXCEPTION 'a done counselling record never changes' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER counselling_records_guard BEFORE UPDATE OR DELETE ON medicuria_pharmacy.counselling_records
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_counselling();

CREATE INDEX stock_count_lines_count ON medicuria_pharmacy.stock_count_lines(cell_id,facility_id,count_id);
CREATE INDEX counselling_patient ON medicuria_pharmacy.counselling_records(cell_id,facility_id,patient_ref,recorded_at DESC);
COMMIT;
