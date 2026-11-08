-- SYNQORIA V093 - M11 critical-result notifications (hazard H05 "missed critical result", ISO 14971) and released reports with amendment lineage
-- (FHIR R4 DiagnosticReport shape; the signed rendering is owned by M31 and is linked BY REFERENCE only). Additive, authority-free (R093 carries the grants).
-- GATED BUILD, disabled by default.
--
-- H05 controls in the database:
--  * a deferred constraint trigger makes it impossible to commit a VERIFIED critical result without its notification row (also through direct SQL);
--  * the escalation timer is governed configuration (V090 ESCALATION_TIMER). It is COPIED into the notification at creation. With no active timer the
--    notification has no timer: it simply stays OPEN and visible, can never be escalated by the clock and can never be marked acknowledged-by-timeout
--    (CHECKs below require a pinned timer and an elapsed due time). A timeout is never a clinical acknowledgement and is recorded as a distinct status;
--  * a human acknowledgement requires the acknowledging actor and the read-back confirmation;
--  * delivery itself is M37's: the events are written to the transactional outbox, publication is NOT acceptance.

CREATE TABLE lab_critical_notifications (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 notification_id uuid NOT NULL,
 result_id uuid NOT NULL,
 order_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 recipient_id uuid NOT NULL,
 interpretation text NOT NULL CHECK (interpretation IN ('CRITICAL_LOW','CRITICAL_HIGH')),
 status text NOT NULL CHECK (status IN ('OPEN','ESCALATED','ACKNOWLEDGED','ACKNOWLEDGED_BY_TIMEOUT')),
 version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
 created_at timestamptz NOT NULL,
 timer_config_id uuid,
 timer_seconds integer CHECK (timer_seconds IS NULL OR timer_seconds > 0),
 escalate_to_role_code text CHECK (escalate_to_role_code IS NULL OR escalate_to_role_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 due_at timestamptz,
 escalated_at timestamptz,
 acknowledged_by uuid,
 acknowledged_at timestamptz,
 read_back_confirmed boolean,
 ack_note text CHECK (ack_note IS NULL OR length(btrim(ack_note)) BETWEEN 1 AND 300),
 PRIMARY KEY (tenant_id, facility_id, notification_id),
 UNIQUE (tenant_id, facility_id, result_id),
 FOREIGN KEY (tenant_id, facility_id, result_id) REFERENCES lab_results(tenant_id, facility_id, result_id),
 FOREIGN KEY (tenant_id, facility_id, order_id) REFERENCES lab_orders(tenant_id, facility_id, order_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 FOREIGN KEY (tenant_id, facility_id, timer_config_id) REFERENCES lab_config_versions(tenant_id, facility_id, config_id),
 CHECK ((timer_config_id IS NULL) = (timer_seconds IS NULL) AND (timer_seconds IS NULL) = (due_at IS NULL) AND (timer_seconds IS NULL) = (escalate_to_role_code IS NULL)),
 CHECK (due_at IS NULL OR due_at = created_at + make_interval(secs => timer_seconds)),
 CHECK (escalated_at IS NULL OR (timer_seconds IS NOT NULL AND escalated_at >= due_at)),
 CHECK ((status IN ('ESCALATED')) = (escalated_at IS NOT NULL AND acknowledged_at IS NULL) OR status IN ('ACKNOWLEDGED','ACKNOWLEDGED_BY_TIMEOUT')),
 CHECK ((status IN ('ACKNOWLEDGED','ACKNOWLEDGED_BY_TIMEOUT')) = (acknowledged_at IS NOT NULL)),
 CHECK (status <> 'ACKNOWLEDGED' OR (acknowledged_by IS NOT NULL AND read_back_confirmed IS TRUE)),
 CHECK (status <> 'ACKNOWLEDGED_BY_TIMEOUT' OR (acknowledged_by IS NULL AND timer_seconds IS NOT NULL AND acknowledged_at >= due_at)),
 CHECK (status IN ('ACKNOWLEDGED') OR (read_back_confirmed IS NULL AND ack_note IS NULL))
);
CREATE INDEX lab_critical_open_idx ON lab_critical_notifications(tenant_id, facility_id, created_at) WHERE status IN ('OPEN','ESCALATED');
CREATE INDEX lab_critical_due_idx ON lab_critical_notifications(tenant_id, facility_id, due_at) WHERE status = 'OPEN' AND due_at IS NOT NULL;
ALTER TABLE lab_critical_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_critical_notifications FORCE ROW LEVEL SECURITY;
REVOKE ALL ON lab_critical_notifications FROM PUBLIC;

CREATE FUNCTION lab_critical_notifications_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'critical-result notifications are never deleted' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.notification_id,NEW.result_id,NEW.order_id,NEW.patient_id,NEW.recipient_id,NEW.interpretation,NEW.created_at,NEW.timer_config_id,NEW.timer_seconds,NEW.escalate_to_role_code,NEW.due_at)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.notification_id,OLD.result_id,OLD.order_id,OLD.patient_id,OLD.recipient_id,OLD.interpretation,OLD.created_at,OLD.timer_config_id,OLD.timer_seconds,OLD.escalate_to_role_code,OLD.due_at) THEN
  RAISE EXCEPTION 'notification content is immutable' USING ERRCODE = '23514';
 END IF;
 IF NOT ((OLD.status,NEW.status) IN (('OPEN','ESCALATED'),('OPEN','ACKNOWLEDGED'),('OPEN','ACKNOWLEDGED_BY_TIMEOUT'),('ESCALATED','ACKNOWLEDGED'),('ESCALATED','ACKNOWLEDGED_BY_TIMEOUT'))) THEN
  RAISE EXCEPTION 'invalid notification transition % -> %', OLD.status, NEW.status USING ERRCODE = '23514';
 END IF;
 IF NEW.version <> OLD.version + 1 THEN RAISE EXCEPTION 'notification version must advance by one' USING ERRCODE = '23514'; END IF;
 IF OLD.escalated_at IS NOT NULL AND NEW.escalated_at IS DISTINCT FROM OLD.escalated_at THEN RAISE EXCEPTION 'escalation facts are final' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER lab_critical_notifications_guard BEFORE UPDATE OR DELETE ON lab_critical_notifications FOR EACH ROW EXECUTE FUNCTION lab_critical_notifications_guard();

