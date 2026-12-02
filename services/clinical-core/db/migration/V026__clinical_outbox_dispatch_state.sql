-- MEDICURIA V026 - durable, fenced dispatch state for the shared transactional outbox (M01/M04/M05/M06 events) and a processed marker for inbox consumers.
-- Additive: new nullable columns only; the registration/bed/diagnosis writers keep inserting exactly what they insert today.
-- Authority-free (no GRANT / CREATE POLICY): see db/runtime-authority/R006.
ALTER TABLE clinical_outbox
 ADD COLUMN lease_owner uuid,
 ADD COLUMN lease_until timestamptz,
 ADD COLUMN fence bigint NOT NULL DEFAULT 0 CHECK (fence >= 0),
 ADD COLUMN next_attempt_at timestamptz,
 ADD COLUMN last_error_class text CHECK (last_error_class IS NULL OR last_error_class ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 ADD COLUMN dead_lettered_at timestamptz,
 ADD CONSTRAINT clinical_outbox_lease_pair CHECK ((lease_owner IS NULL) = (lease_until IS NULL)),
 ADD CONSTRAINT clinical_outbox_final_state CHECK (NOT (delivered_at IS NOT NULL AND dead_lettered_at IS NOT NULL));
-- The dispatcher scans pending rows across facilities in creation order.
CREATE INDEX clinical_outbox_dispatch_idx ON clinical_outbox (created_at, event_id) WHERE delivered_at IS NULL AND dead_lettered_at IS NULL;

-- A delivered or dead-lettered event is final, and the immutable event content never changes: only dispatch-state columns may be updated.
CREATE FUNCTION clinical_outbox_dispatch_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'outbox rows are never deleted' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.event_id,NEW.aggregate_type,NEW.aggregate_id,NEW.aggregate_revision,NEW.event_type,NEW.schema_version,NEW.correlation_id,NEW.payload,NEW.created_at)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.event_id,OLD.aggregate_type,OLD.aggregate_id,OLD.aggregate_revision,OLD.event_type,OLD.schema_version,OLD.correlation_id,OLD.payload,OLD.created_at) THEN
  RAISE EXCEPTION 'outbox event content is immutable' USING ERRCODE = '23514';
 END IF;
 IF (OLD.delivered_at IS NOT NULL OR OLD.dead_lettered_at IS NOT NULL) AND
    ROW(NEW.delivered_at,NEW.dead_lettered_at) IS DISTINCT FROM ROW(OLD.delivered_at,OLD.dead_lettered_at) THEN
  RAISE EXCEPTION 'a delivered or dead-lettered event is final' USING ERRCODE = '23514';
 END IF;
 IF NEW.fence < OLD.fence OR NEW.delivery_attempts < OLD.delivery_attempts THEN
  RAISE EXCEPTION 'fence and attempts only move forward' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER clinical_outbox_dispatch_guard BEFORE UPDATE OR DELETE ON clinical_outbox FOR EACH ROW EXECUTE FUNCTION clinical_outbox_dispatch_guard();
