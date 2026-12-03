-- MEDICURIA V185 - M11: what the laboratory alert relay did with the backlog it found when it first started in a facility.
-- The relay never deletes an event. One that a later event makes redundant is closed with a row here that names both. Authority-free: see db/runtime-authority/R185.
BEGIN;
CREATE TABLE lab_alert_relay_starts (
 tenant_id uuid NOT NULL, facility_id uuid NOT NULL, started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY (tenant_id, facility_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE TABLE lab_alert_suppressions (
 tenant_id uuid NOT NULL, facility_id uuid NOT NULL, event_id uuid NOT NULL,
 reason text NOT NULL CHECK (reason IN ('REPORT_AMENDED_LATER','CRITICAL_ALREADY_ACKNOWLEDGED')),
 superseding_event_id uuid NOT NULL CHECK (superseding_event_id <> event_id),
 suppressed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY (tenant_id, facility_id, event_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES lab_alert_relay_starts(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, facility_id, event_id) REFERENCES clinical_outbox(tenant_id, facility_id, event_id),
 FOREIGN KEY (tenant_id, facility_id, superseding_event_id) REFERENCES clinical_outbox(tenant_id, facility_id, event_id)
);
-- A critical alert nobody acknowledged can never be closed by this path, also not by a direct insert.
CREATE FUNCTION lab_alert_suppression_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'laboratory alert suppressions are append-only' USING ERRCODE = '23514'; END IF;
 IF NOT EXISTS (SELECT 1 FROM clinical_outbox o JOIN clinical_outbox l ON l.tenant_id=o.tenant_id AND l.facility_id=o.facility_id AND l.event_id=NEW.superseding_event_id
   WHERE o.tenant_id=NEW.tenant_id AND o.facility_id=NEW.facility_id AND o.event_id=NEW.event_id AND CASE NEW.reason
    WHEN 'CRITICAL_ALREADY_ACKNOWLEDGED' THEN o.event_type IN ('lab.critical.created','lab.critical.escalated') AND l.event_type='lab.critical.acknowledged' AND l.aggregate_id=o.aggregate_id
    ELSE o.event_type IN ('lab.report.released','lab.report.amended') AND l.event_type='lab.report.amended' AND l.dead_lettered_at IS NULL AND l.aggregate_revision>o.aggregate_revision
     AND l.payload->>'orderId'=o.payload->>'orderId' AND l.payload->>'recipientId'=o.payload->>'recipientId' END)
 THEN RAISE EXCEPTION 'the named event does not make this one redundant' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER lab_alert_suppression_guard BEFORE INSERT OR UPDATE OR DELETE ON lab_alert_suppressions FOR EACH ROW EXECUTE FUNCTION lab_alert_suppression_guard();
ALTER TABLE lab_alert_relay_starts ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_alert_relay_starts FORCE ROW LEVEL SECURITY;
ALTER TABLE lab_alert_suppressions ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_alert_suppressions FORCE ROW LEVEL SECURITY;
SELECT public.m39_attach_cell_write_fence();
COMMIT;
