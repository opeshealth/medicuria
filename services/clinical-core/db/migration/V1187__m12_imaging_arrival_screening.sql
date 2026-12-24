-- MEDICURIA V1187 - M12 safety screening at arrival (drawing 8-imaging.html, Arrival queue, "Safety screening" form 8-1735..1738;
-- docs/knowledge/accounts/08-imaging.md item 118). Additive only.
--
-- The screening asked when the doctor ordered the examination (V101) is unchanged. This table records the questions asked again when the
-- patient arrives in the department: the answers, the allergies (contrast, drugs, latex) and the outcome.
--   kind ARRIVAL  outcome CLEARED  the patient may be scanned
--   kind ARRIVAL  outcome REVIEW   a safety answer needs a second look: the scan is refused until a reviewer decides
--   kind REVIEW   outcome CLEARED | DECLINED   the reviewer's decision on the latest REVIEW
-- The latest row of a request decides. Rows are never changed or deleted: a new screening is a new row.
-- The database refuses an acquisition while the latest arrival screening is REVIEW or DECLINED (a patient-safety rule, not a setting), and
-- refuses a review written by the person who recorded the REVIEW when the hospital's "risky screening second person" rule (V870) is on.
CREATE TABLE imaging_arrival_screenings (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 screening_id uuid NOT NULL,
 command_id uuid NOT NULL,
 request_id uuid NOT NULL,
 kind text NOT NULL CHECK (kind IN ('ARRIVAL','REVIEW')),
 outcome text NOT NULL CHECK (outcome IN ('CLEARED','REVIEW','DECLINED')),
 answers jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(answers) = 'object'),
 allergy_contrast boolean,
 allergy_drugs boolean,
 allergy_latex boolean,
 allergy_note text CHECK (allergy_note IS NULL OR length(allergy_note) <= 500),
 reason_code text CHECK (reason_code IS NULL OR reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9:._/#-]{8,200}$'),
 PRIMARY KEY (tenant_id, facility_id, screening_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, facility_id, request_id) REFERENCES imaging_requests(tenant_id, facility_id, request_id),
 CHECK ((kind = 'ARRIVAL' AND outcome IN ('CLEARED','REVIEW')) OR (kind = 'REVIEW' AND outcome IN ('CLEARED','DECLINED') AND reason_code IS NOT NULL))
);
CREATE INDEX imaging_arrival_screenings_request_idx ON imaging_arrival_screenings(tenant_id, facility_id, request_id, recorded_at DESC);
ALTER TABLE imaging_arrival_screenings ENABLE ROW LEVEL SECURITY;
ALTER TABLE imaging_arrival_screenings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON imaging_arrival_screenings FROM PUBLIC;

-- Append-only; a review answers the latest REVIEW row of the same request, by someone else when the V870 rule asks for it.
CREATE FUNCTION imaging_arrival_screenings_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE latest imaging_arrival_screenings%ROWTYPE; second_person boolean;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'arrival screenings are append-only' USING ERRCODE = '23514'; END IF;
 IF NOT EXISTS (SELECT 1 FROM imaging_requests r WHERE r.tenant_id = NEW.tenant_id AND r.facility_id = NEW.facility_id AND r.request_id = NEW.request_id
                AND r.cancelled_at IS NULL AND r.lifecycle_state IN ('REQUESTED','SCHEDULED')) THEN
  RAISE EXCEPTION 'an arrival screening needs a live request that is not yet scanned' USING ERRCODE = '23514'; END IF;
 IF NEW.kind = 'REVIEW' THEN
  SELECT * INTO latest FROM imaging_arrival_screenings s WHERE s.tenant_id = NEW.tenant_id AND s.facility_id = NEW.facility_id AND s.request_id = NEW.request_id
   ORDER BY s.recorded_at DESC, s.screening_id DESC LIMIT 1;
  IF NOT FOUND OR latest.outcome <> 'REVIEW' THEN RAISE EXCEPTION 'a review answers an arrival screening waiting for review' USING ERRCODE = '23514'; END IF;
  SELECT st.risky_screening_second_person INTO second_person FROM imaging_settings st WHERE st.tenant_id = NEW.tenant_id AND st.facility_id = NEW.facility_id
   ORDER BY st.version DESC LIMIT 1;
  IF COALESCE(second_person, true) AND latest.recorded_by = NEW.recorded_by THEN
   RAISE EXCEPTION 'separation of duties: the reviewer must differ from the person who asked for the review' USING ERRCODE = '23514'; END IF;
 END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER imaging_arrival_screenings_guard BEFORE INSERT OR UPDATE OR DELETE ON imaging_arrival_screenings FOR EACH ROW EXECUTE FUNCTION imaging_arrival_screenings_guard();

-- Patient safety: no scan while the latest arrival screening waits for review or was declined. Runs beside the V102 acquisition guard.
CREATE FUNCTION imaging_acquisitions_arrival_screening_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE latest_outcome text;
BEGIN
 SELECT s.outcome INTO latest_outcome FROM imaging_arrival_screenings s WHERE s.tenant_id = NEW.tenant_id AND s.facility_id = NEW.facility_id AND s.request_id = NEW.request_id
  ORDER BY s.recorded_at DESC, s.screening_id DESC LIMIT 1;
 IF latest_outcome IN ('REVIEW','DECLINED') THEN
  RAISE EXCEPTION 'the arrival safety screening is not cleared' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER imaging_acquisitions_arrival_screening_guard BEFORE INSERT ON imaging_acquisitions FOR EACH ROW EXECUTE FUNCTION imaging_acquisitions_arrival_screening_guard();

-- Two more ledger event names (the list of V630 plus these).
ALTER TABLE imaging_events DROP CONSTRAINT imaging_events_event_type_check;
ALTER TABLE imaging_events ADD CONSTRAINT imaging_events_event_type_check
 CHECK (event_type IN ('REQUESTED','SCREENING_REVIEWED','BOOKED','BOOKING_RELEASED','ACQUIRED','CANCELLED','REPORT_DRAFTED','REPORT_EDITED',
   'REPORT_SUBMITTED','REPORT_VERIFIED','REPORT_RETURNED','CRITICAL_FINDING_FLAGGED','PACS_LAUNCHED','PACS_LAUNCH_REFUSED','REPORT_ACKNOWLEDGED',
   'VIEWER_OPENED','WORKLIST_PUBLISHED','WORKLIST_WITHDRAWN',
   'VET_ACCEPTED','ORDER_RETURNED','ORDER_RESENT','ARRIVED','NO_SHOW','RESULTS_RELEASED','REPEAT_LOGGED',
   'CRITICAL_FINDING_ESCALATED','CRITICAL_ACKNOWLEDGED','CRITICAL_ATTEMPT_LOGGED','MEASUREMENTS_RECORDED',
   'ARRIVAL_SCREENED','ARRIVAL_SCREENING_REVIEWED'));
