-- M13 dispensing (GATED BUILD, Issue #71). Architecture v2.1 section 22.2: M08 owns eligibility and release decisions, M13 owns stock and physical handover.
-- A reservation is not permission. Handover needs the durable AUTHORIZED decision of a one-use ticket bound to the safety revision and order version.
-- Hazard H03 (duplicate dispense): one handover per dispense_id; a crash becomes a human reconciliation exception, never a repeat.
BEGIN;

-- Read projection of the M08 order feed. Empty until M08 exists, so the queue is empty and reservation refuses.
CREATE TABLE medicuria_pharmacy.order_feed(
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 order_ref uuid NOT NULL,
 patient_ref uuid NOT NULL,
 patient_label varchar(120) NOT NULL CHECK(length(btrim(patient_label)) >= 1),
 order_version bigint NOT NULL CHECK(order_version >= 1),
 product_code varchar(80) NOT NULL CHECK(product_code ~ '^[A-Z0-9_.-]{1,80}$'),
 quantity numeric(18,4) NOT NULL CHECK(quantity > 0),
 unit varchar(20) NOT NULL,
 priority varchar(20) NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN ('ACTIVE','CANCELLED')),
 source_event_id uuid NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,order_ref)
);

CREATE TABLE medicuria_pharmacy.substitution_approvals(
 substitution_id uuid NOT NULL,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 order_ref uuid NOT NULL,
 order_version bigint NOT NULL,
 original_product_code varchar(80) NOT NULL,
 substitute_product_code varchar(80) NOT NULL CHECK(substitute_product_code ~ '^[A-Z0-9_.-]{1,80}$'),
 reason varchar(400) NOT NULL CHECK(length(btrim(reason)) >= 3),
 status varchar(10) NOT NULL CHECK(status IN ('PROPOSED','APPROVED','REJECTED')),
 requested_by uuid NOT NULL,
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 decided_by uuid,
 decided_at timestamptz,
 PRIMARY KEY(cell_id,facility_id,substitution_id),
 FOREIGN KEY(cell_id,facility_id,order_ref) REFERENCES medicuria_pharmacy.order_feed(cell_id,facility_id,order_ref),
 CHECK(substitute_product_code <> original_product_code),
 CHECK(decided_by IS NULL OR decided_by <> requested_by),
 CHECK((status = 'PROPOSED') = (decided_by IS NULL AND decided_at IS NULL))
);
CREATE FUNCTION medicuria_pharmacy.guard_substitution() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'substitutions are never deleted' USING ERRCODE = '42501'; END IF;
 IF OLD.status <> 'PROPOSED' OR NEW.status NOT IN ('APPROVED','REJECTED')
    OR (NEW.order_ref,NEW.order_version,NEW.original_product_code,NEW.substitute_product_code,NEW.reason,NEW.requested_by)
       IS DISTINCT FROM (OLD.order_ref,OLD.order_version,OLD.original_product_code,OLD.substitute_product_code,OLD.reason,OLD.requested_by) THEN
  RAISE EXCEPTION 'invalid substitution change' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER substitution_guard BEFORE UPDATE OR DELETE ON medicuria_pharmacy.substitution_approvals
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_substitution();

