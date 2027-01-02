-- MEDICURIA V1695 (M11, additive): the answer of an outside laboratory is attached to the record by another person than the one who typed it.
-- A typed result of our own laboratory has had this check since V092; a copied outside report did not, so one person could type it and release it.
-- Same setting as for our own results: lab.ownResultValidationAllowed (V1246, off as shipped). Sending an answer back stays open to everybody who may review.
-- Steps already recorded are not touched. Apply with the service of the same release. Undo: db/undo/U1695.
BEGIN;
CREATE FUNCTION lab_sendout_events_another_person() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE typed_by uuid;
BEGIN
 SELECT e.performed_by INTO typed_by FROM lab_sendout_events e
  WHERE e.tenant_id = NEW.tenant_id AND e.facility_id = NEW.facility_id AND e.sendout_id = NEW.sendout_id AND e.event_kind = 'RESULT_RECEIVED'
  ORDER BY e.performed_at DESC, e.event_id DESC LIMIT 1;
 IF typed_by = NEW.performed_by AND NOT lab_own_result_validation(NEW.tenant_id, NEW.facility_id) THEN
  RAISE EXCEPTION 'separation of duties: the person who typed an outside result cannot attach it' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
REVOKE ALL ON FUNCTION lab_sendout_events_another_person() FROM PUBLIC;
CREATE TRIGGER lab_sendout_events_another_person BEFORE INSERT ON lab_sendout_events FOR EACH ROW
 WHEN (NEW.event_kind = 'REVIEWED') EXECUTE FUNCTION lab_sendout_events_another_person();
COMMIT;
