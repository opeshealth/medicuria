-- M12 imaging: measurements stored one by one on a study (drawing 8 "Echography measurements").
-- Append-only: a correction is a new row for the same measurement code; readers take the latest row per code.
CREATE TABLE imaging_study_measurements (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 measurement_id uuid NOT NULL,
 command_id uuid NOT NULL,
 request_id uuid NOT NULL,
 group_code text NOT NULL CHECK (group_code ~ '^[A-Za-z][A-Za-z ]{1,39}$'),
 measurement_code text NOT NULL CHECK (measurement_code ~ '^[a-z][a-z0-9_]{1,63}$'),
 value_text text NOT NULL CHECK (length(value_text) BETWEEN 1 AND 120),
 unit_code text CHECK (unit_code IS NULL OR unit_code ~ '^[A-Za-z%/0-9.]{1,16}$'),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9:._/#-]{8,200}$'),
 PRIMARY KEY (tenant_id, facility_id, measurement_id),
 UNIQUE (tenant_id, facility_id, command_id, measurement_code),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, facility_id, request_id) REFERENCES imaging_requests(tenant_id, facility_id, request_id)
);
CREATE INDEX imaging_study_measurements_request_idx ON imaging_study_measurements(tenant_id, facility_id, request_id, measurement_code, recorded_at DESC);
ALTER TABLE imaging_study_measurements ENABLE ROW LEVEL SECURITY;
ALTER TABLE imaging_study_measurements FORCE ROW LEVEL SECURITY;
REVOKE ALL ON imaging_study_measurements FROM PUBLIC;
CREATE FUNCTION imaging_study_measurements_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'study measurements are append-only' USING ERRCODE = '23514'; END IF;
 IF NOT EXISTS (SELECT 1 FROM imaging_acquisitions a WHERE a.tenant_id = NEW.tenant_id AND a.facility_id = NEW.facility_id AND a.request_id = NEW.request_id) THEN
  RAISE EXCEPTION 'measurements need an acquisition for the request' USING ERRCODE = '23514'; END IF;
 IF EXISTS (SELECT 1 FROM imaging_report_versions v WHERE v.tenant_id = NEW.tenant_id AND v.facility_id = NEW.facility_id AND v.request_id = NEW.request_id AND v.status = 'VERIFIED')
    AND NOT EXISTS (SELECT 1 FROM imaging_report_versions v WHERE v.tenant_id = NEW.tenant_id AND v.facility_id = NEW.facility_id AND v.request_id = NEW.request_id AND v.status = 'DRAFT') THEN
  RAISE EXCEPTION 'the report is verified; measurements reopen only with a draft amendment' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER imaging_study_measurements_guard BEFORE INSERT OR UPDATE OR DELETE ON imaging_study_measurements FOR EACH ROW EXECUTE FUNCTION imaging_study_measurements_guard();

ALTER TABLE imaging_events DROP CONSTRAINT imaging_events_event_type_check;
ALTER TABLE imaging_events ADD CONSTRAINT imaging_events_event_type_check
 CHECK (event_type IN ('REQUESTED','SCREENING_REVIEWED','BOOKED','BOOKING_RELEASED','ACQUIRED','CANCELLED','REPORT_DRAFTED','REPORT_EDITED',
   'REPORT_SUBMITTED','REPORT_VERIFIED','REPORT_RETURNED','CRITICAL_FINDING_FLAGGED','PACS_LAUNCHED','PACS_LAUNCH_REFUSED','REPORT_ACKNOWLEDGED',
   'VIEWER_OPENED','WORKLIST_PUBLISHED','WORKLIST_WITHDRAWN',
   'VET_ACCEPTED','ORDER_RETURNED','ORDER_RESENT','ARRIVED','NO_SHOW','RESULTS_RELEASED','REPEAT_LOGGED',
   'CRITICAL_FINDING_ESCALATED','CRITICAL_ACKNOWLEDGED','CRITICAL_ATTEMPT_LOGGED','MEASUREMENTS_RECORDED'));
