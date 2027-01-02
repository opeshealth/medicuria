-- MEDICURIA M13 V1586 (additive): a medicine sold at the counter without a prescription (owner, 2 January 2027).
--  1. counter_sale_marks: the mark "sold without a prescription" of a medicine. Each change is a new row with its reason, person and job; the earlier one is
--     REPLACED, never removed. Where the hospital asks for a second person (off as shipped), a new mark waits for somebody else. Taking a mark off needs one.
--  2. counter_sales and counter_sale_lines: a sale to somebody who is not a patient here. WAITING_PAYMENT, PAID_READY, HANDED_OVER, CANCELLED, EXPIRED.
--     No amount is kept: price, bill and money belong to billing (M19); only the bill's number and what billing last answered are noted.
--  3. counter_sale_returns: what came back after the hand-over, whole or in part, with the reason and the person. Rows are only added. It goes to a quarantine
--     place, never to the shelf; from there the existing stock transfer, with its own second person, decides. The money goes back through the cashier.
--  4. stock_ledger: the entries COUNTER_SALE and SALE_RETURN. The balance goes down in the transaction of the hand-over and up in that of the return, by the
--     ledger like every other movement.
-- What the database holds by itself, whatever the service sends:
--  * the hospital's settings are read here and stamped on the sale (payment first, most of one medicine, name needed, expiry, the jobs that sell);
--  * only a marked medicine is sold, and never one that is or ever was controlled: the codes of the medicine are checked in this very transaction
--    (medicine_code_checks, V1582), when it is sold and again when it is handed over;
--  * no hand-over before the payment where the hospital asks for it, none without a bill or with a cancelled one, from a batch out of use, out of date or in a quarantine place,
--    nor of another quantity than was sold; a handed-over, cancelled or expired sale does not change any more;
--  * no return while the hospital takes none back, after its days are over, by a job it did not pick, of more than was sold, or to a place medicine is given from.
-- An open sale holds no reservation: a prescription goes first. The service counts what other open sales hold before it sells.
-- The runtime grants and the scope policies are in R014. Undo: undo/U1586__m13_counter_sale.sql.
BEGIN;
-- The value in force of one DISPENSING setting; NULL while the hospital has none, and the value shipped applies.
CREATE FUNCTION medicuria_pharmacy.dispensing_setting(c uuid,f uuid,k text) RETURNS jsonb LANGUAGE sql STABLE AS $f$
 SELECT (SELECT v.body FROM medicuria_pharmacy.governed_config_versions v
  WHERE v.cell_id = c AND v.facility_id = f AND v.kind = 'DISPENSING' AND v.config_key = k AND v.status = 'ACTIVE' LIMIT 1)
