-- MEDICURIA V1171 - M03: the doctor's home "My work" (drawing 2-doctor.html). Facility settings (registers/facility-settings.d/doctor-home.json),
-- append-only versions (author, time, reason) like consultation_display_settings (V1154). Without a row the defaults apply.
--   show_all_workflows  false (as drawn): no "All workflows" link at the foot of My work; the page itself stays reachable by its address
--   order_lookback      how many days back a doctor's tests and scans are followed on the tab "Awaiting investigations": 30, from 1 to 90
-- The Java service (ConsultationJdbc.changeHomeSettings) checks the same range as the CHECK below.
-- The index serves the doctor's own consultations (started_by), read each time the tabs are refreshed.
BEGIN;

CREATE TABLE consultation_home_settings (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 version bigint NOT NULL CHECK (version > 0),
 command_id uuid NOT NULL,
 show_all_workflows boolean NOT NULL,
 order_lookback integer NOT NULL CHECK (order_lookback BETWEEN 1 AND 90),
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE FUNCTION consultation_home_settings_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN RAISE EXCEPTION 'doctor home settings are append-only' USING ERRCODE = '23514'; END $guard$;
CREATE TRIGGER consultation_home_settings_guard BEFORE UPDATE OR DELETE ON consultation_home_settings FOR EACH ROW EXECUTE FUNCTION consultation_home_settings_guard();
ALTER TABLE consultation_home_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE consultation_home_settings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON consultation_home_settings FROM PUBLIC;
REVOKE ALL ON FUNCTION consultation_home_settings_guard() FROM PUBLIC;

CREATE INDEX consultation_queue_started_by_time ON consultation_queue_entries (tenant_id, facility_id, started_by, started_at) WHERE started_by IS NOT NULL;

-- The new table is covered by the M39 cell write fence (V145), same idempotent attach call as V1166.
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
