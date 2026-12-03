-- V188 - M12 imaging: one-use viewer launches and the viewer session each one opens. Additive; authority-free (R188).
-- A row is written in the transaction that hands out a launch token. The viewer gateway redeems it once; the same row then bounds the viewer session. No token is stored.
CREATE TABLE imaging_viewer_launches (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 launch_id uuid NOT NULL,
 request_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 actor_id uuid NOT NULL,
 study_instance_uid text NOT NULL CHECK (length(study_instance_uid) <= 64 AND study_instance_uid ~ '^[0-9]+(\.[0-9]+)*$'),
 issued_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL,
 redeemed_at timestamptz,
 session_expires_at timestamptz,
 PRIMARY KEY (tenant_id, facility_id, launch_id),
 FOREIGN KEY (tenant_id, facility_id, request_id) REFERENCES imaging_requests(tenant_id, facility_id, request_id),
 CHECK (expires_at > issued_at AND expires_at <= issued_at + interval '300 seconds'),
 CHECK ((redeemed_at IS NULL) = (session_expires_at IS NULL)),
 CHECK (redeemed_at IS NULL OR (redeemed_at < expires_at AND session_expires_at > redeemed_at AND session_expires_at <= redeemed_at + interval '900 seconds'))
);
ALTER TABLE imaging_viewer_launches ENABLE ROW LEVEL SECURITY;
ALTER TABLE imaging_viewer_launches FORCE ROW LEVEL SECURITY;
REVOKE ALL ON imaging_viewer_launches FROM PUBLIC;

CREATE FUNCTION imaging_viewer_launches_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'INSERT' THEN
  IF NEW.redeemed_at IS NOT NULL THEN RAISE EXCEPTION 'a viewer launch starts unused' USING ERRCODE = '23514'; END IF;
  IF NOT EXISTS (SELECT 1 FROM imaging_requests r JOIN imaging_acquisitions a ON a.tenant_id = r.tenant_id AND a.facility_id = r.facility_id AND a.request_id = r.request_id
    WHERE r.tenant_id = NEW.tenant_id AND r.facility_id = NEW.facility_id AND r.request_id = NEW.request_id AND r.patient_id = NEW.patient_id AND a.study_instance_uid = NEW.study_instance_uid) THEN
   RAISE EXCEPTION 'a viewer launch names the acquired study of its own request and patient' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
 END IF;
 IF TG_OP = 'DELETE' OR OLD.redeemed_at IS NOT NULL OR NEW.redeemed_at IS NULL
   OR (to_jsonb(NEW) - 'redeemed_at' - 'session_expires_at') IS DISTINCT FROM (to_jsonb(OLD) - 'redeemed_at' - 'session_expires_at') THEN
  RAISE EXCEPTION 'a viewer launch is used once and never changed' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER imaging_viewer_launches_guard BEFORE INSERT OR UPDATE OR DELETE ON imaging_viewer_launches FOR EACH ROW EXECUTE FUNCTION imaging_viewer_launches_guard();
CREATE TRIGGER imaging_viewer_launches_no_truncate BEFORE TRUNCATE ON imaging_viewer_launches FOR EACH STATEMENT EXECUTE FUNCTION imaging_no_truncate();

-- Ledger entries of V188 (VIEWER_OPENED) and V189 (modality worklist).
ALTER TABLE imaging_events DROP CONSTRAINT imaging_events_event_type_check;
ALTER TABLE imaging_events ADD CONSTRAINT imaging_events_event_type_check
 CHECK (event_type IN ('REQUESTED','SCREENING_REVIEWED','BOOKED','BOOKING_RELEASED','ACQUIRED','CANCELLED','REPORT_DRAFTED','REPORT_EDITED',
   'REPORT_SUBMITTED','REPORT_VERIFIED','REPORT_RETURNED','CRITICAL_FINDING_FLAGGED','PACS_LAUNCHED','PACS_LAUNCH_REFUSED','REPORT_ACKNOWLEDGED',
   'VIEWER_OPENED','WORKLIST_PUBLISHED','WORKLIST_WITHDRAWN'));
