-- M13 order care and stock transfers (drawn pharmacy pages, 5-pharmacy.html): pharmacist questions to the prescriber, order holds,
-- per-order pharmacist notes (append only), medication review decisions, FEFO use-first marks on batches, returns to supplier through the
-- existing maker-checker movements, transfers between the pharmacy's own stock locations (location codes already on balances), partial
-- dispense reasons, counselling explained-back, and count reason narratives. Governed configuration also accepts kind COUNT_REASONS
-- (the hospital's own count reason codes, key DEFAULT, body {"codes":[...]}); nothing is shipped.
BEGIN;

ALTER TABLE medicuria_pharmacy.governed_config_versions
 DROP CONSTRAINT governed_config_versions_kind_check,
 ADD CONSTRAINT governed_config_versions_kind_check
  CHECK(kind IN ('PRODUCT_CONTROL','MOVEMENT_REASONS','RECIPIENT_CHECKS','PREPARATION_CHECKS','RELEASE_TIMING','STATISTICS','COUNT_REASONS'));

CREATE TABLE medicuria_pharmacy.order_questions(
 question_id uuid NOT NULL,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 order_ref uuid NOT NULL,
 dispense_id uuid,
 patient_ref uuid NOT NULL,
 reason_code varchar(40) NOT NULL CHECK(reason_code ~ '^[A-Z0-9_.-]{1,40}$'),
 message varchar(1000) NOT NULL CHECK(length(btrim(message)) >= 3),
 status varchar(10) NOT NULL CHECK(status IN ('OPEN','REPLIED')),
 asked_by uuid NOT NULL,
 asked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 reply_text varchar(1000),
 replied_by uuid,
 replied_at timestamptz,
 row_version integer NOT NULL DEFAULT 1,
 PRIMARY KEY(cell_id,facility_id,question_id),
 FOREIGN KEY(cell_id,facility_id,order_ref) REFERENCES medicuria_pharmacy.order_feed(cell_id,facility_id,order_ref),
 FOREIGN KEY(cell_id,facility_id,dispense_id) REFERENCES medicuria_pharmacy.dispenses(cell_id,facility_id,dispense_id),
 CHECK((status = 'REPLIED') = (reply_text IS NOT NULL AND replied_by IS NOT NULL AND replied_at IS NOT NULL))
);
CREATE FUNCTION medicuria_pharmacy.guard_order_question() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'order questions are never deleted' USING ERRCODE = '42501'; END IF;
 IF (NEW.question_id,NEW.cell_id,NEW.facility_id,NEW.order_ref,NEW.dispense_id,NEW.patient_ref,NEW.reason_code,NEW.message,NEW.asked_by,NEW.asked_at)
    IS DISTINCT FROM (OLD.question_id,OLD.cell_id,OLD.facility_id,OLD.order_ref,OLD.dispense_id,OLD.patient_ref,OLD.reason_code,OLD.message,OLD.asked_by,OLD.asked_at) THEN
  RAISE EXCEPTION 'a question, as asked, is immutable' USING ERRCODE = '23514';
 END IF;
 IF OLD.status <> 'OPEN' OR NEW.status <> 'REPLIED' THEN
  RAISE EXCEPTION 'invalid question transition % -> %',OLD.status,NEW.status USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER order_questions_guard BEFORE UPDATE OR DELETE ON medicuria_pharmacy.order_questions
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_order_question();

CREATE TABLE medicuria_pharmacy.order_holds(
 hold_id uuid NOT NULL,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 order_ref uuid NOT NULL,
 dispense_id uuid,
 reason varchar(400) NOT NULL CHECK(length(btrim(reason)) >= 3),
 status varchar(10) NOT NULL CHECK(status IN ('ACTIVE','RELEASED')),
 held_by uuid NOT NULL,
 held_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 released_by uuid,
 released_at timestamptz,
 release_reason varchar(400),
 row_version integer NOT NULL DEFAULT 1,
 PRIMARY KEY(cell_id,facility_id,hold_id),
 FOREIGN KEY(cell_id,facility_id,order_ref) REFERENCES medicuria_pharmacy.order_feed(cell_id,facility_id,order_ref),
 FOREIGN KEY(cell_id,facility_id,dispense_id) REFERENCES medicuria_pharmacy.dispenses(cell_id,facility_id,dispense_id),
 CHECK((status = 'RELEASED') = (released_by IS NOT NULL AND released_at IS NOT NULL))
);
CREATE UNIQUE INDEX order_hold_one_active ON medicuria_pharmacy.order_holds(cell_id,facility_id,order_ref) WHERE status = 'ACTIVE';
CREATE FUNCTION medicuria_pharmacy.guard_order_hold() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'order holds are never deleted' USING ERRCODE = '42501'; END IF;
 IF (NEW.hold_id,NEW.cell_id,NEW.facility_id,NEW.order_ref,NEW.dispense_id,NEW.reason,NEW.held_by,NEW.held_at)
    IS DISTINCT FROM (OLD.hold_id,OLD.cell_id,OLD.facility_id,OLD.order_ref,OLD.dispense_id,OLD.reason,OLD.held_by,OLD.held_at) THEN
  RAISE EXCEPTION 'a hold, as placed, is immutable' USING ERRCODE = '23514';
 END IF;
 IF OLD.status <> 'ACTIVE' OR NEW.status <> 'RELEASED' THEN
  RAISE EXCEPTION 'invalid hold transition % -> %',OLD.status,NEW.status USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER order_holds_guard BEFORE UPDATE OR DELETE ON medicuria_pharmacy.order_holds
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_order_hold();

CREATE TABLE medicuria_pharmacy.order_notes(
 note_id uuid NOT NULL,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 order_ref uuid NOT NULL,
 patient_ref uuid NOT NULL,
 note varchar(1000) NOT NULL CHECK(length(btrim(note)) >= 1),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,note_id),
 FOREIGN KEY(cell_id,facility_id,order_ref) REFERENCES medicuria_pharmacy.order_feed(cell_id,facility_id,order_ref)
);
CREATE TRIGGER order_notes_append_only BEFORE UPDATE OR DELETE ON medicuria_pharmacy.order_notes
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.forbid_mutation();

