-- MEDICURIA V102 - M12 imaging scheduling LINK and acquisition (DICOM/IHE references only: no pixel data, no study bytes).
-- Scheduling is owned by M02 (scheduling-core): a booking here is a REFERENCE to an M02 appointment/resource plus the time window read through the M02 read contract at booking time.
-- Nothing in this file models rooms, slots or availability. Acquisition records the outcome and the DICOM Study Instance UID (a reference string) and series/instance COUNTS
-- (FHIR R4 ImagingStudy.numberOfSeries/numberOfInstances); the images themselves live in the PACS/object service and never in these tables or in events.
-- Additive; authority-free (policies/grants: R102).

CREATE TABLE imaging_bookings (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 booking_id uuid NOT NULL,
 command_id uuid NOT NULL,
 request_id uuid NOT NULL,
 appointment_ref uuid NOT NULL,
 resource_ref text NOT NULL CHECK (resource_ref ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$'),
 starts_at timestamptz NOT NULL,
 ends_at timestamptz NOT NULL,
 status text NOT NULL CHECK (status IN ('ACTIVE','RELEASED')),
 booked_by uuid NOT NULL,
 booked_at timestamptz NOT NULL,
 released_by uuid,
 released_at timestamptz,
 release_reason_code text CHECK (release_reason_code IS NULL OR release_reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9:._/#-]{8,200}$'),
 PRIMARY KEY (tenant_id, facility_id, booking_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, request_id) REFERENCES imaging_requests(tenant_id, facility_id, request_id),
 CHECK (ends_at > starts_at),
 CHECK ((status = 'RELEASED') = (released_at IS NOT NULL AND released_by IS NOT NULL AND release_reason_code IS NOT NULL))
);
-- One live booking per request, and one live M12 link per M02 appointment (the double-booking race of two requests on one appointment admits exactly one).
CREATE UNIQUE INDEX imaging_booking_one_active_per_request ON imaging_bookings(tenant_id, facility_id, request_id) WHERE status = 'ACTIVE';
CREATE UNIQUE INDEX imaging_booking_one_active_per_appointment ON imaging_bookings(tenant_id, facility_id, appointment_ref) WHERE status = 'ACTIVE';
ALTER TABLE imaging_bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE imaging_bookings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON imaging_bookings FROM PUBLIC;

CREATE FUNCTION imaging_bookings_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE r imaging_requests%ROWTYPE;
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'bookings are never deleted' USING ERRCODE = '23514'; END IF;
 IF TG_OP = 'INSERT' THEN
  SELECT * INTO r FROM imaging_requests WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND request_id = NEW.request_id;
  IF NOT FOUND OR r.cancelled_at IS NOT NULL OR r.lifecycle_state NOT IN ('REQUESTED','SCHEDULED') OR r.screening_state NOT IN ('CLEARED','REVIEW_APPROVED') THEN
   RAISE EXCEPTION 'a booking needs a live, screened request that is not yet acquired' USING ERRCODE = '23514';
  END IF;
  IF NEW.status <> 'ACTIVE' THEN RAISE EXCEPTION 'a booking enters ACTIVE' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.status <> 'ACTIVE' OR NEW.status <> 'RELEASED' OR
    ROW(NEW.tenant_id,NEW.facility_id,NEW.booking_id,NEW.command_id,NEW.request_id,NEW.appointment_ref,NEW.resource_ref,NEW.starts_at,NEW.ends_at,NEW.booked_by,NEW.booked_at,NEW.authorization_ref)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.booking_id,OLD.command_id,OLD.request_id,OLD.appointment_ref,OLD.resource_ref,OLD.starts_at,OLD.ends_at,OLD.booked_by,OLD.booked_at,OLD.authorization_ref) THEN
  RAISE EXCEPTION 'a booking can only be released once; its content is immutable' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER imaging_bookings_guard BEFORE INSERT OR UPDATE OR DELETE ON imaging_bookings FOR EACH ROW EXECUTE FUNCTION imaging_bookings_guard();

CREATE TABLE imaging_acquisitions (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 acquisition_id uuid NOT NULL,
 command_id uuid NOT NULL,
 request_id uuid NOT NULL,
 performed_by uuid NOT NULL,
 outcome text NOT NULL CHECK (outcome IN ('COMPLETED','PARTIAL')),
 modality_code text NOT NULL CHECK (modality_code ~ '^[A-Z]{1,4}$'),
 study_instance_uid text NOT NULL CHECK (study_instance_uid ~ '^[0-9]+(\.[0-9]+)*$' AND length(study_instance_uid) <= 64),
 number_of_series integer NOT NULL CHECK (number_of_series BETWEEN 0 AND 10000),
 number_of_instances integer NOT NULL CHECK (number_of_instances BETWEEN 0 AND 1000000),
 identity_confirmed boolean NOT NULL CHECK (identity_confirmed),
 performed_at timestamptz NOT NULL,
 recorded_at timestamptz NOT NULL,
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9:._/#-]{8,200}$'),
 PRIMARY KEY (tenant_id, facility_id, acquisition_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, request_id),
 CONSTRAINT imaging_acq_study_uid_unique UNIQUE (tenant_id, facility_id, study_instance_uid),
 FOREIGN KEY (tenant_id, facility_id, request_id) REFERENCES imaging_requests(tenant_id, facility_id, request_id)
);
ALTER TABLE imaging_acquisitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE imaging_acquisitions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON imaging_acquisitions FROM PUBLIC;

-- Append-only. The request must be SCHEDULED with an active booking, the modality must match the request, and the patient must not have been merged away since the request.
CREATE FUNCTION imaging_acquisitions_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE r imaging_requests%ROWTYPE; ident text;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'acquisition records are append-only' USING ERRCODE = '23514'; END IF;
 SELECT * INTO r FROM imaging_requests WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND request_id = NEW.request_id;
 IF NOT FOUND OR r.cancelled_at IS NOT NULL OR r.lifecycle_state <> 'SCHEDULED' THEN RAISE EXCEPTION 'acquisition needs a SCHEDULED, live request' USING ERRCODE = '23514'; END IF;
 IF NOT EXISTS (SELECT 1 FROM imaging_bookings b WHERE b.tenant_id = NEW.tenant_id AND b.facility_id = NEW.facility_id AND b.request_id = NEW.request_id AND b.status = 'ACTIVE') THEN
  RAISE EXCEPTION 'acquisition needs an active booking' USING ERRCODE = '23514';
 END IF;
 IF NEW.modality_code <> r.modality_code THEN RAISE EXCEPTION 'acquired modality differs from the requested modality' USING ERRCODE = '23514'; END IF;
 SELECT identity_status INTO ident FROM patient_master_index WHERE tenant_id = NEW.tenant_id AND patient_id = r.patient_id;
 IF ident IS NULL OR ident = 'MERGED' THEN RAISE EXCEPTION 'the patient identity is not usable (merged or unknown)' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER imaging_acquisitions_guard BEFORE INSERT OR UPDATE OR DELETE ON imaging_acquisitions FOR EACH ROW EXECUTE FUNCTION imaging_acquisitions_guard();