CREATE TABLE medicuria_pharmacy.dispenses(
 dispense_id uuid NOT NULL,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 order_ref uuid NOT NULL,
 order_version bigint NOT NULL CHECK(order_version >= 1),
 patient_ref uuid NOT NULL,
 product_code varchar(80) NOT NULL,
 batch_id uuid NOT NULL,
 location_code varchar(40) NOT NULL,
 quantity numeric(18,4) NOT NULL CHECK(quantity > 0),
 unit varchar(20) NOT NULL,
 substitution_id uuid,
 control_config_id uuid NOT NULL,
 witness_required boolean NOT NULL,
 reservation_digest char(64) NOT NULL,
 status varchar(20) NOT NULL CHECK(status IN ('RESERVED','RELEASE_REQUESTED','PREPARED','CONSUME_PENDING','AUTHORIZED','DENIED','HANDED_OVER','RECONCILED','RESERVATION_RELEASED')),
 stop_requested boolean NOT NULL DEFAULT false,
 status_changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 preparation_checks text[],
 prepared_by uuid,
 prepared_at timestamptz,
 handed_over_by uuid,
 m08_handover_confirmed_at timestamptz,
 reconciled_by uuid,
 reserved_by uuid NOT NULL,
 reserved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 row_version integer NOT NULL DEFAULT 1,
 PRIMARY KEY(cell_id,facility_id,dispense_id),
 FOREIGN KEY(cell_id,facility_id,order_ref) REFERENCES medicuria_pharmacy.order_feed(cell_id,facility_id,order_ref),
 FOREIGN KEY(cell_id,facility_id,batch_id) REFERENCES medicuria_pharmacy.batches(cell_id,facility_id,batch_id),
 FOREIGN KEY(cell_id,facility_id,substitution_id) REFERENCES medicuria_pharmacy.substitution_approvals(cell_id,facility_id,substitution_id),
 FOREIGN KEY(cell_id,facility_id,control_config_id) REFERENCES medicuria_pharmacy.governed_config_versions(cell_id,facility_id,config_id),
 CHECK(reconciled_by IS NULL OR handed_over_by IS NULL OR reconciled_by <> handed_over_by)
);
CREATE INDEX dispenses_order ON medicuria_pharmacy.dispenses(cell_id,facility_id,order_ref);
CREATE FUNCTION medicuria_pharmacy.guard_dispense() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'dispenses are never deleted' USING ERRCODE = '42501'; END IF;
 IF (NEW.dispense_id,NEW.cell_id,NEW.facility_id,NEW.order_ref,NEW.order_version,NEW.patient_ref,NEW.product_code,NEW.batch_id,NEW.location_code,NEW.quantity,NEW.unit,NEW.substitution_id,NEW.control_config_id,NEW.witness_required,NEW.reservation_digest,NEW.reserved_by)
    IS DISTINCT FROM (OLD.dispense_id,OLD.cell_id,OLD.facility_id,OLD.order_ref,OLD.order_version,OLD.patient_ref,OLD.product_code,OLD.batch_id,OLD.location_code,OLD.quantity,OLD.unit,OLD.substitution_id,OLD.control_config_id,OLD.witness_required,OLD.reservation_digest,OLD.reserved_by) THEN
  RAISE EXCEPTION 'the reserved dispense is immutable' USING ERRCODE = '42501';
 END IF;
 IF OLD.stop_requested AND NOT NEW.stop_requested THEN RAISE EXCEPTION 'a stop request cannot be withdrawn here' USING ERRCODE = '23514'; END IF;
 IF NEW.status <> OLD.status AND NOT ((OLD.status,NEW.status) IN (
   ('RESERVED','RELEASE_REQUESTED'),('RELEASE_REQUESTED','PREPARED'),('PREPARED','CONSUME_PENDING'),
   ('CONSUME_PENDING','AUTHORIZED'),('CONSUME_PENDING','DENIED'),('AUTHORIZED','HANDED_OVER'),('HANDED_OVER','RECONCILED'),
   ('RESERVED','RESERVATION_RELEASED'),('RELEASE_REQUESTED','RESERVATION_RELEASED'),('PREPARED','RESERVATION_RELEASED'),('DENIED','RESERVATION_RELEASED'),
   ('CONSUME_PENDING','RECONCILED'),('CONSUME_PENDING','RESERVATION_RELEASED'),('AUTHORIZED','RECONCILED'),('AUTHORIZED','RESERVATION_RELEASED'))) THEN
  RAISE EXCEPTION 'invalid dispense transition % -> %',OLD.status,NEW.status USING ERRCODE = '23514';
 END IF;
 IF NEW.status <> OLD.status THEN NEW.status_changed_at := clock_timestamp(); ELSE NEW.status_changed_at := OLD.status_changed_at; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER dispenses_guard BEFORE UPDATE OR DELETE ON medicuria_pharmacy.dispenses
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_dispense();

