-- MEDICURIA V1248 - M08: a medicine handed to the wrong person does not use up the prescription of the right one.
-- The pharmacy records "given in error" and tells this service. The hand-over stays exactly as it was written; the ticket gets a settled stop row with
-- the resolution GIVEN_IN_ERROR, and its quantity can be released again. A guard keeps this ending for tickets that really have a hand-over.
-- Rollback: put the two-value check back once no row carries the new value.
BEGIN;
ALTER TABLE medication_release_stops DROP CONSTRAINT medication_release_stops_resolution_check;
ALTER TABLE medication_release_stops ADD CONSTRAINT medication_release_stops_resolution_check
 CHECK (resolution IS NULL OR resolution IN ('HANDOVER_DID_NOT_OCCUR','HANDOVER_OCCURRED','GIVEN_IN_ERROR'));
CREATE FUNCTION medication_given_in_error_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF NEW.resolution = 'GIVEN_IN_ERROR' AND NOT EXISTS (SELECT 1 FROM medication_release_handovers h WHERE h.tenant_id = NEW.tenant_id AND h.ticket_id = NEW.ticket_id) THEN
  RAISE EXCEPTION 'given in error needs a recorded handover' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
REVOKE ALL ON FUNCTION medication_given_in_error_guard() FROM PUBLIC;
CREATE TRIGGER medication_given_in_error_guard BEFORE INSERT OR UPDATE ON medication_release_stops FOR EACH ROW EXECUTE FUNCTION medication_given_in_error_guard();
COMMIT;
