-- MEDICURIA V1690 (M12, additive): an examination that waits for a doctor is not scanned by a way round.
--  1. An order the radiologist sent back to the doctor who asked (vetting_state RETURNED, V509) is not booked, checked in or scanned before the doctor
--     answers and sends it again. Until now only a hospital that asks for vetting of every order was protected; the doctor was told that the
--     examination waits for them, and the scan went on.
--  2. Safety answers held for the radiologist (REVIEW) or refused (DECLINED) at arrival (V1187) are cleared by the review only. Until now a second set of
--     answers with the outcome CLEARED, by the person who scans, took their place: the latest row decides.
--  3. A patient who is, or may be, pregnant is cleared at arrival with a note that says why, as the doctor must when asking (V1247). Not for an
--     ultrasound, and not when the doctor who asked wrote the reason with the request.
-- These are patient-safety rules like the one of V1187, not settings. Rows written before are not changed. No new grant: the functions run as the
-- writer, on tables the writer already reads. Apply with the service of the same release. Undo: db/undo/U1690.
BEGIN;
CREATE FUNCTION imaging_returned_order_waits_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 RAISE EXCEPTION 'the order was sent back to the doctor who asked' USING ERRCODE = '23514';
END $guard$;
REVOKE ALL ON FUNCTION imaging_returned_order_waits_guard() FROM PUBLIC;
CREATE TRIGGER imaging_requests_returned_order_waits BEFORE UPDATE ON imaging_requests FOR EACH ROW
 WHEN (NEW.vetting_state = 'RETURNED' AND (OLD.arrived_at IS NULL AND NEW.arrived_at IS NOT NULL
  OR NEW.lifecycle_state IS DISTINCT FROM OLD.lifecycle_state AND NEW.lifecycle_state IN ('SCHEDULED','ACQUIRED')))
 EXECUTE FUNCTION imaging_returned_order_waits_guard();

CREATE FUNCTION imaging_arrival_screenings_cleared_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE held text;
BEGIN
 SELECT s.outcome INTO held FROM imaging_arrival_screenings s WHERE s.tenant_id = NEW.tenant_id AND s.facility_id = NEW.facility_id AND s.request_id = NEW.request_id
  ORDER BY s.recorded_at DESC, s.screening_id DESC LIMIT 1;
 IF held IN ('REVIEW','DECLINED') THEN
  RAISE EXCEPTION 'the arrival safety screening is not cleared: only the review clears it' USING ERRCODE = '23514'; END IF;
 IF COALESCE(btrim(NEW.allergy_note), '') = ''
    AND EXISTS (SELECT 1 FROM jsonb_each_text(NEW.answers) q WHERE q.key ~* 'pregnan|grossesse|enceinte' AND upper(btrim(q.value)) NOT IN ('NO','NON','N','NOT APPLICABLE'))
    AND EXISTS (SELECT 1 FROM imaging_requests r WHERE r.tenant_id = NEW.tenant_id AND r.facility_id = NEW.facility_id AND r.request_id = NEW.request_id
     AND r.modality_code <> 'US' AND r.screening_confirm_reason IS NULL) THEN
  RAISE EXCEPTION 'the patient is or may be pregnant: write why the scan may go ahead' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $guard$;
REVOKE ALL ON FUNCTION imaging_arrival_screenings_cleared_guard() FROM PUBLIC;
CREATE TRIGGER imaging_arrival_screenings_cleared BEFORE INSERT ON imaging_arrival_screenings FOR EACH ROW
 WHEN (NEW.kind = 'ARRIVAL' AND NEW.outcome = 'CLEARED') EXECUTE FUNCTION imaging_arrival_screenings_cleared_guard();
COMMIT;