CREATE TABLE medicuria_pharmacy.release_tickets(
 ticket_id uuid NOT NULL,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 dispense_id uuid NOT NULL,
 safety_revision bigint NOT NULL CHECK(safety_revision >= 1),
 order_version bigint NOT NULL,
 reservation_digest char(64) NOT NULL,
 expires_at timestamptz NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN ('ISSUED','CONSUMING','CONSUMED','DENIED','EXPIRED')),
 issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,ticket_id),
 FOREIGN KEY(cell_id,facility_id,dispense_id) REFERENCES medicuria_pharmacy.dispenses(cell_id,facility_id,dispense_id)
);
-- M08 contract v1 (PR #354) section 4.1: one ticket per dispense id, for ever. After expiry or denial a new dispense id and reservation are used.
CREATE UNIQUE INDEX release_ticket_one_per_dispense ON medicuria_pharmacy.release_tickets(cell_id,facility_id,dispense_id);
CREATE FUNCTION medicuria_pharmacy.guard_ticket() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'tickets are never deleted' USING ERRCODE = '42501'; END IF;
 IF (NEW.ticket_id,NEW.cell_id,NEW.facility_id,NEW.dispense_id,NEW.safety_revision,NEW.order_version,NEW.reservation_digest,NEW.expires_at)
    IS DISTINCT FROM (OLD.ticket_id,OLD.cell_id,OLD.facility_id,OLD.dispense_id,OLD.safety_revision,OLD.order_version,OLD.reservation_digest,OLD.expires_at) THEN
  RAISE EXCEPTION 'a release ticket binding is immutable' USING ERRCODE = '42501';
 END IF;
 IF NOT ((OLD.status,NEW.status) IN (('ISSUED','CONSUMING'),('ISSUED','EXPIRED'),('CONSUMING','CONSUMED'),('CONSUMING','DENIED'))) THEN
  RAISE EXCEPTION 'release tickets are one-use: % -> %',OLD.status,NEW.status USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER release_tickets_guard BEFORE UPDATE OR DELETE ON medicuria_pharmacy.release_tickets
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_ticket();

-- The durable local record of the M08 decision, written before any physical action is permitted.
CREATE TABLE medicuria_pharmacy.release_decisions(
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 dispense_id uuid NOT NULL,
 decision_id uuid NOT NULL,
 ticket_id uuid NOT NULL,
 outcome varchar(10) NOT NULL CHECK(outcome IN ('AUTHORIZED','DENIED')),
 safety_revision bigint NOT NULL,
 denial_code varchar(60),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,dispense_id),
 FOREIGN KEY(cell_id,facility_id,dispense_id) REFERENCES medicuria_pharmacy.dispenses(cell_id,facility_id,dispense_id),
 FOREIGN KEY(cell_id,facility_id,ticket_id) REFERENCES medicuria_pharmacy.release_tickets(cell_id,facility_id,ticket_id),
 CHECK((outcome = 'DENIED') = (denial_code IS NOT NULL))
);
CREATE TRIGGER release_decisions_append_only BEFORE UPDATE OR DELETE ON medicuria_pharmacy.release_decisions
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.forbid_mutation();
CREATE FUNCTION medicuria_pharmacy.guard_decision() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_pharmacy.release_tickets t
   WHERE t.cell_id = NEW.cell_id AND t.facility_id = NEW.facility_id AND t.ticket_id = NEW.ticket_id
     AND t.dispense_id = NEW.dispense_id AND t.safety_revision = NEW.safety_revision AND t.status = 'CONSUMING') THEN
  RAISE EXCEPTION 'a decision must match its consuming ticket and safety revision' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER release_decisions_guard BEFORE INSERT ON medicuria_pharmacy.release_decisions
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_decision();