$f$;
CREATE FUNCTION medicuria_pharmacy.counter_sale_on(c uuid,f uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT coalesce((medicuria_pharmacy.dispensing_setting(c,f,'COUNTER_SALE_ON')->>'required')::boolean,true)
$f$;
-- who: SELLERS, MARKERS or RETURNERS. While the hospital picked nobody for returns, the jobs that sell take them.
CREATE FUNCTION medicuria_pharmacy.counter_sale_jobs(c uuid,f uuid,who text) RETURNS text LANGUAGE sql STABLE AS $f$
 SELECT coalesce((SELECT string_agg(j.code,',' ORDER BY j.code) FROM jsonb_array_elements_text(medicuria_pharmacy.dispensing_setting(c,f,'COUNTER_SALE_'||who)->'codes') AS j(code)),
  (SELECT string_agg(j.code,',' ORDER BY j.code) FROM jsonb_array_elements_text(CASE WHEN who = 'RETURNERS' THEN medicuria_pharmacy.dispensing_setting(c,f,'COUNTER_SALE_SELLERS')->'codes' END) AS j(code)),
  CASE WHEN who IN ('SELLERS','RETURNERS') THEN 'JOB_HEAD_PHARMACIST,JOB_PHARMACIST,JOB_PHARMACY_TECHNICIAN' WHEN who = 'MARKERS' THEN 'JOB_HEAD_PHARMACIST,JOB_PHARMACIST' END)
$f$;

-- 1 ---------------------------------------------------------------------------------------------------------------
CREATE TABLE medicuria_pharmacy.counter_sale_marks(
 mark_id uuid NOT NULL,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 product_code varchar(80) NOT NULL CHECK(product_code ~ '^[A-Z0-9_.-]{1,80}$'),
 sold boolean NOT NULL,
 reason varchar(300) NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 3 AND 300),
 state varchar(8) NOT NULL CHECK(state IN ('WAITING','IN_FORCE','REFUSED','REPLACED')),
 second_person_needed boolean NOT NULL,
 marker_jobs text NOT NULL,
 asked_by uuid NOT NULL,
 asked_as varchar(40) NOT NULL,
 asked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 command_id uuid NOT NULL,
 decided_by uuid,
 decided_as varchar(40),
 decided_at timestamptz,
 decision_note varchar(300),
 PRIMARY KEY(cell_id,facility_id,mark_id),
 CHECK((decided_by IS NULL) = (decided_at IS NULL) AND (decided_by IS NULL) = (decided_as IS NULL)),
 CHECK(state <> 'WAITING' OR decided_by IS NULL),
 CONSTRAINT counter_sale_mark_job CHECK(asked_as = ANY(string_to_array(marker_jobs,','))),
 -- The person who asked may only take the wish back.
 CONSTRAINT counter_sale_mark_second_person CHECK(NOT second_person_needed OR state IN ('WAITING','REFUSED') OR (decided_by IS NOT NULL AND decided_by <> asked_by))
);
CREATE UNIQUE INDEX counter_sale_mark_in_force ON medicuria_pharmacy.counter_sale_marks(cell_id,facility_id,product_code) WHERE state = 'IN_FORCE';
CREATE UNIQUE INDEX counter_sale_mark_waiting ON medicuria_pharmacy.counter_sale_marks(cell_id,facility_id,product_code) WHERE state = 'WAITING';
CREATE FUNCTION medicuria_pharmacy.guard_counter_sale_mark() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'a mark is never deleted' USING ERRCODE = '42501'; END IF;
 IF TG_OP = 'INSERT' THEN
  NEW.marker_jobs := medicuria_pharmacy.counter_sale_jobs(NEW.cell_id,NEW.facility_id,'MARKERS');
  NEW.second_person_needed := NEW.sold AND coalesce((medicuria_pharmacy.dispensing_setting(NEW.cell_id,NEW.facility_id,'COUNTER_SALE_MARK_SECOND_PERSON')->>'required')::boolean,false);
  IF NEW.state <> (CASE WHEN NEW.second_person_needed THEN 'WAITING' ELSE 'IN_FORCE' END) OR NEW.decided_by IS NOT NULL THEN
   RAISE EXCEPTION 'a mark starts as the hospital''s setting says' USING ERRCODE = '23514';
  END IF;
 ELSE
  IF (NEW.mark_id,NEW.cell_id,NEW.facility_id,NEW.product_code,NEW.sold,NEW.reason,NEW.second_person_needed,NEW.marker_jobs,NEW.asked_by,NEW.asked_as,NEW.asked_at,NEW.command_id)
   IS DISTINCT FROM (OLD.mark_id,OLD.cell_id,OLD.facility_id,OLD.product_code,OLD.sold,OLD.reason,OLD.second_person_needed,OLD.marker_jobs,OLD.asked_by,OLD.asked_as,OLD.asked_at,OLD.command_id)
   OR NOT ((OLD.state,NEW.state) IN (('WAITING','IN_FORCE'),('WAITING','REFUSED'),('IN_FORCE','REPLACED'))) THEN
   RAISE EXCEPTION 'a mark is decided once and replaced, never changed' USING ERRCODE = '42501';
  END IF;
  IF OLD.state = 'IN_FORCE' AND (NEW.decided_by,NEW.decided_as,NEW.decided_at,NEW.decision_note) IS DISTINCT FROM (OLD.decided_by,OLD.decided_as,OLD.decided_at,OLD.decision_note) THEN
   RAISE EXCEPTION 'a mark is decided once and replaced, never changed' USING ERRCODE = '42501';
  END IF;
  IF NEW.state = 'IN_FORCE' AND NOT coalesce(NEW.decided_as = ANY(string_to_array(medicuria_pharmacy.counter_sale_jobs(NEW.cell_id,NEW.facility_id,'MARKERS'),',')),false) THEN
   RAISE EXCEPTION 'this job does not mark medicines' USING ERRCODE = '42501';
  END IF;
 END IF;
 IF NEW.sold AND NEW.state IN ('WAITING','IN_FORCE') AND medicuria_pharmacy.medicine_needs_two(NEW.cell_id,NEW.facility_id,NEW.product_code) THEN
  RAISE EXCEPTION 'a controlled medicine is never sold without a prescription' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER counter_sale_marks_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_pharmacy.counter_sale_marks
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_counter_sale_mark();

