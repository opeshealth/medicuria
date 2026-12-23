-- MEDICURIA V1244 - an event the receiving service refused can be sent again (HND-03).
-- The dispatcher gives up on an event after its attempts are spent (dead_lettered_at, V026). Until now nothing could take that mark away, so the message
-- was lost for good even after its cause was repaired. Now the hospital administrator sends it again from the list of undelivered hand-offs:
-- 1. clinical_outbox_resends: who asked, when, for which event and which failure. Append-only. One request serves one failure of one event.
-- 2. clinical_outbox_dispatch_guard: V026's rules, with one exception: the mark of an undelivered event may be taken away when a request for exactly
--    that failure exists. A delivered event stays final and the content stays immutable.
-- 3. An index for the list of undelivered events.
-- Additive: no existing row changes. Rollback: restore the V026 function body; the table may stay.
BEGIN;
CREATE TABLE clinical_outbox_resends (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 resend_id uuid NOT NULL,
 event_id uuid NOT NULL,
 dead_lettered_at timestamptz NOT NULL,
 error_class text CHECK (error_class IS NULL OR error_class ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 requested_by uuid NOT NULL,
 requested_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
 PRIMARY KEY (tenant_id, facility_id, resend_id),
 UNIQUE (tenant_id, facility_id, event_id, dead_lettered_at),
 FOREIGN KEY (tenant_id, facility_id, event_id) REFERENCES clinical_outbox (tenant_id, facility_id, event_id)
);
ALTER TABLE clinical_outbox_resends ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinical_outbox_resends FORCE ROW LEVEL SECURITY;
REVOKE ALL ON clinical_outbox_resends FROM PUBLIC;

CREATE FUNCTION clinical_outbox_resends_append_only() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 RAISE EXCEPTION 'a request to send again is never changed or deleted' USING ERRCODE = '23514';
END
$guard$;
CREATE TRIGGER clinical_outbox_resends_append_only BEFORE UPDATE OR DELETE ON clinical_outbox_resends
 FOR EACH ROW EXECUTE FUNCTION clinical_outbox_resends_append_only();

CREATE INDEX clinical_outbox_undelivered_idx ON clinical_outbox (tenant_id, facility_id, dead_lettered_at) WHERE dead_lettered_at IS NOT NULL;

CREATE OR REPLACE FUNCTION clinical_outbox_dispatch_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'outbox rows are never deleted' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.event_id,NEW.aggregate_type,NEW.aggregate_id,NEW.aggregate_revision,NEW.event_type,NEW.schema_version,NEW.correlation_id,NEW.payload,NEW.created_at)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.event_id,OLD.aggregate_type,OLD.aggregate_id,OLD.aggregate_revision,OLD.event_type,OLD.schema_version,OLD.correlation_id,OLD.payload,OLD.created_at) THEN
  RAISE EXCEPTION 'outbox event content is immutable' USING ERRCODE = '23514';
 END IF;
 IF OLD.delivered_at IS NOT NULL AND
    ROW(NEW.delivered_at,NEW.dead_lettered_at) IS DISTINCT FROM ROW(OLD.delivered_at,OLD.dead_lettered_at) THEN
  RAISE EXCEPTION 'a delivered event is final' USING ERRCODE = '23514';
 END IF;
 IF OLD.dead_lettered_at IS NOT NULL AND
    ROW(NEW.delivered_at,NEW.dead_lettered_at) IS DISTINCT FROM ROW(OLD.delivered_at,OLD.dead_lettered_at) THEN
  -- Only back to waiting, never straight to delivered, and only for a recorded request about this very failure.
  IF NEW.delivered_at IS NOT NULL OR NEW.dead_lettered_at IS NOT NULL OR NOT EXISTS (SELECT 1 FROM clinical_outbox_resends r
     WHERE r.tenant_id = OLD.tenant_id AND r.facility_id = OLD.facility_id AND r.event_id = OLD.event_id AND r.dead_lettered_at = OLD.dead_lettered_at) THEN
   RAISE EXCEPTION 'a dead-lettered event is final until it is sent again' USING ERRCODE = '23514';
  END IF;
 END IF;
 IF NEW.fence < OLD.fence OR NEW.delivery_attempts < OLD.delivery_attempts THEN
  RAISE EXCEPTION 'fence and attempts only move forward' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
-- The new table is covered by the M39 cell write fence (V145), same idempotent attach call as V1231.
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
