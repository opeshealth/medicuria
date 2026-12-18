-- MEDICURIA V522 - M12 imaging: the drawn "No show" step (8-imaging.html, imaging reception arrival detail), and the ledger/outbox event
-- names the V509 steps already write. DARK gated build (Issue #71): nothing here runs while the M12 gate is closed.
--
-- 1. No-show. A scheduled examination whose patient did not come is marked on the request: the time, the person and a coded reason
--    (no_show_at, no_show_by, no_show_reason_code) describe the CURRENT missed appointment; no_show_count counts every missed appointment
--    of the request and never decreases. The service releases the booking in the same command, so the slot is free again. Booking the
--    examination again clears the current record (the ledger keeps the NO_SHOW event). The lifecycle does not move (a request never goes
--    backwards). Additive; the grants are in R522. Rollback: ALTER TABLE imaging_requests DROP COLUMN no_show_at, DROP COLUMN no_show_by,
--    DROP COLUMN no_show_reason_code, DROP COLUMN no_show_count; and restore the V509 update guard.
-- 2. The imaging_events type list (V104/V148/V188) did not yet name the V509 steps (vetting, resend, arrival, release, repeat log and the
--    critical-finding acknowledgement and attempt events), so the ledger refused them. The list is extended here, with NO_SHOW.
ALTER TABLE imaging_requests
 ADD COLUMN no_show_at timestamptz,
 ADD COLUMN no_show_by uuid,
 ADD COLUMN no_show_reason_code text CHECK (no_show_reason_code IS NULL OR no_show_reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 ADD COLUMN no_show_count integer NOT NULL DEFAULT 0 CHECK (no_show_count >= 0),
 ADD CONSTRAINT imaging_requests_no_show_evidence_ck CHECK ((no_show_at IS NULL) = (no_show_by IS NULL) AND (no_show_at IS NULL) = (no_show_reason_code IS NULL)),
 ADD CONSTRAINT imaging_requests_no_show_count_ck CHECK (no_show_at IS NULL OR no_show_count >= 1);

ALTER TABLE imaging_events DROP CONSTRAINT imaging_events_event_type_check;
ALTER TABLE imaging_events ADD CONSTRAINT imaging_events_event_type_check
 CHECK (event_type IN ('REQUESTED','SCREENING_REVIEWED','BOOKED','BOOKING_RELEASED','ACQUIRED','CANCELLED','REPORT_DRAFTED','REPORT_EDITED',
   'REPORT_SUBMITTED','REPORT_VERIFIED','REPORT_RETURNED','CRITICAL_FINDING_FLAGGED','PACS_LAUNCHED','PACS_LAUNCH_REFUSED','REPORT_ACKNOWLEDGED',
   'VIEWER_OPENED','WORKLIST_PUBLISHED','WORKLIST_WITHDRAWN',
   'VET_ACCEPTED','ORDER_RETURNED','ORDER_RESENT','ARRIVED','NO_SHOW','RESULTS_RELEASED','REPEAT_LOGGED',
   'CRITICAL_FINDING_ESCALATED','CRITICAL_ACKNOWLEDGED','CRITICAL_ATTEMPT_LOGGED'));

-- The request update guard of V509, extended with the no-show rules above.
CREATE OR REPLACE FUNCTION imaging_requests_update_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'imaging requests are never deleted' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.request_id,NEW.command_id,NEW.patient_id,NEW.encounter_id,NEW.requester_id,NEW.accession_number,NEW.procedure_system,NEW.procedure_code,NEW.procedure_display,
        NEW.modality_code,NEW.indication,NEW.screening_config_id,NEW.screening_answers,NEW.created_at,NEW.authorization_ref)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.request_id,OLD.command_id,OLD.patient_id,OLD.encounter_id,OLD.requester_id,OLD.accession_number,OLD.procedure_system,OLD.procedure_code,OLD.procedure_display,
        OLD.modality_code,OLD.indication,OLD.screening_config_id,OLD.screening_answers,OLD.created_at,OLD.authorization_ref) THEN
  RAISE EXCEPTION 'imaging request content is immutable' USING ERRCODE = '23514'; END IF;
 IF NEW.version <> OLD.version + 1 THEN RAISE EXCEPTION 'optimistic version must advance by one' USING ERRCODE = '23514'; END IF;
 IF OLD.cancelled_at IS NOT NULL THEN RAISE EXCEPTION 'a cancelled request is final' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.priority,NEW.contrast_required) IS DISTINCT FROM ROW(OLD.priority,OLD.contrast_required)
    AND NOT (OLD.vetting_state = 'NEW' AND NEW.vetting_state = 'VETTED') THEN
  RAISE EXCEPTION 'priority and contrast change only when vetting accepts the order' USING ERRCODE = '23514'; END IF;
 -- vetting transitions
 IF NEW.vetting_state IS DISTINCT FROM OLD.vetting_state THEN
  IF OLD.vetting_state = 'NEW' AND NEW.vetting_state = 'VETTED' THEN
   IF NEW.vetted_by IS NULL OR NEW.vetted_at IS NULL OR NEW.vetting_protocol IS NULL OR NEW.vetting_return_reason_code IS NOT NULL THEN
    RAISE EXCEPTION 'accepting an order records the protocol, the person and the time' USING ERRCODE = '23514'; END IF;
  ELSIF OLD.vetting_state = 'NEW' AND NEW.vetting_state = 'RETURNED' THEN
   IF NEW.vetted_by IS NULL OR NEW.vetted_at IS NULL OR NEW.vetting_return_reason_code IS NULL THEN
    RAISE EXCEPTION 'returning an order records the reason, the person and the time' USING ERRCODE = '23514'; END IF;
  ELSIF OLD.vetting_state = 'RETURNED' AND NEW.vetting_state = 'NEW' THEN
   IF NEW.vetted_by IS NOT NULL OR NEW.vetted_at IS NOT NULL OR NEW.vetting_protocol IS NOT NULL THEN
    RAISE EXCEPTION 'a resent order starts vetting again without the old decision' USING ERRCODE = '23514'; END IF;
  ELSE
   RAISE EXCEPTION 'illegal vetting transition % -> %', OLD.vetting_state, NEW.vetting_state USING ERRCODE = '23514';
  END IF;
 ELSIF ROW(NEW.vetting_protocol,NEW.vetted_by,NEW.vetted_at,NEW.vetting_return_reason_code)
       IS DISTINCT FROM ROW(OLD.vetting_protocol,OLD.vetted_by,OLD.vetted_at,OLD.vetting_return_reason_code) THEN
  RAISE EXCEPTION 'vetting evidence changes only with its transition' USING ERRCODE = '23514'; END IF;
 -- no-show (V522): the current missed appointment is recorded on a scheduled, not-arrived request whose booking was released in the
 -- same command; it is cleared only by booking the examination again, and the number of missed appointments never goes down.
 IF NEW.no_show_count < OLD.no_show_count OR NEW.no_show_count > OLD.no_show_count + 1 THEN
  RAISE EXCEPTION 'the number of missed appointments only grows, one at a time' USING ERRCODE = '23514'; END IF;
 IF OLD.no_show_at IS NULL AND NEW.no_show_at IS NOT NULL THEN
  IF NEW.no_show_count <> OLD.no_show_count + 1 THEN RAISE EXCEPTION 'a missed appointment is counted once' USING ERRCODE = '23514'; END IF;
  IF OLD.lifecycle_state <> 'SCHEDULED' OR NEW.lifecycle_state <> 'SCHEDULED' OR NEW.arrived_at IS NOT NULL OR NEW.cancelled_at IS NOT NULL THEN
   RAISE EXCEPTION 'a no-show is recorded for a scheduled request that did not arrive' USING ERRCODE = '23514'; END IF;
  IF EXISTS (SELECT 1 FROM imaging_bookings b WHERE b.tenant_id = NEW.tenant_id AND b.facility_id = NEW.facility_id AND b.request_id = NEW.request_id AND b.status = 'ACTIVE') THEN
   RAISE EXCEPTION 'release the booking before recording the no-show' USING ERRCODE = '23514'; END IF;
 ELSIF OLD.no_show_at IS NOT NULL AND NEW.no_show_at IS NULL THEN
  IF NEW.no_show_count <> OLD.no_show_count THEN RAISE EXCEPTION 'clearing a no-show does not change the count' USING ERRCODE = '23514'; END IF;
  IF NEW.lifecycle_state <> 'SCHEDULED' OR NOT EXISTS (SELECT 1 FROM imaging_bookings b WHERE b.tenant_id = NEW.tenant_id AND b.facility_id = NEW.facility_id AND b.request_id = NEW.request_id AND b.status = 'ACTIVE') THEN
   RAISE EXCEPTION 'a no-show is cleared only by booking the examination again' USING ERRCODE = '23514'; END IF;
 ELSIF NEW.no_show_count <> OLD.no_show_count
    OR ROW(NEW.no_show_at,NEW.no_show_by,NEW.no_show_reason_code) IS DISTINCT FROM ROW(OLD.no_show_at,OLD.no_show_by,OLD.no_show_reason_code) THEN
  RAISE EXCEPTION 'a no-show record is not edited' USING ERRCODE = '23514'; END IF;
 IF NEW.no_show_at IS NOT NULL AND NEW.arrived_at IS NOT NULL AND OLD.arrived_at IS NULL THEN
  RAISE EXCEPTION 'book the missed examination again before recording the arrival' USING ERRCODE = '23514'; END IF;
 -- arrival: recorded once, with the three identity confirmations, and never cleared or changed
 IF OLD.arrived_at IS NOT NULL THEN
  IF ROW(NEW.arrived_at,NEW.arrived_by,NEW.identity_checks,NEW.preparation_code)
     IS DISTINCT FROM ROW(OLD.arrived_at,OLD.arrived_by,OLD.identity_checks,OLD.preparation_code) THEN
   RAISE EXCEPTION 'an arrival record is never changed' USING ERRCODE = '23514'; END IF;
 ELSIF NEW.arrived_at IS NOT NULL THEN
  IF NEW.identity_checks->>'nameConfirmed' IS DISTINCT FROM 'true'
     OR NEW.identity_checks->>'dobConfirmed' IS DISTINCT FROM 'true'
     OR NEW.identity_checks->>'examConfirmed' IS DISTINCT FROM 'true' THEN
   RAISE EXCEPTION 'arrival needs the name, date-of-birth/age and examination confirmations' USING ERRCODE = '23514'; END IF;
  IF NEW.lifecycle_state <> 'SCHEDULED' AND NOT (NEW.lifecycle_state = 'REQUESTED' AND NEW.screening_state IN ('CLEARED','REVIEW_APPROVED')) THEN
   RAISE EXCEPTION 'arrival is recorded for a scheduled or cleared walk-in request' USING ERRCODE = '23514'; END IF;
 END IF;
 -- release: recorded once on a verified request, never cleared or changed
 IF OLD.released_at IS NOT NULL THEN
  IF ROW(NEW.released_at,NEW.released_by,NEW.released_to_code,NEW.release_collector_name,NEW.release_identity_checked)
     IS DISTINCT FROM ROW(OLD.released_at,OLD.released_by,OLD.released_to_code,OLD.release_collector_name,OLD.release_identity_checked) THEN
   RAISE EXCEPTION 'a release record is never changed' USING ERRCODE = '23514'; END IF;
 ELSIF NEW.released_at IS NOT NULL THEN
  IF NEW.lifecycle_state <> 'VERIFIED' THEN
   RAISE EXCEPTION 'only a verified result is released' USING ERRCODE = '23514'; END IF;
  IF EXISTS (SELECT 1 FROM imaging_critical_alerts a WHERE a.tenant_id = NEW.tenant_id AND a.facility_id = NEW.facility_id AND a.request_id = NEW.request_id AND a.status = 'OPEN') THEN
   RAISE EXCEPTION 'an unacknowledged critical finding is communicated before release' USING ERRCODE = '23514'; END IF;
 END IF;
 -- Walk-in (V498): a request whose screening is cleared may be performed without an appointment when the hospital's order-flow setting allows it.
 IF OLD.lifecycle_state = 'REQUESTED' AND NEW.lifecycle_state = 'ACQUIRED' THEN
  IF NEW.screening_state NOT IN ('CLEARED','REVIEW_APPROVED') OR NOT clinical_order_flow_imaging_walk_in(NEW.tenant_id, NEW.facility_id) THEN
   RAISE EXCEPTION 'illegal lifecycle transition % -> %', OLD.lifecycle_state, NEW.lifecycle_state USING ERRCODE = '23514';
  END IF;
 ELSIF imaging_lifecycle_rank(NEW.lifecycle_state) IS NULL OR imaging_lifecycle_rank(NEW.lifecycle_state) NOT IN (imaging_lifecycle_rank(OLD.lifecycle_state), imaging_lifecycle_rank(OLD.lifecycle_state) + 1) THEN
  RAISE EXCEPTION 'illegal lifecycle transition % -> %', OLD.lifecycle_state, NEW.lifecycle_state USING ERRCODE = '23514'; END IF;
 IF NEW.screening_state <> OLD.screening_state THEN
  IF OLD.screening_state <> 'PENDING_REVIEW' OR NEW.screening_state NOT IN ('REVIEW_APPROVED','REVIEW_DECLINED')
     OR NOT EXISTS (SELECT 1 FROM imaging_screening_reviews r WHERE r.tenant_id = NEW.tenant_id AND r.facility_id = NEW.facility_id AND r.request_id = NEW.request_id
                    AND r.decision = CASE NEW.screening_state WHEN 'REVIEW_APPROVED' THEN 'APPROVED' ELSE 'DECLINED' END) THEN
   RAISE EXCEPTION 'screening state changes only through a recorded review of a pending screening' USING ERRCODE = '23514'; END IF;
 END IF;
 IF NEW.lifecycle_state <> OLD.lifecycle_state THEN
  IF NEW.lifecycle_state = 'SCHEDULED' THEN
   IF NOT EXISTS (SELECT 1 FROM imaging_bookings b WHERE b.tenant_id = NEW.tenant_id AND b.facility_id = NEW.facility_id AND b.request_id = NEW.request_id AND b.status = 'ACTIVE') THEN
    RAISE EXCEPTION 'SCHEDULED requires an active booking' USING ERRCODE = '23514'; END IF;
   IF imaging_vetting_required(NEW.tenant_id, NEW.facility_id) AND NEW.vetting_state <> 'VETTED' THEN
    RAISE EXCEPTION 'vetting is required before scheduling (hospital setting)' USING ERRCODE = '23514'; END IF;
  ELSIF NEW.lifecycle_state = 'ACQUIRED' AND NOT EXISTS (SELECT 1 FROM imaging_acquisitions a WHERE a.tenant_id = NEW.tenant_id AND a.facility_id = NEW.facility_id AND a.request_id = NEW.request_id) THEN
   RAISE EXCEPTION 'ACQUIRED requires an acquisition record' USING ERRCODE = '23514';
  ELSIF NEW.lifecycle_state = 'REPORTED' AND NOT EXISTS (SELECT 1 FROM imaging_report_versions v WHERE v.tenant_id = NEW.tenant_id AND v.facility_id = NEW.facility_id AND v.request_id = NEW.request_id
                                                         AND v.kind = 'ORIGINAL' AND v.status IN ('SUBMITTED','VERIFIED')) THEN
   RAISE EXCEPTION 'REPORTED requires a submitted report' USING ERRCODE = '23514';
  ELSIF NEW.lifecycle_state = 'VERIFIED' AND NOT EXISTS (SELECT 1 FROM imaging_report_versions v WHERE v.tenant_id = NEW.tenant_id AND v.facility_id = NEW.facility_id AND v.request_id = NEW.request_id
                                                         AND v.kind = 'ORIGINAL' AND v.status = 'VERIFIED') THEN
   RAISE EXCEPTION 'VERIFIED requires a verified report by a different person' USING ERRCODE = '23514';
  END IF;
 END IF;
 IF NEW.cancelled_at IS NOT NULL THEN
  IF NEW.lifecycle_state <> OLD.lifecycle_state OR OLD.lifecycle_state NOT IN ('REQUESTED','SCHEDULED') THEN
   RAISE EXCEPTION 'cancellation is only possible before acquisition and does not move the lifecycle' USING ERRCODE = '23514'; END IF;
  IF EXISTS (SELECT 1 FROM imaging_bookings b WHERE b.tenant_id = NEW.tenant_id AND b.facility_id = NEW.facility_id AND b.request_id = NEW.request_id AND b.status = 'ACTIVE') THEN
   RAISE EXCEPTION 'release the active booking before cancelling' USING ERRCODE = '23514'; END IF;
 END IF;
 RETURN NEW;
END
$guard$;