-- 2 ---------------------------------------------------------------------------------------------------------------
CREATE TABLE medicuria_pharmacy.counter_sales(
 sale_id uuid NOT NULL,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 reference varchar(20) NOT NULL,
 customer_name varchar(120) CHECK(customer_name IS NULL OR char_length(btrim(customer_name)) >= 2),
 customer_phone varchar(40),
 state varchar(15) NOT NULL CHECK(state IN ('WAITING_PAYMENT','PAID_READY','HANDED_OVER','CANCELLED','EXPIRED')),
 created_by uuid NOT NULL,
 sold_as varchar(40) NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 command_id uuid NOT NULL,
 -- Stamped from the hospital's settings when the sale is written; a later change of a setting does not change it.
 seller_jobs text NOT NULL,
 payment_required boolean NOT NULL,
 name_required boolean NOT NULL,
 max_quantity integer NOT NULL,
 expires_at timestamptz NOT NULL,
 -- What billing said last. told_at: the bill exists there.
 billing_state varchar(9) CHECK(billing_state IS NULL OR billing_state IN ('NOT_PAID','PART_PAID','PAID','CANCELLED')),
 told_at timestamptz,
 checked_at timestamptz,
 invoice_id varchar(80),
 invoice_number varchar(80),
 billing_refusal varchar(80),
 billing_refusal_details text[],
 paid_at timestamptz,
 handed_over_by uuid,
 handed_over_as varchar(40),
 handed_over_at timestamptz,
 hand_over_jobs text,
 ended_by uuid,
 ended_at timestamptz,
 cancel_reason varchar(240),
 PRIMARY KEY(cell_id,facility_id,sale_id),
 CONSTRAINT counter_sales_seller CHECK(sold_as = ANY(string_to_array(seller_jobs,','))),
 CONSTRAINT counter_sales_name CHECK(NOT name_required OR customer_name IS NOT NULL),
 CONSTRAINT counter_sales_told CHECK((told_at IS NULL) = (billing_state IS NULL)),
 CONSTRAINT counter_sales_paid CHECK(state <> 'PAID_READY' OR paid_at IS NOT NULL),
 CONSTRAINT counter_sales_handed_over CHECK((state = 'HANDED_OVER') = (handed_over_by IS NOT NULL) AND (handed_over_by IS NULL) = (handed_over_at IS NULL)
  AND (handed_over_by IS NULL) = (handed_over_as IS NULL)),
 CONSTRAINT counter_sales_payment_first CHECK(state <> 'HANDED_OVER' OR (told_at IS NOT NULL AND (paid_at IS NOT NULL OR NOT payment_required))),
 CONSTRAINT counter_sales_hand_over_job CHECK(handed_over_as IS NULL OR coalesce(handed_over_as = ANY(string_to_array(hand_over_jobs,',')),false)),
 CONSTRAINT counter_sales_ended CHECK((state IN ('CANCELLED','EXPIRED')) = (ended_at IS NOT NULL) AND (ended_at IS NULL) = (ended_by IS NULL)
  AND (state <> 'CANCELLED' OR char_length(btrim(cancel_reason)) >= 3))
);
CREATE INDEX counter_sales_latest ON medicuria_pharmacy.counter_sales(cell_id,facility_id,created_at DESC);
CREATE INDEX counter_sales_open ON medicuria_pharmacy.counter_sales(cell_id,facility_id,expires_at) WHERE state IN ('WAITING_PAYMENT','PAID_READY');
CREATE TABLE medicuria_pharmacy.counter_sale_lines(
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 sale_id uuid NOT NULL,
 line_no integer NOT NULL CHECK(line_no BETWEEN 1 AND 100),
 product_code varchar(80) NOT NULL CHECK(product_code ~ '^[A-Z0-9_.-]{1,80}$'),
 medicine_name varchar(160) NOT NULL CHECK(char_length(btrim(medicine_name)) >= 1),
 unit varchar(20) NOT NULL CHECK(unit ~ '^[A-Za-z0-9_.-]{1,20}$'),
 quantity integer NOT NULL CHECK(quantity > 0),
 mark_id uuid NOT NULL,
 PRIMARY KEY(cell_id,facility_id,sale_id,line_no),
 -- One line for a medicine, so that two lines cannot pass the most of one medicine.
 UNIQUE(cell_id,facility_id,sale_id,product_code),
 FOREIGN KEY(cell_id,facility_id,sale_id) REFERENCES medicuria_pharmacy.counter_sales(cell_id,facility_id,sale_id),
 FOREIGN KEY(cell_id,facility_id,mark_id) REFERENCES medicuria_pharmacy.counter_sale_marks(cell_id,facility_id,mark_id)
);
CREATE INDEX counter_sale_lines_mark ON medicuria_pharmacy.counter_sale_lines(cell_id,facility_id,mark_id);
CREATE FUNCTION medicuria_pharmacy.guard_counter_sale() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'a counter sale is never deleted' USING ERRCODE = '42501'; END IF;
 IF TG_OP = 'INSERT' THEN
  IF NOT medicuria_pharmacy.counter_sale_on(NEW.cell_id,NEW.facility_id) THEN RAISE EXCEPTION 'counter sales are switched off' USING ERRCODE = '23514'; END IF;
  IF NEW.state <> 'WAITING_PAYMENT' OR NEW.told_at IS NOT NULL OR NEW.paid_at IS NOT NULL THEN RAISE EXCEPTION 'a counter sale starts waiting for its payment' USING ERRCODE = '23514'; END IF;
  NEW.created_at := clock_timestamp();
  NEW.seller_jobs := medicuria_pharmacy.counter_sale_jobs(NEW.cell_id,NEW.facility_id,'SELLERS');
  NEW.payment_required := coalesce((medicuria_pharmacy.dispensing_setting(NEW.cell_id,NEW.facility_id,'COUNTER_SALE_PAY_FIRST')->>'required')::boolean,true);
  NEW.name_required := coalesce((medicuria_pharmacy.dispensing_setting(NEW.cell_id,NEW.facility_id,'COUNTER_SALE_NAME_REQUIRED')->>'required')::boolean,false);
  NEW.max_quantity := coalesce((medicuria_pharmacy.dispensing_setting(NEW.cell_id,NEW.facility_id,'COUNTER_SALE_MAX_QUANTITY')->>'count')::integer,10);
  NEW.expires_at := NEW.created_at + make_interval(hours => coalesce((medicuria_pharmacy.dispensing_setting(NEW.cell_id,NEW.facility_id,'COUNTER_SALE_EXPIRY_HOURS')->>'count')::integer,24));
  RETURN NEW;
 END IF;
 IF (NEW.sale_id,NEW.cell_id,NEW.facility_id,NEW.reference,NEW.customer_name,NEW.customer_phone,NEW.created_by,NEW.sold_as,NEW.created_at,NEW.command_id,NEW.seller_jobs,NEW.payment_required,
     NEW.name_required,NEW.max_quantity,NEW.expires_at)
  IS DISTINCT FROM (OLD.sale_id,OLD.cell_id,OLD.facility_id,OLD.reference,OLD.customer_name,OLD.customer_phone,OLD.created_by,OLD.sold_as,OLD.created_at,OLD.command_id,OLD.seller_jobs,OLD.payment_required,
     OLD.name_required,OLD.max_quantity,OLD.expires_at) OR (OLD.told_at IS NOT NULL AND NEW.told_at IS DISTINCT FROM OLD.told_at) THEN
  RAISE EXCEPTION 'what was sold does not change' USING ERRCODE = '42501';
 END IF;
 IF NEW.state <> OLD.state AND NOT ((OLD.state,NEW.state) IN (('WAITING_PAYMENT','PAID_READY'),('WAITING_PAYMENT','HANDED_OVER'),('WAITING_PAYMENT','CANCELLED'),('WAITING_PAYMENT','EXPIRED'),
   ('PAID_READY','WAITING_PAYMENT'),('PAID_READY','HANDED_OVER'),('PAID_READY','CANCELLED'))) THEN
  RAISE EXCEPTION 'invalid counter sale transition % -> %',OLD.state,NEW.state USING ERRCODE = '23514';
 END IF;
 IF OLD.state IN ('HANDED_OVER','CANCELLED','EXPIRED') AND (NEW.paid_at,NEW.handed_over_by,NEW.handed_over_as,NEW.handed_over_at,NEW.hand_over_jobs,NEW.ended_by,NEW.ended_at,NEW.cancel_reason)
   IS DISTINCT FROM (OLD.paid_at,OLD.handed_over_by,OLD.handed_over_as,OLD.handed_over_at,OLD.hand_over_jobs,OLD.ended_by,OLD.ended_at,OLD.cancel_reason) THEN
  RAISE EXCEPTION 'a closed counter sale does not change' USING ERRCODE = '42501';
 END IF;
 IF NEW.state = 'EXPIRED' AND OLD.state <> 'EXPIRED' AND NEW.expires_at > clock_timestamp() THEN RAISE EXCEPTION 'this counter sale has not expired' USING ERRCODE = '23514'; END IF;
 IF NEW.state = 'EXPIRED' AND OLD.state <> 'EXPIRED' AND NEW.billing_state IS DISTINCT FROM 'CANCELLED' THEN
  RAISE EXCEPTION 'a counter sale ends after its bill is cancelled' USING ERRCODE = '23514';
 END IF;
 IF NEW.state = 'HANDED_OVER' AND OLD.state <> 'HANDED_OVER' THEN
  -- Afterwards billing may still give money back; at the hand-over itself the bill stands.
  IF NEW.billing_state = 'CANCELLED' THEN RAISE EXCEPTION 'the bill of this counter sale is cancelled' USING ERRCODE = '23514'; END IF;
  NEW.hand_over_jobs := medicuria_pharmacy.counter_sale_jobs(NEW.cell_id,NEW.facility_id,'SELLERS');
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER counter_sales_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_pharmacy.counter_sales
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_counter_sale();
CREATE FUNCTION medicuria_pharmacy.guard_counter_sale_line() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE s medicuria_pharmacy.counter_sales%ROWTYPE;
BEGIN
 SELECT * INTO s FROM medicuria_pharmacy.counter_sales WHERE cell_id = NEW.cell_id AND facility_id = NEW.facility_id AND sale_id = NEW.sale_id;
 IF NOT FOUND OR s.state <> 'WAITING_PAYMENT' OR s.told_at IS NOT NULL THEN RAISE EXCEPTION 'lines are written with their sale' USING ERRCODE = '23514'; END IF;
 IF NEW.quantity > s.max_quantity THEN RAISE EXCEPTION 'more than one counter sale may hold of a medicine' USING ERRCODE = '23514'; END IF;
 IF medicuria_pharmacy.medicine_needs_two(NEW.cell_id,NEW.facility_id,NEW.product_code) THEN
  RAISE EXCEPTION 'a controlled medicine is never sold without a prescription' USING ERRCODE = '23514';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_pharmacy.counter_sale_marks k JOIN medicuria_pharmacy.medicine_code_checks c ON c.cell_id = k.cell_id AND c.facility_id = k.facility_id
   AND c.product_code = NEW.product_code AND c.written_in = pg_current_xact_id_if_assigned() AND k.product_code = ANY(c.codes)
   WHERE k.cell_id = NEW.cell_id AND k.facility_id = NEW.facility_id AND k.mark_id = NEW.mark_id AND k.state = 'IN_FORCE' AND k.sold) THEN
  RAISE EXCEPTION 'this medicine is not marked as sold without a prescription' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER counter_sale_lines_guard BEFORE INSERT ON medicuria_pharmacy.counter_sale_lines
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_counter_sale_line();
CREATE TRIGGER counter_sale_lines_append_only BEFORE UPDATE OR DELETE ON medicuria_pharmacy.counter_sale_lines
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.forbid_mutation();

