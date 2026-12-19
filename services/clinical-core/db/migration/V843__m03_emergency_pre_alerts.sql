-- MEDICURIA V843 - M03 ambulance pre-alerts (drawing 10-emergency.html "New arrival" > card "Ambulance pre-alerts": Expected, What, From,
-- action "Arrived"; form "Ambulance pre-alert": What is coming, From, Minutes to arrival). No patient: a pre-alert is a department notice.
--   emergency_pre_alerts          one recorded pre-alert; never updated or deleted
--   emergency_pre_alert_closures  at most one closure per pre-alert (ARRIVED or CANCELLED); never updated or deleted
-- The command audit (consultation_audit) and the references-only outbox event are written in the same transaction by
-- org.medicuria.triage.PreAlerts. Grants and row policies: R843. The longest announced delay is the hospital setting
-- emergency.pre_alert_max_minutes (V844, default 600), stamped on the row as max_minutes so the database checks the same rule.
CREATE TABLE emergency_pre_alerts (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 alert_id uuid NOT NULL,
 command_id uuid NOT NULL,
 what text NOT NULL CHECK (what = btrim(what) AND length(what) BETWEEN 1 AND 1000),
 from_place text NOT NULL CHECK (from_place = btrim(from_place) AND length(from_place) BETWEEN 1 AND 200),
 expected_at timestamptz NOT NULL,
 max_minutes integer NOT NULL CHECK (max_minutes BETWEEN 1 AND 1440),
 content_digest text NOT NULL CHECK (content_digest ~ '^[0-9a-f]{64}$'),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 CHECK (expected_at >= recorded_at AND expected_at <= recorded_at + make_interval(mins => max_minutes)),
 PRIMARY KEY (tenant_id, facility_id, alert_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE INDEX emergency_pre_alerts_time_idx ON emergency_pre_alerts (tenant_id, facility_id, recorded_at DESC);
CREATE TABLE emergency_pre_alert_closures (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 alert_id uuid NOT NULL,
 command_id uuid NOT NULL,
 outcome text NOT NULL CHECK (outcome IN ('ARRIVED','CANCELLED')),
 closed_by uuid NOT NULL,
 closed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, alert_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, alert_id) REFERENCES emergency_pre_alerts(tenant_id, facility_id, alert_id)
);
ALTER TABLE emergency_pre_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE emergency_pre_alerts FORCE ROW LEVEL SECURITY;
ALTER TABLE emergency_pre_alert_closures ENABLE ROW LEVEL SECURITY;
ALTER TABLE emergency_pre_alert_closures FORCE ROW LEVEL SECURITY;
REVOKE ALL ON emergency_pre_alerts, emergency_pre_alert_closures FROM PUBLIC;
CREATE FUNCTION emergency_pre_alert_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'emergency pre-alerts are append-only' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER emergency_pre_alerts_guard BEFORE INSERT OR UPDATE OR DELETE ON emergency_pre_alerts
 FOR EACH ROW EXECUTE FUNCTION emergency_pre_alert_guard();
CREATE TRIGGER emergency_pre_alert_closures_guard BEFORE INSERT OR UPDATE OR DELETE ON emergency_pre_alert_closures
 FOR EACH ROW EXECUTE FUNCTION emergency_pre_alert_guard();
REVOKE ALL ON FUNCTION emergency_pre_alert_guard() FROM PUBLIC;
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