-- Manual communication attempts (phone, page, in person) are an append-only log; automatic delivery attempts live in M37.
CREATE TABLE lab_critical_attempts (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 attempt_id uuid NOT NULL,
 command_id uuid NOT NULL,
 notification_id uuid NOT NULL,
 method_code text NOT NULL CHECK (method_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 outcome_code text NOT NULL CHECK (outcome_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 attempted_by uuid NOT NULL,
 attempted_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, attempt_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, notification_id) REFERENCES lab_critical_notifications(tenant_id, facility_id, notification_id)
);
ALTER TABLE lab_critical_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_critical_attempts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON lab_critical_attempts FROM PUBLIC;
CREATE FUNCTION lab_append_only_guard() RETURNS trigger LANGUAGE plpgsql AS $ao$
BEGIN RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = '23514'; END
$ao$;
CREATE TRIGGER lab_critical_attempts_guard BEFORE UPDATE OR DELETE ON lab_critical_attempts FOR EACH ROW EXECUTE FUNCTION lab_append_only_guard();

-- H05 anchor: a VERIFIED critical result cannot be committed without its notification.
CREATE FUNCTION lab_results_critical_notified() RETURNS trigger LANGUAGE plpgsql AS $chk$
BEGIN
 IF NEW.status = 'VERIFIED' AND NEW.interpretation IN ('CRITICAL_LOW','CRITICAL_HIGH') AND NOT EXISTS (
    SELECT 1 FROM lab_critical_notifications n WHERE n.tenant_id = NEW.tenant_id AND n.facility_id = NEW.facility_id AND n.result_id = NEW.result_id) THEN
  RAISE EXCEPTION 'a verified critical result must have its critical-result notification (H05)' USING ERRCODE = '23514';
 END IF;
 RETURN NULL;
END
$chk$;
CREATE CONSTRAINT TRIGGER lab_results_critical_notified AFTER INSERT OR UPDATE ON lab_results DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION lab_results_critical_notified();

-- Released reports. A report is immutable in full; an amendment is a NEW row (version + 1) pointing at the report it amends, so the original is preserved.
CREATE TABLE lab_reports (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 report_id uuid NOT NULL,
 command_id uuid NOT NULL,
 order_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 recipient_id uuid NOT NULL,
 report_version integer NOT NULL CHECK (report_version >= 1),
 amends_report_id uuid,
 amendment_reason_code text CHECK (amendment_reason_code IS NULL OR amendment_reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 amendment_note text CHECK (amendment_note IS NULL OR length(btrim(amendment_note)) BETWEEN 1 AND 300),
 m31_document_id uuid,
 m31_document_version integer CHECK (m31_document_version IS NULL OR m31_document_version >= 1),
 m31_content_digest text CHECK (m31_content_digest IS NULL OR m31_content_digest ~ '^[0-9a-f]{64}$'),
 released_by uuid NOT NULL,
 released_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, report_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, order_id, report_version),
 UNIQUE (tenant_id, facility_id, amends_report_id),
 FOREIGN KEY (tenant_id, facility_id, order_id) REFERENCES lab_orders(tenant_id, facility_id, order_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 FOREIGN KEY (tenant_id, facility_id, amends_report_id) REFERENCES lab_reports(tenant_id, facility_id, report_id),
 CHECK ((report_version = 1) = (amends_report_id IS NULL)),
 CHECK ((amends_report_id IS NULL) = (amendment_reason_code IS NULL)),
 CHECK (amendment_note IS NULL OR amends_report_id IS NOT NULL),
 CHECK ((m31_document_id IS NULL) = (m31_content_digest IS NULL) AND (m31_document_id IS NULL) = (m31_document_version IS NULL))
);
ALTER TABLE lab_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_reports FORCE ROW LEVEL SECURITY;
REVOKE ALL ON lab_reports FROM PUBLIC;
CREATE FUNCTION lab_reports_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE prev_order uuid; prev_version integer;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'released reports are immutable; amend by a new version' USING ERRCODE = '23514'; END IF;
 IF NEW.amends_report_id IS NOT NULL THEN
  SELECT order_id, report_version INTO prev_order, prev_version FROM lab_reports
   WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND report_id = NEW.amends_report_id;
  IF prev_order IS DISTINCT FROM NEW.order_id OR NEW.report_version <> prev_version + 1 THEN
   RAISE EXCEPTION 'an amendment must follow the latest report of the same order' USING ERRCODE = '23514';
  END IF;
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER lab_reports_guard BEFORE INSERT OR UPDATE OR DELETE ON lab_reports FOR EACH ROW EXECUTE FUNCTION lab_reports_guard();

CREATE TABLE lab_report_results (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 report_id uuid NOT NULL,
 result_id uuid NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, report_id, result_id),
 FOREIGN KEY (tenant_id, facility_id, report_id) REFERENCES lab_reports(tenant_id, facility_id, report_id),
 FOREIGN KEY (tenant_id, facility_id, result_id) REFERENCES lab_results(tenant_id, facility_id, result_id)
);
ALTER TABLE lab_report_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_report_results FORCE ROW LEVEL SECURITY;
REVOKE ALL ON lab_report_results FROM PUBLIC;
CREATE FUNCTION lab_report_results_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE r_status text; r_order uuid; rep_order uuid;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'report contents are immutable' USING ERRCODE = '23514'; END IF;
 SELECT status, order_id INTO r_status, r_order FROM lab_results WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND result_id = NEW.result_id;
 SELECT order_id INTO rep_order FROM lab_reports WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND report_id = NEW.report_id;
 IF r_status IS DISTINCT FROM 'VERIFIED' OR r_order IS DISTINCT FROM rep_order THEN
  RAISE EXCEPTION 'a report contains only VERIFIED results of its own order' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER lab_report_results_guard BEFORE INSERT OR UPDATE OR DELETE ON lab_report_results FOR EACH ROW EXECUTE FUNCTION lab_report_results_guard();
