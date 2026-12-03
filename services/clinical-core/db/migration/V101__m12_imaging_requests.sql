-- MEDICURIA V101 - M12 imaging requests (FHIR R4 ServiceRequest shape): the request header, the five-state lifecycle, the screening review and the accession counter.
-- Lifecycle (plan M12): REQUESTED -> SCHEDULED -> ACQUIRED -> REPORTED -> VERIFIED, forward only, plus cancellation history (a request cancelled before acquisition is final;
-- every change is also in the append-only imaging_events ledger, V104). The legal transitions are enforced HERE, not only in the service: a stage cannot be entered without
-- its evidence row (active booking V102, acquisition V102, submitted/verified report V103). A request cannot be created without an ACTIVE screening protocol (V100).
-- Patient identity, encounters (opaque id of the encrypted case aggregate) and procedure codes are referenced, never copied from a vocabulary: code meaning belongs to M30.
-- Additive; authority-free (policies/grants: R101).

CREATE TABLE imaging_accession_counters (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 next_value bigint NOT NULL CHECK (next_value >= 1),
 PRIMARY KEY (tenant_id, facility_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
ALTER TABLE imaging_accession_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE imaging_accession_counters FORCE ROW LEVEL SECURITY;
REVOKE ALL ON imaging_accession_counters FROM PUBLIC;
CREATE FUNCTION imaging_accession_counters_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'accession counters are never deleted' USING ERRCODE = '23514'; END IF;
 IF TG_OP = 'UPDATE' AND NEW.next_value <> OLD.next_value + 1 THEN RAISE EXCEPTION 'accession numbers only advance by one' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER imaging_accession_counters_guard BEFORE UPDATE OR DELETE ON imaging_accession_counters FOR EACH ROW EXECUTE FUNCTION imaging_accession_counters_guard();

CREATE FUNCTION imaging_lifecycle_rank(s text) RETURNS integer LANGUAGE sql IMMUTABLE AS
$rank$ SELECT CASE s WHEN 'REQUESTED' THEN 1 WHEN 'SCHEDULED' THEN 2 WHEN 'ACQUIRED' THEN 3 WHEN 'REPORTED' THEN 4 WHEN 'VERIFIED' THEN 5 END $rank$;

CREATE TABLE imaging_requests (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 request_id uuid NOT NULL,
 command_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 encounter_id uuid NOT NULL,
 requester_id uuid NOT NULL,
 accession_number text NOT NULL CHECK (accession_number ~ '^[0-9]{12}$'),
 procedure_system text NOT NULL CHECK (procedure_system IN ('LOINC','SNOMED-CT','RADLEX','LOCAL')),
 procedure_code text NOT NULL CHECK (procedure_code ~ '^[A-Za-z0-9][A-Za-z0-9.\-]{0,31}$'),
 procedure_display text NOT NULL CHECK (length(btrim(procedure_display)) BETWEEN 1 AND 200),
 modality_code text NOT NULL CHECK (modality_code ~ '^[A-Z]{1,4}$'),
 priority text NOT NULL CHECK (priority IN ('ROUTINE','URGENT','ASAP','STAT')),
 indication text NOT NULL CHECK (length(btrim(indication)) BETWEEN 1 AND 1000),
 contrast_required boolean NOT NULL,
 screening_config_id uuid NOT NULL,
 screening_answers jsonb NOT NULL CHECK (jsonb_typeof(screening_answers) = 'object' AND pg_column_size(screening_answers) <= 16384),
 screening_state text NOT NULL CHECK (screening_state IN ('CLEARED','PENDING_REVIEW','REVIEW_APPROVED','REVIEW_DECLINED')),
 lifecycle_state text NOT NULL CHECK (lifecycle_state IN ('REQUESTED','SCHEDULED','ACQUIRED','REPORTED','VERIFIED')),
 version integer NOT NULL CHECK (version >= 1),
 cancelled_at timestamptz,
 cancelled_by uuid,
 cancel_reason_code text CHECK (cancel_reason_code IS NULL OR cancel_reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 created_at timestamptz NOT NULL,
 updated_at timestamptz NOT NULL,
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9:._/#-]{8,200}$'),
 PRIMARY KEY (tenant_id, facility_id, request_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, accession_number),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 FOREIGN KEY (tenant_id, facility_id, screening_config_id) REFERENCES imaging_config_items(tenant_id, facility_id, config_id),
 CHECK ((cancelled_at IS NULL) = (cancelled_by IS NULL) AND (cancelled_at IS NULL) = (cancel_reason_code IS NULL)),
 CHECK (cancelled_at IS NULL OR lifecycle_state IN ('REQUESTED','SCHEDULED')),
 CHECK (lifecycle_state = 'REQUESTED' OR screening_state IN ('CLEARED','REVIEW_APPROVED'))
);
CREATE INDEX imaging_requests_patient_idx ON imaging_requests(tenant_id, patient_id, created_at);
CREATE INDEX imaging_requests_state_idx ON imaging_requests(tenant_id, facility_id, lifecycle_state, created_at);
ALTER TABLE imaging_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE imaging_requests FORCE ROW LEVEL SECURITY;
REVOKE ALL ON imaging_requests FROM PUBLIC;

CREATE TABLE imaging_screening_reviews (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 review_id uuid NOT NULL,
 command_id uuid NOT NULL,
 request_id uuid NOT NULL,
 reviewer_id uuid NOT NULL,
 decision text NOT NULL CHECK (decision IN ('APPROVED','DECLINED')),
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 reviewed_at timestamptz NOT NULL,
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9:._/#-]{8,200}$'),
 PRIMARY KEY (tenant_id, facility_id, review_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, request_id),
 FOREIGN KEY (tenant_id, facility_id, request_id) REFERENCES imaging_requests(tenant_id, facility_id, request_id)
);
ALTER TABLE imaging_screening_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE imaging_screening_reviews FORCE ROW LEVEL SECURITY;
REVOKE ALL ON imaging_screening_reviews FROM PUBLIC;

-- Insert guard: governed configuration must be ACTIVE for this modality; the request starts at REQUESTED; screening is either cleared by the requester's judgement or referred.
CREATE FUNCTION imaging_requests_insert_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF NEW.lifecycle_state <> 'REQUESTED' OR NEW.version <> 1 OR NEW.cancelled_at IS NOT NULL OR NEW.screening_state NOT IN ('CLEARED','PENDING_REVIEW') THEN
  RAISE EXCEPTION 'a request starts REQUESTED, version 1, screening CLEARED or PENDING_REVIEW' USING ERRCODE = '23514';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM imaging_config_items c WHERE c.tenant_id = NEW.tenant_id AND c.facility_id = NEW.facility_id AND c.config_id = NEW.screening_config_id
                AND c.config_kind = 'SCREENING_PROTOCOL' AND c.status = 'ACTIVE' AND c.config_key = NEW.modality_code) THEN
  RAISE EXCEPTION 'no ACTIVE governed screening protocol for this modality: the module refuses to act on empty configuration' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER imaging_requests_insert_guard BEFORE INSERT ON imaging_requests FOR EACH ROW EXECUTE FUNCTION imaging_requests_insert_guard();

-- Update guard: content is immutable; version moves by exactly one; lifecycle moves forward by at most one step and only with its evidence row; cancellation is final.
CREATE FUNCTION imaging_requests_update_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'imaging requests are never deleted' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.request_id,NEW.command_id,NEW.patient_id,NEW.encounter_id,NEW.requester_id,NEW.accession_number,NEW.procedure_system,NEW.procedure_code,NEW.procedure_display,
        NEW.modality_code,NEW.priority,NEW.indication,NEW.contrast_required,NEW.screening_config_id,NEW.screening_answers,NEW.created_at,NEW.authorization_ref)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.request_id,OLD.command_id,OLD.patient_id,OLD.encounter_id,OLD.requester_id,OLD.accession_number,OLD.procedure_system,OLD.procedure_code,OLD.procedure_display,
        OLD.modality_code,OLD.priority,OLD.indication,OLD.contrast_required,OLD.screening_config_id,OLD.screening_answers,OLD.created_at,OLD.authorization_ref) THEN
  RAISE EXCEPTION 'imaging request content is immutable' USING ERRCODE = '23514';
 END IF;
 IF NEW.version <> OLD.version + 1 THEN RAISE EXCEPTION 'optimistic version must advance by one' USING ERRCODE = '23514'; END IF;
 IF OLD.cancelled_at IS NOT NULL THEN RAISE EXCEPTION 'a cancelled request is final' USING ERRCODE = '23514'; END IF;
 IF imaging_lifecycle_rank(NEW.lifecycle_state) IS NULL OR imaging_lifecycle_rank(NEW.lifecycle_state) NOT IN (imaging_lifecycle_rank(OLD.lifecycle_state), imaging_lifecycle_rank(OLD.lifecycle_state) + 1) THEN
  RAISE EXCEPTION 'illegal lifecycle transition % -> %', OLD.lifecycle_state, NEW.lifecycle_state USING ERRCODE = '23514';
 END IF;
 IF NEW.screening_state <> OLD.screening_state THEN
  IF OLD.screening_state <> 'PENDING_REVIEW' OR NEW.screening_state NOT IN ('REVIEW_APPROVED','REVIEW_DECLINED')
     OR NOT EXISTS (SELECT 1 FROM imaging_screening_reviews r WHERE r.tenant_id = NEW.tenant_id AND r.facility_id = NEW.facility_id AND r.request_id = NEW.request_id
                    AND r.decision = CASE NEW.screening_state WHEN 'REVIEW_APPROVED' THEN 'APPROVED' ELSE 'DECLINED' END) THEN
   RAISE EXCEPTION 'screening state changes only through a recorded review of a pending screening' USING ERRCODE = '23514';
  END IF;
 END IF;
 IF NEW.lifecycle_state <> OLD.lifecycle_state THEN
  IF NEW.lifecycle_state = 'SCHEDULED' AND NOT EXISTS (SELECT 1 FROM imaging_bookings b WHERE b.tenant_id = NEW.tenant_id AND b.facility_id = NEW.facility_id AND b.request_id = NEW.request_id AND b.status = 'ACTIVE') THEN
   RAISE EXCEPTION 'SCHEDULED requires an active booking' USING ERRCODE = '23514';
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
   RAISE EXCEPTION 'cancellation is only possible before acquisition and does not move the lifecycle' USING ERRCODE = '23514';
  END IF;
  IF EXISTS (SELECT 1 FROM imaging_bookings b WHERE b.tenant_id = NEW.tenant_id AND b.facility_id = NEW.facility_id AND b.request_id = NEW.request_id AND b.status = 'ACTIVE') THEN
   RAISE EXCEPTION 'release the active booking before cancelling' USING ERRCODE = '23514';
  END IF;
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER imaging_requests_update_guard BEFORE UPDATE OR DELETE ON imaging_requests FOR EACH ROW EXECUTE FUNCTION imaging_requests_update_guard();

-- A screening review is append-only and separation of duties holds in the database: the reviewer is never the requester; only a pending screening is reviewed.
CREATE FUNCTION imaging_screening_reviews_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE r imaging_requests%ROWTYPE;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'screening reviews are append-only' USING ERRCODE = '23514'; END IF;
 SELECT * INTO r FROM imaging_requests WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND request_id = NEW.request_id;
 IF NOT FOUND OR r.screening_state <> 'PENDING_REVIEW' OR r.cancelled_at IS NOT NULL THEN RAISE EXCEPTION 'only a pending screening of a live request is reviewed' USING ERRCODE = '23514'; END IF;
 IF NEW.reviewer_id = r.requester_id THEN RAISE EXCEPTION 'separation of duties: the screening reviewer must differ from the requester' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER imaging_screening_reviews_guard BEFORE INSERT OR UPDATE OR DELETE ON imaging_screening_reviews FOR EACH ROW EXECUTE FUNCTION imaging_screening_reviews_guard();
