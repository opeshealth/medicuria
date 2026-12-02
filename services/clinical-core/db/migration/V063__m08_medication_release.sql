-- MEDICURIA V063 - M08 one-use release tickets and the release decision (architecture v2.1 s22.2; tests R02; hazards H02, H03). [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
-- Contract: docs/program/mega600/M08_RELEASE_TICKET_CONTRACT_2026-11-09.md. M08 owns eligibility and the decision; M13 owns stock and handover. Tickets are never updated;
-- one decision per ticket is a primary key, so "one use" holds in the database whatever the service does. The ticket lifetime is governed configuration and ships empty.
CREATE TABLE medication_release_tickets (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 ticket_id uuid NOT NULL,
 dispense_id uuid NOT NULL,
 order_id uuid NOT NULL,
 order_version integer NOT NULL CHECK (order_version >= 1),
 patient_id uuid NOT NULL,
 safety_revision bigint NOT NULL CHECK (safety_revision >= 1),
 rule_package_version integer NOT NULL CHECK (rule_package_version >= 1),
 rule_package_hash text NOT NULL CHECK (rule_package_hash ~ '^[0-9a-f]{64}$'),
 reservation_digest text NOT NULL CHECK (reservation_digest ~ '^[0-9a-f]{64}$'),
 quantity_value numeric(18,6) NOT NULL CHECK (quantity_value > 0),
 quantity_unit_system text NOT NULL,
 quantity_unit_code text NOT NULL,
 issued_by uuid NOT NULL,
 issued_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL,
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 PRIMARY KEY (tenant_id, ticket_id),
 UNIQUE (tenant_id, facility_id, ticket_id),
 UNIQUE (tenant_id, facility_id, dispense_id),
 FOREIGN KEY (tenant_id, facility_id, order_id) REFERENCES medication_orders(tenant_id, facility_id, order_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 CHECK (expires_at > issued_at)
);
CREATE INDEX medication_release_tickets_order ON medication_release_tickets (tenant_id, order_id);
CREATE INDEX medication_release_tickets_patient ON medication_release_tickets (tenant_id, patient_id);
CREATE TABLE medication_release_decisions (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 ticket_id uuid NOT NULL,
 decision text NOT NULL CHECK (decision IN ('AUTHORIZED_FOR_HANDOVER','DENIED')),
 denial_code text CHECK (denial_code IS NULL OR denial_code ~ '^[a-z][a-z0-9_]{2,63}$'),
 safety_revision bigint NOT NULL CHECK (safety_revision >= 1),
 decided_by uuid NOT NULL,
 decided_at timestamptz NOT NULL,
 command_id uuid NOT NULL,
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 PRIMARY KEY (tenant_id, ticket_id),
 FOREIGN KEY (tenant_id, facility_id, ticket_id) REFERENCES medication_release_tickets(tenant_id, facility_id, ticket_id),
 CHECK ((decision = 'DENIED') = (denial_code IS NOT NULL))
);
CREATE TABLE medication_release_handovers (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 ticket_id uuid NOT NULL,
 handed_over_by uuid NOT NULL,
 occurred_at timestamptz NOT NULL,
 quantity_value numeric(18,6) NOT NULL CHECK (quantity_value > 0),
 quantity_unit_system text NOT NULL,
 quantity_unit_code text NOT NULL,
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 command_id uuid NOT NULL,
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 PRIMARY KEY (tenant_id, ticket_id),
 FOREIGN KEY (tenant_id, facility_id, ticket_id) REFERENCES medication_release_tickets(tenant_id, facility_id, ticket_id)
);
CREATE TABLE medication_release_stops (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 ticket_id uuid NOT NULL,
 order_id uuid NOT NULL,
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 requested_by uuid NOT NULL,
 requested_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
 resolution text CHECK (resolution IS NULL OR resolution IN ('HANDOVER_DID_NOT_OCCUR','HANDOVER_OCCURRED')),
 resolved_by uuid,
 resolved_at timestamptz,
 resolution_command_id uuid,
 PRIMARY KEY (tenant_id, ticket_id),
 FOREIGN KEY (tenant_id, facility_id, ticket_id) REFERENCES medication_release_tickets(tenant_id, facility_id, ticket_id),
 CHECK ((resolution IS NULL) = (resolved_by IS NULL) AND (resolved_by IS NULL) = (resolved_at IS NULL) AND (resolved_at IS NULL) = (resolution_command_id IS NULL))
);
ALTER TABLE medication_release_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_release_tickets FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medication_release_tickets FROM PUBLIC;
ALTER TABLE medication_release_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_release_decisions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medication_release_decisions FROM PUBLIC;
ALTER TABLE medication_release_handovers ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_release_handovers FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medication_release_handovers FROM PUBLIC;
ALTER TABLE medication_release_stops ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_release_stops FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medication_release_stops FROM PUBLIC;

CREATE TRIGGER medication_tickets_append_only BEFORE UPDATE OR DELETE ON medication_release_tickets FOR EACH ROW EXECUTE FUNCTION medication_append_only();
CREATE TRIGGER medication_decisions_append_only BEFORE UPDATE OR DELETE ON medication_release_decisions FOR EACH ROW EXECUTE FUNCTION medication_append_only();
CREATE TRIGGER medication_handovers_append_only BEFORE UPDATE OR DELETE ON medication_release_handovers FOR EACH ROW EXECUTE FUNCTION medication_append_only();

CREATE FUNCTION medication_handover_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE t medication_release_tickets%ROWTYPE;
BEGIN
 SELECT * INTO t FROM medication_release_tickets x WHERE x.tenant_id = NEW.tenant_id AND x.ticket_id = NEW.ticket_id;
 IF NOT EXISTS (SELECT 1 FROM medication_release_decisions d WHERE d.tenant_id = NEW.tenant_id AND d.ticket_id = NEW.ticket_id AND d.decision = 'AUTHORIZED_FOR_HANDOVER') THEN
  RAISE EXCEPTION 'handover needs an authorized decision' USING ERRCODE = '23514';
 END IF;
 IF NEW.quantity_value > t.quantity_value OR NEW.quantity_unit_system <> t.quantity_unit_system OR NEW.quantity_unit_code <> t.quantity_unit_code THEN
  RAISE EXCEPTION 'handover quantity must fit the ticket' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER medication_handover_guard BEFORE INSERT ON medication_release_handovers FOR EACH ROW EXECUTE FUNCTION medication_handover_guard();

CREATE FUNCTION medication_stop_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'a stop is never deleted' USING ERRCODE = '23514'; END IF;
 IF TG_OP = 'INSERT' THEN RETURN NEW; END IF;
 IF OLD.resolution IS NOT NULL THEN RAISE EXCEPTION 'a stop resolution is set once' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.ticket_id,NEW.order_id,NEW.reason_code,NEW.requested_by,NEW.requested_at) IS DISTINCT FROM ROW(OLD.tenant_id,OLD.facility_id,OLD.ticket_id,OLD.order_id,OLD.reason_code,OLD.requested_by,OLD.requested_at) THEN
  RAISE EXCEPTION 'stop identity columns are immutable' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER medication_stop_guard BEFORE INSERT OR UPDATE OR DELETE ON medication_release_stops FOR EACH ROW EXECUTE FUNCTION medication_stop_guard();

-- A new safety fact after consumption raises the stop in the SAME transaction as the revision, whichever module wrote it, so it cannot be lost between a commit and a dispatcher.
-- Runs as the writer (no SECURITY DEFINER): the safety row is home-facility scoped, so the writer already has this facility's scope.
CREATE FUNCTION medication_stop_on_safety_advance() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE t record;
BEGIN
 FOR t IN SELECT k.ticket_id, k.dispense_id, k.order_id, k.facility_id FROM medication_release_tickets k
   JOIN medication_release_decisions d ON d.tenant_id = k.tenant_id AND d.ticket_id = k.ticket_id AND d.decision = 'AUTHORIZED_FOR_HANDOVER'
   WHERE k.tenant_id = NEW.tenant_id AND k.patient_id = NEW.patient_id
     AND NOT EXISTS (SELECT 1 FROM medication_release_handovers h WHERE h.tenant_id = k.tenant_id AND h.ticket_id = k.ticket_id)
     AND NOT EXISTS (SELECT 1 FROM medication_release_stops s WHERE s.tenant_id = k.tenant_id AND s.ticket_id = k.ticket_id)
 LOOP
  INSERT INTO medication_release_stops (tenant_id, facility_id, ticket_id, order_id, reason_code, requested_by) VALUES (NEW.tenant_id, t.facility_id, t.ticket_id, t.order_id, 'SAFETY_REVISION_ADVANCED', NEW.actor_id);
  INSERT INTO clinical_outbox (tenant_id, facility_id, event_id, aggregate_type, aggregate_id, aggregate_revision, event_type, schema_version, correlation_id, payload)
  VALUES (NEW.tenant_id, t.facility_id, gen_random_uuid(), 'medication_release', t.ticket_id, 3, 'medication.release.stop_requested', 1, NEW.command_id,
          jsonb_build_object('ticketId', t.ticket_id, 'dispenseId', t.dispense_id, 'orderId', t.order_id, 'reasonCode', 'SAFETY_REVISION_ADVANCED'));
 END LOOP;
 RETURN NULL;
END
$guard$;
CREATE TRIGGER medication_stop_on_safety_advance AFTER INSERT ON safety_revision_log FOR EACH ROW EXECUTE FUNCTION medication_stop_on_safety_advance();