-- 3 ---------------------------------------------------------------------------------------------------------------
-- One row for each line that came back in one return. Nothing says which box it was, so the service books it on the batches the line was given from.
CREATE TABLE medicuria_pharmacy.counter_sale_returns(
 return_id uuid NOT NULL,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 sale_id uuid NOT NULL,
 line_no integer NOT NULL,
 quantity integer NOT NULL CHECK(quantity > 0),
 location_code varchar(40) NOT NULL,
 reason varchar(240) NOT NULL CHECK(char_length(btrim(reason)) >= 3),
 returned_by uuid NOT NULL,
 returned_as varchar(40) NOT NULL,
 returned_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 command_id uuid NOT NULL,
 -- Stamped from the hospital's settings when the return is written.
 return_jobs text NOT NULL,
 days_allowed integer NOT NULL,
 PRIMARY KEY(cell_id,facility_id,return_id),
 UNIQUE(cell_id,facility_id,sale_id,line_no,command_id),
 CONSTRAINT counter_sale_returns_job CHECK(returned_as = ANY(string_to_array(return_jobs,','))),
 FOREIGN KEY(cell_id,facility_id,sale_id,line_no) REFERENCES medicuria_pharmacy.counter_sale_lines(cell_id,facility_id,sale_id,line_no)
);
CREATE FUNCTION medicuria_pharmacy.guard_counter_sale_return() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE s medicuria_pharmacy.counter_sales%ROWTYPE; sold integer; back bigint;
BEGIN
 IF NOT coalesce((medicuria_pharmacy.dispensing_setting(NEW.cell_id,NEW.facility_id,'COUNTER_SALE_RETURNS_ON')->>'required')::boolean,true) THEN
  RAISE EXCEPTION 'this hospital takes no counter sale back' USING ERRCODE = '23514';
 END IF;
 NEW.returned_at := clock_timestamp();
 NEW.return_jobs := medicuria_pharmacy.counter_sale_jobs(NEW.cell_id,NEW.facility_id,'RETURNERS');
 NEW.days_allowed := coalesce((medicuria_pharmacy.dispensing_setting(NEW.cell_id,NEW.facility_id,'COUNTER_SALE_RETURN_DAYS')->>'count')::integer,7);
 -- The sale is locked: two returns of one sale are counted one after the other.
 SELECT * INTO s FROM medicuria_pharmacy.counter_sales WHERE cell_id = NEW.cell_id AND facility_id = NEW.facility_id AND sale_id = NEW.sale_id FOR UPDATE;
 IF NOT FOUND OR s.state <> 'HANDED_OVER' THEN RAISE EXCEPTION 'only a medicine that was handed over comes back' USING ERRCODE = '23514'; END IF;
 IF s.handed_over_at + make_interval(days => NEW.days_allowed) <= NEW.returned_at THEN RAISE EXCEPTION 'the days to bring this sale back are over' USING ERRCODE = '23514'; END IF;
 IF NOT medicuria_pharmacy.is_quarantine_place(NEW.cell_id,NEW.facility_id,NEW.location_code) THEN
  RAISE EXCEPTION 'a returned counter sale enters a quarantine place only' USING ERRCODE = '23514';
 END IF;
 SELECT l.quantity INTO sold FROM medicuria_pharmacy.counter_sale_lines l
  WHERE l.cell_id = NEW.cell_id AND l.facility_id = NEW.facility_id AND l.sale_id = NEW.sale_id AND l.line_no = NEW.line_no;
 SELECT coalesce(sum(r.quantity),0) INTO back FROM medicuria_pharmacy.counter_sale_returns r
  WHERE r.cell_id = NEW.cell_id AND r.facility_id = NEW.facility_id AND r.sale_id = NEW.sale_id AND r.line_no = NEW.line_no;
 IF sold IS NULL OR back + NEW.quantity > sold THEN RAISE EXCEPTION 'more comes back than was sold' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER counter_sale_returns_guard BEFORE INSERT ON medicuria_pharmacy.counter_sale_returns
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_counter_sale_return();
CREATE TRIGGER counter_sale_returns_append_only BEFORE UPDATE OR DELETE ON medicuria_pharmacy.counter_sale_returns
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.forbid_mutation();

