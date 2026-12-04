-- M20 -> health programmes (FIN) claim relay. A submitted claim is queued here in the SAME transaction as its audit and outbox rows, and a relay
-- posts it to the programmes exchange (POST /api/v1/programmes/outbox, dataset claims.claim.submitted.v1) with the outbox event id as the
-- idempotency key. Nothing is invented: the service date is what the preparer recorded, the eligibility is the one M20 holds; a claim
-- without them is held with its reason and never sent. Delivery is forward-only: PENDING -> DELIVERED | DEAD_LETTERED (after the attempt budget).
BEGIN;
-- The date of service as recorded when the claim is prepared. Optional for claims prepared earlier; never changed afterwards.
ALTER TABLE medicuria_insurance.claims ADD COLUMN service_date date;
CREATE FUNCTION medicuria_insurance.claim_service_date_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.service_date IS DISTINCT FROM OLD.service_date THEN RAISE EXCEPTION 'm20_service_date_is_immutable' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m20_claim_service_date_guard BEFORE UPDATE ON medicuria_insurance.claims
 FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.claim_service_date_guard();

CREATE TABLE medicuria_insurance.claim_relay(
 event_id uuid PRIMARY KEY REFERENCES medicuria_insurance.outbox(id),cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 claim_id uuid NOT NULL,claim_version integer NOT NULL CHECK(claim_version>=1),
 state varchar(14) NOT NULL DEFAULT 'PENDING' CHECK(state IN('PENDING','DELIVERED','DEAD_LETTERED')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts>=0),
 next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp(),lease_id uuid,lease_until timestamptz,
 last_error varchar(64) CHECK(last_error IS NULL OR last_error ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 delivered_at timestamptz,dead_lettered_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 FOREIGN KEY(cell_id,facility_id,claim_id) REFERENCES medicuria_insurance.claims(cell_id,facility_id,id),
 CHECK((state='DELIVERED')=(delivered_at IS NOT NULL)),CHECK((state='DEAD_LETTERED')=(dead_lettered_at IS NOT NULL))
);
CREATE INDEX m20_claim_relay_due ON medicuria_insurance.claim_relay(cell_id,facility_id,next_attempt_at) WHERE state='PENDING';
CREATE FUNCTION medicuria_insurance.claim_relay_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.version<>OLD.version+1 OR OLD.state<>'PENDING' OR NEW.attempts<OLD.attempts
  OR ROW(NEW.event_id,NEW.cell_id,NEW.facility_id,NEW.claim_id,NEW.claim_version,NEW.created_at)
   IS DISTINCT FROM ROW(OLD.event_id,OLD.cell_id,OLD.facility_id,OLD.claim_id,OLD.claim_version,OLD.created_at)
 THEN RAISE EXCEPTION 'm20_claim_relay_forward_only' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m20_claim_relay_guard BEFORE UPDATE ON medicuria_insurance.claim_relay FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.claim_relay_guard();
CREATE TRIGGER m20_no_delete BEFORE DELETE ON medicuria_insurance.claim_relay FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.no_delete();
ALTER TABLE medicuria_insurance.claim_relay ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_insurance.claim_relay FORCE ROW LEVEL SECURITY;
CREATE POLICY scope ON medicuria_insurance.claim_relay USING
 (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true))
 WITH CHECK(cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
GRANT SELECT,INSERT,UPDATE ON medicuria_insurance.claim_relay TO medicuria_insurance_runtime;
SELECT medicuria_insurance_fence.m39_attach_cell_write_fence();
COMMIT;