CREATE TABLE medicuria_pharmacy.medication_review_decisions(
 review_id uuid NOT NULL,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 order_ref uuid NOT NULL,
 dispense_id uuid,
 decision varchar(12) NOT NULL CHECK(decision IN ('AUTHORIZE','HOLD','CANCEL','ASK')),
 note varchar(1000),
 decided_by uuid NOT NULL,
 decided_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,review_id),
 FOREIGN KEY(cell_id,facility_id,order_ref) REFERENCES medicuria_pharmacy.order_feed(cell_id,facility_id,order_ref),
 FOREIGN KEY(cell_id,facility_id,dispense_id) REFERENCES medicuria_pharmacy.dispenses(cell_id,facility_id,dispense_id),
 CHECK(decision = 'AUTHORIZE' OR length(btrim(note)) >= 3)
);
CREATE TRIGGER medication_review_decisions_append_only BEFORE UPDATE OR DELETE ON medicuria_pharmacy.medication_review_decisions
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.forbid_mutation();

CREATE TABLE medicuria_pharmacy.stock_transfers(
 transfer_id uuid NOT NULL,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 batch_id uuid NOT NULL,
 source_location_code varchar(40) NOT NULL CHECK(source_location_code ~ '^[A-Z0-9_.-]{1,40}$'),
 destination_location_code varchar(40) NOT NULL CHECK(destination_location_code ~ '^[A-Z0-9_.-]{1,40}$'),
 quantity numeric(18,4) NOT NULL CHECK(quantity > 0),
 reason varchar(400) NOT NULL CHECK(length(btrim(reason)) >= 3),
 status varchar(10) NOT NULL CHECK(status IN ('PROPOSED','APPROVED','REJECTED')),
 proposed_by uuid NOT NULL,
 proposed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 decided_by uuid,
 decided_at timestamptz,
 decision_note varchar(400),
 row_version integer NOT NULL DEFAULT 1,
 PRIMARY KEY(cell_id,facility_id,transfer_id),
 FOREIGN KEY(cell_id,facility_id,batch_id) REFERENCES medicuria_pharmacy.batches(cell_id,facility_id,batch_id),
 CHECK(source_location_code <> destination_location_code),
 CHECK(decided_by IS NULL OR decided_by <> proposed_by),
 CHECK((status = 'PROPOSED') = (decided_by IS NULL AND decided_at IS NULL))
);
CREATE FUNCTION medicuria_pharmacy.guard_stock_transfer() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'stock transfers are never deleted' USING ERRCODE = '42501'; END IF;
 IF (NEW.transfer_id,NEW.cell_id,NEW.facility_id,NEW.batch_id,NEW.source_location_code,NEW.destination_location_code,NEW.quantity,NEW.reason,NEW.proposed_by,NEW.proposed_at)
    IS DISTINCT FROM (OLD.transfer_id,OLD.cell_id,OLD.facility_id,OLD.batch_id,OLD.source_location_code,OLD.destination_location_code,OLD.quantity,OLD.reason,OLD.proposed_by,OLD.proposed_at) THEN
  RAISE EXCEPTION 'stock transfers are immutable' USING ERRCODE = '42501';
 END IF;
 IF OLD.status <> 'PROPOSED' OR NEW.status NOT IN ('APPROVED','REJECTED') THEN
  RAISE EXCEPTION 'invalid transfer transition % -> %',OLD.status,NEW.status USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER stock_transfers_guard BEFORE UPDATE OR DELETE ON medicuria_pharmacy.stock_transfers
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_stock_transfer();

ALTER TABLE medicuria_pharmacy.stock_ledger ADD COLUMN transfer_id uuid;
DO $ledger$
DECLARE c record;
BEGIN
 FOR c IN SELECT conname FROM pg_constraint
  WHERE conrelid = 'medicuria_pharmacy.stock_ledger'::regclass AND contype = 'c'
   AND pg_get_constraintdef(oid) LIKE '%entry_type%' LOOP
  EXECUTE format('ALTER TABLE medicuria_pharmacy.stock_ledger DROP CONSTRAINT %I', c.conname);
 END LOOP;