-- 4 ---------------------------------------------------------------------------------------------------------------
ALTER TABLE medicuria_pharmacy.stock_ledger
 ADD COLUMN counter_sale_id uuid,
 ADD COLUMN counter_sale_line integer,
 ADD COLUMN counter_sale_return_id uuid,
 ADD CONSTRAINT stock_ledger_counter_sale_return_fk FOREIGN KEY(cell_id,facility_id,counter_sale_return_id) REFERENCES medicuria_pharmacy.counter_sale_returns(cell_id,facility_id,return_id),
 ADD CONSTRAINT stock_ledger_counter_sale_return_link CHECK((entry_type = 'SALE_RETURN') = (counter_sale_return_id IS NOT NULL)),
 ADD CONSTRAINT stock_ledger_counter_sale_fk FOREIGN KEY(cell_id,facility_id,counter_sale_id,counter_sale_line) REFERENCES medicuria_pharmacy.counter_sale_lines(cell_id,facility_id,sale_id,line_no),
 ADD CONSTRAINT stock_ledger_counter_sale_link CHECK((entry_type IN ('COUNTER_SALE','SALE_RETURN')) = (counter_sale_id IS NOT NULL) AND (counter_sale_id IS NULL) = (counter_sale_line IS NULL)),
 DROP CONSTRAINT stock_ledger_entry_shape,
 ADD CONSTRAINT stock_ledger_entry_shape CHECK(
   (entry_type IN ('RECEIPT','RETURN','ADJUST_IN','TRANSFER_IN','SALE_RETURN') AND on_hand_delta > 0 AND reserved_delta = 0)
    OR (entry_type IN ('ADJUST_OUT','TRANSFER_OUT','WARD_USE','COUNTER_SALE') AND on_hand_delta < 0 AND reserved_delta = 0)
    OR (entry_type = 'RESERVE' AND on_hand_delta = 0 AND reserved_delta > 0)
    OR (entry_type = 'UNRESERVE' AND on_hand_delta = 0 AND reserved_delta < 0)
    OR (entry_type = 'DISPENSE' AND on_hand_delta < 0 AND reserved_delta = on_hand_delta));
