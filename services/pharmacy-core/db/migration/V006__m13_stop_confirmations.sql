-- Confirmation is per dispense because the M08 contract permits one ticket and one stop resolution.
-- Existing local resolutions with no receipt remain eligible for idempotent reconciliation.
BEGIN;
ALTER TABLE medicuria_pharmacy.dispenses
 ADD COLUMN m08_stop_attempted_at timestamptz,
 ADD COLUMN m08_stop_confirmed_at timestamptz,
 ADD CONSTRAINT m13_stop_confirmation_requires_stop CHECK
  ((m08_stop_attempted_at IS NULL AND m08_stop_confirmed_at IS NULL) OR stop_requested),
 ADD CONSTRAINT m13_stop_confirmation_requires_attempt CHECK
  (m08_stop_confirmed_at IS NULL OR m08_stop_attempted_at IS NOT NULL);

CREATE FUNCTION medicuria_pharmacy.guard_stop_confirmation() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF OLD.m08_stop_confirmed_at IS NOT NULL AND NEW.m08_stop_confirmed_at IS DISTINCT FROM OLD.m08_stop_confirmed_at THEN
  RAISE EXCEPTION 'stop confirmation is final' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m13_stop_confirmation_guard BEFORE UPDATE OF m08_stop_confirmed_at ON medicuria_pharmacy.dispenses
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_stop_confirmation();

CREATE INDEX m13_pending_stop_confirmations ON medicuria_pharmacy.dispenses
 (cell_id,facility_id,m08_stop_attempted_at NULLS FIRST,dispense_id) WHERE stop_requested AND m08_stop_confirmed_at IS NULL;
CREATE INDEX m13_resolved_stops ON medicuria_pharmacy.dispense_exceptions
 (cell_id,facility_id,dispense_id,exception_id) WHERE kind='STOP_REQUESTED' AND status='RESOLVED';
CREATE INDEX m13_resolution_audit ON medicuria_pharmacy.audit_events
 (cell_id,facility_id,aggregate_id,seq) WHERE aggregate_type='EXCEPTION' AND action='RESOLVED';
COMMIT;