CREATE TABLE medicuria_pharmacy.dispense_exceptions(
 exception_id uuid NOT NULL,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 dispense_id uuid NOT NULL,
 kind varchar(24) NOT NULL CHECK(kind IN ('OUTCOME_UNKNOWN','UNCONFIRMED_HANDOVER','STOP_REQUESTED','STOCK_DISCREPANCY')),
 status varchar(10) NOT NULL CHECK(status IN ('OPEN','PROPOSED','RESOLVED')),
 evidence jsonb NOT NULL,
 opened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 escalated_at timestamptz,
 proposed_outcome varchar(24) CHECK(proposed_outcome IN ('HANDED_OVER','NOT_HANDED_OVER','NO_STOCK_EFFECT')),
 proposed_evidence varchar(1000),
 proposed_by uuid,
 proposed_at timestamptz,
 resolved_by uuid,
 resolved_at timestamptz,
 row_version integer NOT NULL DEFAULT 1,
 PRIMARY KEY(cell_id,facility_id,exception_id),
 FOREIGN KEY(cell_id,facility_id,dispense_id) REFERENCES medicuria_pharmacy.dispenses(cell_id,facility_id,dispense_id),
 CHECK(resolved_by IS NULL OR resolved_by <> proposed_by),
 CHECK((status = 'OPEN') = (proposed_by IS NULL)),
 CHECK((status = 'RESOLVED') = (resolved_by IS NOT NULL))
);
CREATE UNIQUE INDEX dispense_exception_one_live ON medicuria_pharmacy.dispense_exceptions(cell_id,facility_id,dispense_id,kind) WHERE status <> 'RESOLVED';
CREATE FUNCTION medicuria_pharmacy.guard_exception() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'exceptions are never deleted' USING ERRCODE = '42501'; END IF;
 IF NEW.status <> OLD.status AND NOT ((OLD.status,NEW.status) IN (('OPEN','PROPOSED'),('PROPOSED','RESOLVED'))) THEN
  RAISE EXCEPTION 'invalid exception transition % -> %',OLD.status,NEW.status USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER dispense_exceptions_guard BEFORE UPDATE OR DELETE ON medicuria_pharmacy.dispense_exceptions
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_exception();

CREATE TABLE medicuria_pharmacy.handovers(
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 dispense_id uuid NOT NULL,
 source varchar(16) NOT NULL CHECK(source IN ('NORMAL','RECONCILIATION')),
 exception_id uuid,
 recipient_ref varchar(120),
 recipient_check_code varchar(40),
 quantity numeric(18,4) NOT NULL CHECK(quantity > 0),
 instructions_acknowledged boolean,
 witness_id uuid,
 actor_id uuid NOT NULL,
 occurred_at timestamptz NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,dispense_id),
 FOREIGN KEY(cell_id,facility_id,dispense_id) REFERENCES medicuria_pharmacy.dispenses(cell_id,facility_id,dispense_id),
 FOREIGN KEY(cell_id,facility_id,exception_id) REFERENCES medicuria_pharmacy.dispense_exceptions(cell_id,facility_id,exception_id),
 CHECK(witness_id IS NULL OR witness_id <> actor_id),
 CHECK((source = 'RECONCILIATION') = (exception_id IS NOT NULL)),
 CHECK(source = 'RECONCILIATION' OR (recipient_ref IS NOT NULL AND recipient_check_code IS NOT NULL AND instructions_acknowledged IS TRUE))
);
CREATE TRIGGER handovers_append_only BEFORE UPDATE OR DELETE ON medicuria_pharmacy.handovers
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.forbid_mutation();
CREATE FUNCTION medicuria_pharmacy.guard_handover() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE d medicuria_pharmacy.dispenses%ROWTYPE;
BEGIN
 SELECT * INTO d FROM medicuria_pharmacy.dispenses WHERE cell_id = NEW.cell_id AND facility_id = NEW.facility_id AND dispense_id = NEW.dispense_id;
 IF NOT FOUND OR d.quantity <> NEW.quantity THEN RAISE EXCEPTION 'handover quantity must equal the reserved quantity' USING ERRCODE = '23514'; END IF;
 IF NEW.source = 'NORMAL' THEN
  IF d.stop_requested THEN RAISE EXCEPTION 'handover is refused after a stop request' USING ERRCODE = '23514'; END IF;
  IF NOT EXISTS(SELECT 1 FROM medicuria_pharmacy.release_decisions r
    WHERE r.cell_id = NEW.cell_id AND r.facility_id = NEW.facility_id AND r.dispense_id = NEW.dispense_id AND r.outcome = 'AUTHORIZED') THEN
   RAISE EXCEPTION 'handover needs a durable AUTHORIZED release decision' USING ERRCODE = '23514';
  END IF;
  IF d.witness_required AND NEW.witness_id IS NULL THEN RAISE EXCEPTION 'this product requires an independent witness' USING ERRCODE = '23514'; END IF;
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER handovers_guard BEFORE INSERT ON medicuria_pharmacy.handovers
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_handover();

COMMIT;