CREATE INDEX stock_ledger_counter_sale ON medicuria_pharmacy.stock_ledger(cell_id,facility_id,counter_sale_id,counter_sale_line) WHERE counter_sale_id IS NOT NULL;
CREATE INDEX stock_ledger_counter_sale_return ON medicuria_pharmacy.stock_ledger(cell_id,facility_id,counter_sale_return_id) WHERE counter_sale_return_id IS NOT NULL;
-- V573's body, with the counter sale among what is never taken from a quarantine place.
CREATE OR REPLACE FUNCTION medicuria_pharmacy.guard_ledger_destroyed() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE o text;
BEGIN
 IF NEW.movement_id IS NOT NULL THEN
  SELECT r.return_outcome INTO o FROM medicuria_pharmacy.movement_requests r WHERE r.cell_id = NEW.cell_id AND r.facility_id = NEW.facility_id AND r.movement_id = NEW.movement_id;
  IF o = 'DESTROY' THEN RAISE EXCEPTION 'a return to be destroyed never enters stock' USING ERRCODE = '23514'; END IF;
  IF o = 'QUARANTINE' AND NOT medicuria_pharmacy.is_quarantine_place(NEW.cell_id,NEW.facility_id,NEW.location_code) THEN
   RAISE EXCEPTION 'a quarantined return enters a quarantine place only' USING ERRCODE = '23514'; END IF;
 END IF;
 IF NEW.entry_type IN ('RESERVE','WARD_USE','COUNTER_SALE') AND medicuria_pharmacy.is_quarantine_place(NEW.cell_id,NEW.facility_id,NEW.location_code) THEN
  RAISE EXCEPTION 'nothing is given from a quarantine place' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