END $ledger$;
ALTER TABLE medicuria_pharmacy.stock_ledger
 ADD CONSTRAINT stock_ledger_transfer_fk FOREIGN KEY(cell_id,facility_id,transfer_id)
  REFERENCES medicuria_pharmacy.stock_transfers(cell_id,facility_id,transfer_id),
 ADD CONSTRAINT stock_ledger_entry_shape CHECK(
   (entry_type IN ('RECEIPT','RETURN','ADJUST_IN','TRANSFER_IN') AND on_hand_delta > 0 AND reserved_delta = 0)
    OR (entry_type IN ('ADJUST_OUT','TRANSFER_OUT') AND on_hand_delta < 0 AND reserved_delta = 0)
    OR (entry_type = 'RESERVE' AND on_hand_delta = 0 AND reserved_delta > 0)
    OR (entry_type = 'UNRESERVE' AND on_hand_delta = 0 AND reserved_delta < 0)
    OR (entry_type = 'DISPENSE' AND on_hand_delta < 0 AND reserved_delta = on_hand_delta)),
 ADD CONSTRAINT stock_ledger_movement_link CHECK((entry_type IN ('RECEIPT','RETURN','ADJUST_IN','ADJUST_OUT')) = (movement_id IS NOT NULL)),
 ADD CONSTRAINT stock_ledger_dispense_link CHECK((entry_type IN ('RESERVE','UNRESERVE','DISPENSE')) = (dispense_id IS NOT NULL)),
 ADD CONSTRAINT stock_ledger_transfer_link CHECK((entry_type IN ('TRANSFER_OUT','TRANSFER_IN')) = (transfer_id IS NOT NULL));

ALTER TABLE medicuria_pharmacy.batches
 ADD COLUMN use_first boolean NOT NULL DEFAULT false,
 ADD COLUMN use_first_reason varchar(200),
 ADD COLUMN use_first_by uuid,
 ADD COLUMN use_first_at timestamptz,
 ADD CONSTRAINT batches_use_first_shape CHECK(
   (use_first AND use_first_reason IS NOT NULL AND use_first_by IS NOT NULL AND use_first_at IS NOT NULL)
    OR (NOT use_first AND use_first_reason IS NULL AND use_first_by IS NULL AND use_first_at IS NULL));
CREATE OR REPLACE FUNCTION medicuria_pharmacy.guard_batch() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'batches are never deleted' USING ERRCODE = '42501'; END IF;
 IF (NEW.batch_id,NEW.cell_id,NEW.facility_id,NEW.product_code,NEW.batch_no,NEW.expiry_date,NEW.unit,NEW.created_by)
    IS DISTINCT FROM (OLD.batch_id,OLD.cell_id,OLD.facility_id,OLD.product_code,OLD.batch_no,OLD.expiry_date,OLD.unit,OLD.created_by) THEN
  RAISE EXCEPTION 'batch identity and expiry are immutable' USING ERRCODE = '42501';
 END IF;
 IF OLD.status = 'RECALLED' THEN
  RAISE EXCEPTION 'a recalled batch never changes' USING ERRCODE = '23514';
 END IF;
 IF NEW.status <> OLD.status AND NOT ((OLD.status,NEW.status) IN (('ACTIVE','QUARANTINED'),('QUARANTINED','ACTIVE'),('ACTIVE','RECALLED'),('QUARANTINED','RECALLED'))) THEN
  RAISE EXCEPTION 'invalid batch transition % -> %',OLD.status,NEW.status USING ERRCODE = '23514';
 END IF;
 IF OLD.status = 'QUARANTINED' AND NEW.status = 'ACTIVE' AND NEW.quarantine_released_by IS NULL THEN
  RAISE EXCEPTION 'quarantine release needs an independent releaser' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;

ALTER TABLE medicuria_pharmacy.dispenses
 ADD COLUMN partial_reason_code varchar(40) CHECK(partial_reason_code IS NULL OR partial_reason_code ~ '^[A-Z0-9_.-]{1,40}$');
ALTER TABLE medicuria_pharmacy.counselling_records ADD COLUMN explained_back boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_pharmacy.stock_count_lines ADD COLUMN reason_note varchar(500);

CREATE INDEX order_questions_order ON medicuria_pharmacy.order_questions(cell_id,facility_id,order_ref,asked_at DESC);
CREATE INDEX order_holds_order ON medicuria_pharmacy.order_holds(cell_id,facility_id,order_ref,held_at DESC);
CREATE INDEX order_notes_order ON medicuria_pharmacy.order_notes(cell_id,facility_id,order_ref,recorded_at DESC);
CREATE INDEX medication_reviews_order ON medicuria_pharmacy.medication_review_decisions(cell_id,facility_id,order_ref,decided_at DESC);
CREATE INDEX stock_transfers_status ON medicuria_pharmacy.stock_transfers(cell_id,facility_id,status,proposed_at DESC);
COMMIT;
