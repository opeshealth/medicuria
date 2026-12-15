-- MEDICURIA V509 - M12 imaging drawn workspace completion: the critical-finding consumer, imaging settings, vetting, arrival and
-- release steps, and the departmental registers (repeat/reject, machines and maintenance/QC, staff dose badges, contrast stock).
-- GATED BUILD, Issue #71: additive only; the module stays dark until MEDICURIA_M12_ENABLED and MEDICURIA_M12_AUTHORIZATION_REF are
-- configured by the hospital. Authority-free like V100/V101/V504 (runtime policies and grants: R509, applied separately).
--
-- Critical findings: imaging.critical_finding has been written to the outbox at report submission since V103 and nothing consumed it.
-- From here the submission transaction also writes imaging_critical_alerts (the consumer): one OPEN alert per critical report version,
-- addressed to the requesting clinician, with the acknowledgement deadline and escalation role stamped from the facility settings in
-- force at that moment (imaging_settings below; the settings function is re-checked by the insert guard, so the stamped values cannot
-- be forged). Mirrors M11 lab_critical_notifications: a timer only records an escalation; the alert stays OPEN until a human
-- acknowledges it after read-back. There is no timeout-close status.
-- Settings: every new hospital choice is a versioned row here (ack minutes, escalation role, vetting required), never a constant in
-- code or SQL; without a row the catalogue defaults apply (30 minutes; no escalation role; vetting not required, so an order still
-- reaches the department straight from the doctor unless the hospital switches vetting on).