-- Stock leaves only for a sale that is being handed over, of the medicine and unit that were sold, from a batch in use and in date, never more than was sold.
-- The date test is the widest any time zone needs; the service compares with the hospital's own day, where a batch on its last day is already expired.
CREATE FUNCTION medicuria_pharmacy.guard_ledger_counter_sale() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE l medicuria_pharmacy.counter_sale_lines%ROWTYPE; taken numeric;
BEGIN
 SELECT x.* INTO l FROM medicuria_pharmacy.counter_sale_lines x JOIN medicuria_pharmacy.counter_sales s ON s.cell_id = x.cell_id AND s.facility_id = x.facility_id AND s.sale_id = x.sale_id
  WHERE x.cell_id = NEW.cell_id AND x.facility_id = NEW.facility_id AND x.sale_id = NEW.counter_sale_id AND x.line_no = NEW.counter_sale_line AND s.state = 'HANDED_OVER';
 IF NOT FOUND THEN RAISE EXCEPTION 'stock leaves for a counter sale that is handed over' USING ERRCODE = '23514'; END IF;
 IF medicuria_pharmacy.medicine_needs_two(NEW.cell_id,NEW.facility_id,l.product_code) THEN
  RAISE EXCEPTION 'a controlled medicine is never sold without a prescription' USING ERRCODE = '23514';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_pharmacy.batches b JOIN medicuria_pharmacy.medicine_code_checks c ON c.cell_id = b.cell_id AND c.facility_id = b.facility_id
   AND c.product_code = l.product_code AND c.written_in = pg_current_xact_id_if_assigned() AND b.product_code = ANY(c.codes)
   WHERE b.cell_id = NEW.cell_id AND b.facility_id = NEW.facility_id AND b.batch_id = NEW.batch_id AND b.status = 'ACTIVE' AND b.unit = l.unit
    AND b.expiry_date >= (clock_timestamp() AT TIME ZONE 'UTC')::date) THEN
  RAISE EXCEPTION 'this batch cannot be given for the counter sale' USING ERRCODE = '23514';
 END IF;
 SELECT coalesce(sum(-e.on_hand_delta),0) INTO taken FROM medicuria_pharmacy.stock_ledger e
  WHERE e.cell_id = NEW.cell_id AND e.facility_id = NEW.facility_id AND e.counter_sale_id = NEW.counter_sale_id AND e.counter_sale_line = NEW.counter_sale_line
   AND e.entry_type = 'COUNTER_SALE';
 IF taken - NEW.on_hand_delta > l.quantity THEN RAISE EXCEPTION 'more than was sold' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER stock_ledger_counter_sale_guard BEFORE INSERT ON medicuria_pharmacy.stock_ledger
 FOR EACH ROW WHEN (NEW.entry_type = 'COUNTER_SALE') EXECUTE FUNCTION medicuria_pharmacy.guard_ledger_counter_sale();
-- At the end of the transaction, a sale that was handed over took exactly what was sold, line by line.
CREATE FUNCTION medicuria_pharmacy.guard_counter_sale_complete() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_pharmacy.counter_sale_lines l WHERE l.cell_id = NEW.cell_id AND l.facility_id = NEW.facility_id AND l.sale_id = NEW.sale_id)
  OR EXISTS(SELECT 1 FROM medicuria_pharmacy.counter_sale_lines l WHERE l.cell_id = NEW.cell_id AND l.facility_id = NEW.facility_id AND l.sale_id = NEW.sale_id
   AND l.quantity <> (SELECT coalesce(sum(-e.on_hand_delta),0) FROM medicuria_pharmacy.stock_ledger e
    WHERE e.cell_id = l.cell_id AND e.facility_id = l.facility_id AND e.counter_sale_id = l.sale_id AND e.counter_sale_line = l.line_no AND e.entry_type = 'COUNTER_SALE')) THEN
  RAISE EXCEPTION 'a counter sale is handed over whole' USING ERRCODE = '23514';
 END IF;
 RETURN NULL;
END $f$;
CREATE CONSTRAINT TRIGGER counter_sale_handed_over_whole AFTER UPDATE ON medicuria_pharmacy.counter_sales DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW WHEN (OLD.state <> 'HANDED_OVER' AND NEW.state = 'HANDED_OVER') EXECUTE FUNCTION medicuria_pharmacy.guard_counter_sale_complete();
-- What comes back enters the quarantine place its return names, on a batch this very line was given from, never more than is still out of that batch.
-- A batch recalled or out of date in the meantime is taken back all the same: nothing is given from a quarantine place.
CREATE FUNCTION medicuria_pharmacy.guard_ledger_counter_sale_return() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE r medicuria_pharmacy.counter_sale_returns%ROWTYPE; booked numeric; still_out numeric;
BEGIN
 SELECT * INTO r FROM medicuria_pharmacy.counter_sale_returns x WHERE x.cell_id = NEW.cell_id AND x.facility_id = NEW.facility_id AND x.return_id = NEW.counter_sale_return_id
  AND x.sale_id = NEW.counter_sale_id AND x.line_no = NEW.counter_sale_line;
 IF NOT FOUND OR r.location_code <> NEW.location_code OR NOT medicuria_pharmacy.is_quarantine_place(NEW.cell_id,NEW.facility_id,NEW.location_code) THEN
  RAISE EXCEPTION 'a returned counter sale enters its quarantine place only' USING ERRCODE = '23514';
 END IF;
 SELECT coalesce(sum(e.on_hand_delta),0) INTO booked FROM medicuria_pharmacy.stock_ledger e
  WHERE e.cell_id = NEW.cell_id AND e.facility_id = NEW.facility_id AND e.counter_sale_return_id = NEW.counter_sale_return_id;
 SELECT coalesce(sum(-e.on_hand_delta),0) INTO still_out FROM medicuria_pharmacy.stock_ledger e
  WHERE e.cell_id = NEW.cell_id AND e.facility_id = NEW.facility_id AND e.counter_sale_id = NEW.counter_sale_id AND e.counter_sale_line = NEW.counter_sale_line AND e.batch_id = NEW.batch_id;
 IF booked + NEW.on_hand_delta > r.quantity OR NEW.on_hand_delta > still_out THEN RAISE EXCEPTION 'more comes back than was given' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER stock_ledger_counter_sale_return_guard BEFORE INSERT ON medicuria_pharmacy.stock_ledger
 FOR EACH ROW WHEN (NEW.entry_type = 'SALE_RETURN') EXECUTE FUNCTION medicuria_pharmacy.guard_ledger_counter_sale_return();
-- At the end of the transaction, a return stands in the stock whole.
CREATE FUNCTION medicuria_pharmacy.guard_counter_sale_return_complete() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.quantity <> (SELECT coalesce(sum(e.on_hand_delta),0) FROM medicuria_pharmacy.stock_ledger e
   WHERE e.cell_id = NEW.cell_id AND e.facility_id = NEW.facility_id AND e.counter_sale_return_id = NEW.return_id) THEN
  RAISE EXCEPTION 'a return is booked whole' USING ERRCODE = '23514';
 END IF;
 RETURN NULL;
END $f$;
CREATE CONSTRAINT TRIGGER counter_sale_return_whole AFTER INSERT ON medicuria_pharmacy.counter_sale_returns DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_counter_sale_return_complete();

-- The new tables join the M39 cell write fence, as V570, V1582 and V1583 did. Idempotent.
DO $fence$
BEGIN
 IF to_regprocedure('medicuria_pharmacy_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_pharmacy_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