-- ---- imaging settings (append-only versions; the table is its own audit trail) ----------------------------------------------------
CREATE TABLE imaging_settings (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 version bigint NOT NULL CHECK (version >= 1),
 command_id uuid NOT NULL,
 ack_minutes integer NOT NULL CHECK (ack_minutes BETWEEN 1 AND 1440),
 escalate_to_role_code text CHECK (escalate_to_role_code IS NULL OR escalate_to_role_code ~ '^[A-Z][A-Z0-9_]{1,63}$'),
 vetting_required boolean NOT NULL,
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE FUNCTION imaging_settings_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'imaging settings are append-only' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER imaging_settings_guard BEFORE UPDATE OR DELETE ON imaging_settings FOR EACH ROW EXECUTE FUNCTION imaging_settings_guard();
ALTER TABLE imaging_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE imaging_settings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON imaging_settings FROM PUBLIC;
REVOKE ALL ON FUNCTION imaging_settings_guard() FROM PUBLIC;

-- The settings in force, as Java and the database guards read them (caller's row scope; grants in R509). Defaults are the facility
-- catalogue: 30 minutes to acknowledge a critical finding (industry practice for critical-result notification), no named escalation
-- role, vetting off (shortest path: the order reaches imaging straight from the doctor; a hospital may switch vetting on).
CREATE FUNCTION imaging_critical_ack_minutes(p_tenant uuid, p_facility uuid) RETURNS integer LANGUAGE sql STABLE AS $f$
 SELECT COALESCE((SELECT s.ack_minutes FROM imaging_settings s WHERE s.tenant_id = p_tenant AND s.facility_id = p_facility ORDER BY s.version DESC LIMIT 1), 30)
$f$;
CREATE FUNCTION imaging_critical_escalate_to_role(p_tenant uuid, p_facility uuid) RETURNS text LANGUAGE sql STABLE AS $f$
 SELECT (SELECT s.escalate_to_role_code FROM imaging_settings s WHERE s.tenant_id = p_tenant AND s.facility_id = p_facility ORDER BY s.version DESC LIMIT 1)
$f$;
CREATE FUNCTION imaging_vetting_required(p_tenant uuid, p_facility uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT COALESCE((SELECT s.vetting_required FROM imaging_settings s WHERE s.tenant_id = p_tenant AND s.facility_id = p_facility ORDER BY s.version DESC LIMIT 1), false)
$f$;
REVOKE ALL ON FUNCTION imaging_critical_ack_minutes(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION imaging_critical_escalate_to_role(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION imaging_vetting_required(uuid, uuid) FROM PUBLIC;

-- ---- critical-finding alerts (consumer store) -------------------------------------------------------------------------------------
CREATE TABLE imaging_critical_alerts (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 alert_id uuid NOT NULL,
 raising_command_id uuid,
 report_version_id uuid NOT NULL,
 request_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 recipient_id uuid NOT NULL,
 status text NOT NULL CHECK (status IN ('OPEN', 'ACKNOWLEDGED')),
 version integer NOT NULL CHECK (version >= 1),
 raised_at timestamptz NOT NULL,
 ack_minutes integer NOT NULL CHECK (ack_minutes BETWEEN 1 AND 1440),
 due_at timestamptz NOT NULL,
 escalate_to_role_code text CHECK (escalate_to_role_code IS NULL OR escalate_to_role_code ~ '^[A-Z][A-Z0-9_]{1,63}$'),
 escalated_at timestamptz,
 acknowledged_by uuid,
 acknowledged_at timestamptz,
 read_back_confirmed boolean NOT NULL DEFAULT false,
 ack_note text CHECK (ack_note IS NULL OR length(ack_note) <= 300),
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9:._/#-]{8,200}$'),
 PRIMARY KEY (tenant_id, facility_id, alert_id),
 UNIQUE (tenant_id, facility_id, report_version_id),
 UNIQUE (tenant_id, facility_id, raising_command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, facility_id, report_version_id) REFERENCES imaging_report_versions(tenant_id, facility_id, version_id),
 FOREIGN KEY (tenant_id, facility_id, request_id) REFERENCES imaging_requests(tenant_id, facility_id, request_id),
 CHECK (due_at = raised_at + (ack_minutes::text || ' minutes')::interval),
 CHECK ((status = 'ACKNOWLEDGED') = (acknowledged_by IS NOT NULL AND acknowledged_at IS NOT NULL AND read_back_confirmed)),
 CHECK (status = 'ACKNOWLEDGED' OR (acknowledged_by IS NULL AND acknowledged_at IS NULL AND NOT read_back_confirmed)),
 CHECK (escalated_at IS NULL OR escalated_at >= raised_at)
);
CREATE INDEX imaging_critical_alerts_recipient_idx ON imaging_critical_alerts(tenant_id, facility_id, recipient_id, status, raised_at);
ALTER TABLE imaging_critical_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE imaging_critical_alerts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON imaging_critical_alerts FROM PUBLIC;

CREATE FUNCTION imaging_critical_alerts_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE r imaging_requests%ROWTYPE; v imaging_report_versions%ROWTYPE;
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'critical alerts are never deleted' USING ERRCODE = '23514'; END IF;
 IF TG_OP = 'INSERT' THEN
  SELECT * INTO v FROM imaging_report_versions WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND version_id = NEW.report_version_id;
  IF NOT FOUND OR NOT v.critical_finding OR v.submitted_at IS NULL THEN
   RAISE EXCEPTION 'a critical alert needs a submitted critical report version' USING ERRCODE = '23514'; END IF;
  SELECT * INTO r FROM imaging_requests WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND request_id = NEW.request_id;
  IF NOT FOUND OR v.request_id <> NEW.request_id OR r.patient_id <> NEW.patient_id OR r.requester_id <> NEW.recipient_id THEN
   RAISE EXCEPTION 'the alert recipient is the requesting clinician of this request' USING ERRCODE = '23514'; END IF;
  IF NEW.status <> 'OPEN' OR NEW.version <> 1 OR NEW.raised_at <> v.submitted_at OR NEW.escalated_at IS NOT NULL
     OR NEW.acknowledged_by IS NOT NULL OR NEW.read_back_confirmed THEN
   RAISE EXCEPTION 'a critical alert enters OPEN at submission, version 1' USING ERRCODE = '23514'; END IF;
  IF NEW.ack_minutes <> imaging_critical_ack_minutes(NEW.tenant_id, NEW.facility_id)
     OR NEW.escalate_to_role_code IS DISTINCT FROM imaging_critical_escalate_to_role(NEW.tenant_id, NEW.facility_id) THEN
   RAISE EXCEPTION 'ack minutes and escalation role are stamped from the imaging settings in force' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
 END IF;
 -- UPDATE: identity never changes; version advances by one; OPEN may be escalated once or acknowledged once; ACKNOWLEDGED is final.
 IF ROW(NEW.tenant_id, NEW.facility_id, NEW.alert_id, NEW.raising_command_id, NEW.report_version_id, NEW.request_id, NEW.patient_id,
        NEW.recipient_id, NEW.raised_at, NEW.ack_minutes, NEW.due_at, NEW.authorization_ref)
    IS DISTINCT FROM ROW(OLD.tenant_id, OLD.facility_id, OLD.alert_id, OLD.raising_command_id, OLD.report_version_id, OLD.request_id, OLD.patient_id,
        OLD.recipient_id, OLD.raised_at, OLD.ack_minutes, OLD.due_at, OLD.authorization_ref) THEN
  RAISE EXCEPTION 'critical alert identity is immutable' USING ERRCODE = '23514'; END IF;
 IF NEW.version <> OLD.version + 1 THEN RAISE EXCEPTION 'optimistic version must advance by one' USING ERRCODE = '23514'; END IF;
 IF OLD.status = 'ACKNOWLEDGED' THEN RAISE EXCEPTION 'an acknowledged critical alert is final' USING ERRCODE = '23514'; END IF;
 IF NEW.escalate_to_role_code IS DISTINCT FROM OLD.escalate_to_role_code THEN
  RAISE EXCEPTION 'the escalation role is stamped at raising and never changes' USING ERRCODE = '23514'; END IF;
 IF OLD.escalated_at IS NOT NULL AND NEW.escalated_at IS DISTINCT FROM OLD.escalated_at THEN
  RAISE EXCEPTION 'the escalation time is fixed once recorded' USING ERRCODE = '23514'; END IF;
 IF NEW.status = 'OPEN' THEN
  IF ROW(NEW.acknowledged_by, NEW.acknowledged_at, NEW.read_back_confirmed, NEW.ack_note)
     IS DISTINCT FROM ROW(OLD.acknowledged_by, OLD.acknowledged_at, OLD.read_back_confirmed, OLD.ack_note) THEN
   RAISE EXCEPTION 'an open alert changes only by escalation' USING ERRCODE = '23514'; END IF;
 END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER imaging_critical_alerts_guard BEFORE INSERT OR UPDATE OR DELETE ON imaging_critical_alerts FOR EACH ROW EXECUTE FUNCTION imaging_critical_alerts_guard();

CREATE TABLE imaging_critical_attempts (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 attempt_id uuid NOT NULL,
 command_id uuid NOT NULL,
 alert_id uuid NOT NULL,
 method_code text NOT NULL CHECK (method_code IN ('PHONE', 'PAGER', 'IN_PERSON', 'SECURE_MESSAGE')),
 outcome_code text NOT NULL CHECK (outcome_code IN ('REACHED', 'NO_ANSWER', 'LEFT_MESSAGE', 'WRONG_CONTACT')),
 attempted_by uuid NOT NULL,
 attempted_at timestamptz NOT NULL,
 reached_staff_id uuid,
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9:._/#-]{8,200}$'),
 PRIMARY KEY (tenant_id, facility_id, attempt_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, facility_id, alert_id) REFERENCES imaging_critical_alerts(tenant_id, facility_id, alert_id),
 CHECK ((outcome_code = 'REACHED') = (reached_staff_id IS NOT NULL))
);
CREATE INDEX imaging_critical_attempts_alert_idx ON imaging_critical_attempts(tenant_id, facility_id, alert_id, attempted_at);
ALTER TABLE imaging_critical_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE imaging_critical_attempts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON imaging_critical_attempts FROM PUBLIC;
CREATE FUNCTION imaging_critical_attempts_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'critical communication attempts are append-only' USING ERRCODE = '23514'; END IF;
 IF NOT EXISTS (SELECT 1 FROM imaging_critical_alerts a WHERE a.tenant_id = NEW.tenant_id AND a.facility_id = NEW.facility_id AND a.alert_id = NEW.alert_id AND a.status = 'OPEN') THEN
  RAISE EXCEPTION 'communication attempts are recorded only while the alert is open' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER imaging_critical_attempts_guard BEFORE INSERT OR UPDATE OR DELETE ON imaging_critical_attempts FOR EACH ROW EXECUTE FUNCTION imaging_critical_attempts_guard();

-- ---- vetting, arrival and release steps on the request ---------------------------------------------------------------------------
ALTER TABLE imaging_requests
 ADD COLUMN vetting_state text NOT NULL DEFAULT 'NEW' CHECK (vetting_state IN ('NEW', 'VETTED', 'RETURNED')),
 ADD COLUMN vetting_protocol text CHECK (vetting_protocol IS NULL OR length(btrim(vetting_protocol)) BETWEEN 1 AND 120),
 ADD COLUMN vetted_by uuid,
 ADD COLUMN vetted_at timestamptz,
 ADD COLUMN vetting_return_reason_code text CHECK (vetting_return_reason_code IS NULL OR vetting_return_reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 ADD COLUMN arrived_at timestamptz,
 ADD COLUMN arrived_by uuid,
 ADD COLUMN identity_checks jsonb CHECK (identity_checks IS NULL OR (jsonb_typeof(identity_checks) = 'object' AND pg_column_size(identity_checks) <= 2048)),
 ADD COLUMN preparation_code text CHECK (preparation_code IS NULL OR preparation_code IN ('YES', 'NO', 'NOT_NEEDED')),
 ADD COLUMN released_at timestamptz,
 ADD COLUMN released_by uuid,
 ADD COLUMN released_to_code text CHECK (released_to_code IS NULL OR released_to_code IN ('ORDERING_DOCTOR', 'ORDERING_DOCTOR_AND_PATIENT', 'ORDERING_DOCTOR_AND_REPRESENTATIVE')),
 ADD COLUMN release_collector_name text CHECK (release_collector_name IS NULL OR length(btrim(release_collector_name)) BETWEEN 1 AND 120),
 ADD COLUMN release_identity_checked boolean NOT NULL DEFAULT false,
 ADD CONSTRAINT imaging_requests_vetting_evidence_ck CHECK ((vetted_by IS NULL) = (vetted_at IS NULL)),
 ADD CONSTRAINT imaging_requests_vetted_by_ck CHECK (vetting_state = 'NEW' OR vetted_by IS NOT NULL),
 ADD CONSTRAINT imaging_requests_return_reason_ck CHECK (vetting_state <> 'RETURNED' OR vetting_return_reason_code IS NOT NULL),
 ADD CONSTRAINT imaging_requests_vetted_protocol_ck CHECK (vetting_state <> 'VETTED' OR (vetting_protocol IS NOT NULL AND vetting_return_reason_code IS NULL)),
 ADD CONSTRAINT imaging_requests_arrival_evidence_ck CHECK ((arrived_at IS NULL) = (arrived_by IS NULL) AND (arrived_at IS NULL) = (identity_checks IS NULL) AND (arrived_at IS NULL) = (preparation_code IS NULL)),
 ADD CONSTRAINT imaging_requests_release_evidence_ck CHECK (released_at IS NULL OR (released_by IS NOT NULL AND released_to_code IS NOT NULL AND release_identity_checked)),
 ADD CONSTRAINT imaging_requests_release_collector_ck CHECK (released_at IS NULL OR released_to_code = 'ORDERING_DOCTOR' OR release_collector_name IS NOT NULL);
CREATE INDEX imaging_requests_vetting_idx ON imaging_requests(tenant_id, facility_id, vetting_state, created_at) WHERE lifecycle_state = 'REQUESTED' AND cancelled_at IS NULL;

-- The request update guard of V498, extended: priority/contrast may be corrected only by the vetting acceptance itself; vetting moves
-- NEW -> VETTED or NEW -> RETURNED, and RETURNED -> NEW by the requester's resend; arrival and release are recorded once with their
-- evidence and never cleared; scheduling additionally requires vetting while the hospital setting is on; release requires a VERIFIED
-- request with no open critical alert.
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

-- The acquisition guard of V498, with the vetting setting also applied to the walk-in case.
CREATE OR REPLACE FUNCTION imaging_acquisitions_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE r imaging_requests%ROWTYPE; ident text;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'acquisition records are append-only' USING ERRCODE = '23514'; END IF;
 SELECT * INTO r FROM imaging_requests WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND request_id = NEW.request_id;
 IF NOT FOUND OR r.cancelled_at IS NOT NULL THEN RAISE EXCEPTION 'acquisition needs a live request' USING ERRCODE = '23514'; END IF;
 IF r.lifecycle_state = 'SCHEDULED' THEN
  IF NOT EXISTS (SELECT 1 FROM imaging_bookings b WHERE b.tenant_id = NEW.tenant_id AND b.facility_id = NEW.facility_id AND b.request_id = NEW.request_id AND b.status = 'ACTIVE') THEN
   RAISE EXCEPTION 'acquisition needs an active booking' USING ERRCODE = '23514'; END IF;
 ELSIF r.lifecycle_state = 'REQUESTED' AND r.screening_state IN ('CLEARED','REVIEW_APPROVED') AND clinical_order_flow_imaging_walk_in(NEW.tenant_id, NEW.facility_id) THEN
  IF imaging_vetting_required(NEW.tenant_id, NEW.facility_id) AND r.vetting_state <> 'VETTED' THEN
   RAISE EXCEPTION 'vetting is required before scanning (hospital setting)' USING ERRCODE = '23514'; END IF;
 ELSE
  RAISE EXCEPTION 'acquisition needs a SCHEDULED request, or a cleared REQUESTED one where walk-in is allowed' USING ERRCODE = '23514'; END IF;
 IF NEW.modality_code <> r.modality_code THEN RAISE EXCEPTION 'acquired modality differs from the requested modality' USING ERRCODE = '23514'; END IF;
 SELECT identity_status INTO ident FROM patient_master_index WHERE tenant_id = NEW.tenant_id AND patient_id = r.patient_id;
 IF ident IS NULL OR ident = 'MERGED' THEN RAISE EXCEPTION 'the patient identity is not usable (merged or unknown)' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END
$guard$;

-- ---- repeat and reject log -------------------------------------------------------------------------------------------------------
CREATE TABLE imaging_repeat_rejects (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 repeat_id uuid NOT NULL,
 command_id uuid NOT NULL,
 request_id uuid NOT NULL,
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 rejected_count integer NOT NULL CHECK (rejected_count BETWEEN 1 AND 100000),
 note text CHECK (note IS NULL OR length(note) <= 500),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9:._/#-]{8,200}$'),
 PRIMARY KEY (tenant_id, facility_id, repeat_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, facility_id, request_id) REFERENCES imaging_requests(tenant_id, facility_id, request_id)
);
CREATE INDEX imaging_repeat_rejects_request_idx ON imaging_repeat_rejects(tenant_id, facility_id, recorded_at DESC);
ALTER TABLE imaging_repeat_rejects ENABLE ROW LEVEL SECURITY;
ALTER TABLE imaging_repeat_rejects FORCE ROW LEVEL SECURITY;
REVOKE ALL ON imaging_repeat_rejects FROM PUBLIC;
CREATE FUNCTION imaging_repeat_rejects_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'repeat and reject entries are append-only' USING ERRCODE = '23514'; END IF;
 IF NOT EXISTS (SELECT 1 FROM imaging_acquisitions a WHERE a.tenant_id = NEW.tenant_id AND a.facility_id = NEW.facility_id AND a.request_id = NEW.request_id) THEN
  RAISE EXCEPTION 'a repeat or reject entry needs an acquisition for the request' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER imaging_repeat_rejects_guard BEFORE INSERT OR UPDATE OR DELETE ON imaging_repeat_rejects FOR EACH ROW EXECUTE FUNCTION imaging_repeat_rejects_guard();

-- ---- machines, maintenance and quality checks ------------------------------------------------------------------------------------
CREATE TABLE imaging_machines (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 machine_id uuid NOT NULL,
 command_id uuid NOT NULL,
 code text NOT NULL CHECK (code ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$'),
 name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
 room text NOT NULL CHECK (length(btrim(room)) BETWEEN 1 AND 80),
 modality_code text NOT NULL CHECK (modality_code ~ '^[A-Z]{1,4}$'),
 model text CHECK (model IS NULL OR length(btrim(model)) BETWEEN 1 AND 120),
 serial_number text CHECK (serial_number IS NULL OR length(btrim(serial_number)) BETWEEN 1 AND 80),
 ae_title text CHECK (ae_title IS NULL OR length(btrim(ae_title)) BETWEEN 1 AND 64),
 state_code text NOT NULL CHECK (state_code IN ('IN_SERVICE', 'RESTRICTED', 'OUT_OF_SERVICE')),
 next_service_date date,
 version integer NOT NULL CHECK (version >= 1),
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9:._/#-]{8,200}$'),
 PRIMARY KEY (tenant_id, facility_id, machine_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, code),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
ALTER TABLE imaging_machines ENABLE ROW LEVEL SECURITY;
ALTER TABLE imaging_machines FORCE ROW LEVEL SECURITY;
REVOKE ALL ON imaging_machines FROM PUBLIC;
CREATE FUNCTION imaging_machines_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'machines are never deleted; withdraw the machine instead' USING ERRCODE = '23514'; END IF;
 IF TG_OP = 'INSERT' THEN
  IF NEW.state_code <> 'IN_SERVICE' OR NEW.version <> 1 THEN
   RAISE EXCEPTION 'a machine enters the register IN_SERVICE, version 1' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
 END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.machine_id,NEW.command_id,NEW.code,NEW.name,NEW.room,NEW.modality_code,NEW.model,NEW.serial_number,NEW.ae_title,NEW.authorization_ref)
    IS DISTINCT FROM ROW(OLD.tenant_id,OLD.facility_id,OLD.machine_id,OLD.command_id,OLD.code,OLD.name,OLD.room,OLD.modality_code,OLD.model,OLD.serial_number,OLD.ae_title,OLD.authorization_ref) THEN
  RAISE EXCEPTION 'machine identity is immutable' USING ERRCODE = '23514'; END IF;
 IF NEW.version <> OLD.version + 1 THEN RAISE EXCEPTION 'optimistic version must advance by one' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER imaging_machines_guard BEFORE INSERT OR UPDATE OR DELETE ON imaging_machines FOR EACH ROW EXECUTE FUNCTION imaging_machines_guard();

CREATE TABLE imaging_maintenance_records (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 record_id uuid NOT NULL,
 command_id uuid NOT NULL,
 machine_id uuid NOT NULL,
 kind text NOT NULL CHECK (kind IN ('WORK_ORDER', 'QC_CHECK')),
 title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
 state_code text NOT NULL,
 due_date date,
 result_value text CHECK (result_value IS NULL OR length(result_value) <= 500),
 note text CHECK (note IS NULL OR length(note) <= 1000),
 reported_by uuid NOT NULL,
 reported_at timestamptz NOT NULL,
 updated_by uuid,
 updated_at timestamptz,
 version integer NOT NULL CHECK (version >= 1),
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9:._/#-]{8,200}$'),
 PRIMARY KEY (tenant_id, facility_id, record_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, facility_id, machine_id) REFERENCES imaging_machines(tenant_id, facility_id, machine_id),
 CHECK ((kind = 'WORK_ORDER' AND state_code IN ('OPEN', 'PLANNED', 'CLOSED')) OR (kind = 'QC_CHECK' AND state_code IN ('DUE', 'PASSED', 'FAILED'))),
 CHECK (state_code <> 'FAILED' OR note IS NOT NULL),
 CHECK ((updated_by IS NULL) = (updated_at IS NULL))
);
CREATE INDEX imaging_maintenance_records_machine_idx ON imaging_maintenance_records(tenant_id, facility_id, machine_id, reported_at DESC);
ALTER TABLE imaging_maintenance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE imaging_maintenance_records FORCE ROW LEVEL SECURITY;
REVOKE ALL ON imaging_maintenance_records FROM PUBLIC;
CREATE FUNCTION imaging_maintenance_records_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'maintenance records are never deleted' USING ERRCODE = '23514'; END IF;
 IF TG_OP = 'INSERT' THEN
  IF (NEW.kind = 'WORK_ORDER' AND NEW.state_code <> 'OPEN') OR (NEW.kind = 'QC_CHECK' AND NEW.state_code <> 'DUE') OR NEW.version <> 1 THEN
   RAISE EXCEPTION 'a work order enters OPEN and a quality check enters DUE, version 1' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
 END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.record_id,NEW.command_id,NEW.machine_id,NEW.kind,NEW.title,NEW.due_date,NEW.reported_by,NEW.reported_at,NEW.authorization_ref)
    IS DISTINCT FROM ROW(OLD.tenant_id,OLD.facility_id,OLD.record_id,OLD.command_id,OLD.machine_id,OLD.kind,OLD.title,OLD.due_date,OLD.reported_by,OLD.reported_at,OLD.authorization_ref) THEN
  RAISE EXCEPTION 'maintenance record identity is immutable' USING ERRCODE = '23514'; END IF;
 IF NEW.version <> OLD.version + 1 THEN RAISE EXCEPTION 'optimistic version must advance by one' USING ERRCODE = '23514'; END IF;
 IF OLD.state_code IN ('CLOSED', 'PASSED', 'FAILED') THEN
  RAISE EXCEPTION 'a closed work order or a recorded quality check is final' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER imaging_maintenance_records_guard BEFORE INSERT OR UPDATE OR DELETE ON imaging_maintenance_records FOR EACH ROW EXECUTE FUNCTION imaging_maintenance_records_guard();

-- ---- staff dose badges -----------------------------------------------------------------------------------------------------------
CREATE TABLE imaging_dose_badges (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 badge_id uuid NOT NULL,
 command_id uuid NOT NULL,
 wearer_id uuid NOT NULL,
 badge_code text NOT NULL CHECK (badge_code ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$'),
 period_label text NOT NULL CHECK (length(btrim(period_label)) BETWEEN 1 AND 80),
 month_msv numeric(10,3) NOT NULL CHECK (month_msv >= 0),
 year_msv numeric(10,3) NOT NULL CHECK (year_msv >= 0),
 state_code text NOT NULL CHECK (state_code IN ('WORN', 'SENT_FOR_READING')),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 sent_by uuid,
 sent_at timestamptz,
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9:._/#-]{8,200}$'),
 PRIMARY KEY (tenant_id, facility_id, badge_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 CHECK ((state_code = 'SENT_FOR_READING') = (sent_by IS NOT NULL AND sent_at IS NOT NULL))
);
CREATE INDEX imaging_dose_badges_wearer_idx ON imaging_dose_badges(tenant_id, facility_id, wearer_id, recorded_at DESC);
ALTER TABLE imaging_dose_badges ENABLE ROW LEVEL SECURITY;
ALTER TABLE imaging_dose_badges FORCE ROW LEVEL SECURITY;
REVOKE ALL ON imaging_dose_badges FROM PUBLIC;
CREATE FUNCTION imaging_dose_badges_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'dose badge readings are never deleted' USING ERRCODE = '23514'; END IF;
 IF TG_OP = 'INSERT' THEN
  IF NEW.state_code <> 'WORN' THEN RAISE EXCEPTION 'a badge reading enters as WORN' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
 END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.badge_id,NEW.command_id,NEW.wearer_id,NEW.badge_code,NEW.period_label,NEW.month_msv,NEW.year_msv,NEW.recorded_by,NEW.recorded_at,NEW.authorization_ref)
    IS DISTINCT FROM ROW(OLD.tenant_id,OLD.facility_id,OLD.badge_id,OLD.command_id,OLD.wearer_id,OLD.badge_code,OLD.period_label,OLD.month_msv,OLD.year_msv,OLD.recorded_by,OLD.recorded_at,OLD.authorization_ref) THEN
  RAISE EXCEPTION 'a dose reading is immutable; send it for reading instead' USING ERRCODE = '23514'; END IF;
 IF OLD.state_code <> 'WORN' OR NEW.state_code <> 'SENT_FOR_READING' THEN
  RAISE EXCEPTION 'a worn badge is sent for reading once' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER imaging_dose_badges_guard BEFORE INSERT OR UPDATE OR DELETE ON imaging_dose_badges FOR EACH ROW EXECUTE FUNCTION imaging_dose_badges_guard();

-- ---- contrast and consumable stock of the imaging room --------------------------------------------------------------------------
CREATE TABLE imaging_stock_items (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 item_id uuid NOT NULL,
 command_id uuid NOT NULL,
 name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 160),
 kind text NOT NULL CHECK (kind IN ('CONTRAST', 'CONSUMABLE')),
 lot text NOT NULL CHECK (length(btrim(lot)) BETWEEN 1 AND 80),
 expiry_date date,
 on_hand integer NOT NULL CHECK (on_hand >= 0),
 minimum integer NOT NULL CHECK (minimum >= 0),
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9:._/#-]{8,200}$'),
 PRIMARY KEY (tenant_id, facility_id, item_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, name, lot),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
ALTER TABLE imaging_stock_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE imaging_stock_items FORCE ROW LEVEL SECURITY;
REVOKE ALL ON imaging_stock_items FROM PUBLIC;
CREATE FUNCTION imaging_stock_items_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'stock items are never deleted; count them to zero instead' USING ERRCODE = '23514'; END IF;
 IF TG_OP = 'UPDATE' AND ROW(NEW.tenant_id,NEW.facility_id,NEW.item_id,NEW.command_id,NEW.name,NEW.kind,NEW.lot,NEW.expiry_date,NEW.authorization_ref)
    IS DISTINCT FROM ROW(OLD.tenant_id,OLD.facility_id,OLD.item_id,OLD.command_id,OLD.name,OLD.kind,OLD.lot,OLD.expiry_date,OLD.authorization_ref) THEN
  RAISE EXCEPTION 'stock item identity is immutable; only quantities change' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER imaging_stock_items_guard BEFORE INSERT OR UPDATE OR DELETE ON imaging_stock_items FOR EACH ROW EXECUTE FUNCTION imaging_stock_items_guard();

CREATE TABLE imaging_stock_movements (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 movement_id uuid NOT NULL,
 command_id uuid NOT NULL,
 item_id uuid NOT NULL,
 movement_kind text NOT NULL CHECK (movement_kind IN ('USED', 'WASTED', 'COUNTED')),
 quantity integer NOT NULL CHECK ((movement_kind = 'COUNTED' AND quantity >= 0) OR (movement_kind <> 'COUNTED' AND quantity >= 1)),
 reference text CHECK (reference IS NULL OR length(reference) <= 200),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9:._/#-]{8,200}$'),
 PRIMARY KEY (tenant_id, facility_id, movement_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, facility_id, item_id) REFERENCES imaging_stock_items(tenant_id, facility_id, item_id)
);
CREATE INDEX imaging_stock_movements_item_idx ON imaging_stock_movements(tenant_id, facility_id, item_id, recorded_at DESC);
ALTER TABLE imaging_stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE imaging_stock_movements FORCE ROW LEVEL SECURITY;
REVOKE ALL ON imaging_stock_movements FROM PUBLIC;
CREATE FUNCTION imaging_stock_movements_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'stock movements are append-only' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER imaging_stock_movements_guard BEFORE INSERT OR UPDATE OR DELETE ON imaging_stock_movements FOR EACH ROW EXECUTE FUNCTION imaging_stock_movements_guard();

-- The new tables are covered by the M39 cell write fence (V145).
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
