-- MEDICURIA V512 - M11 laboratory: quality-control runs, the analyzer (equipment) registry with its event log, and the
-- hospital's laboratory settings (STAT turnaround target, stop results on a failed control). GATED BUILD (Issue #71):
-- additive, authority-free like V090-V093 (grants and policies live in db/runtime-authority/R512). Ships EMPTY: no analyzer,
-- QC run or setting row is seeded; a hospital registers its own analyzers and sets its own values.
--
-- QC runs and equipment events are APPEND-ONLY (never edited, never deleted). An analyzer row's identity is immutable;
-- only its status facts move (status / qc_failed / next service date), each move advancing the version by one.
-- A FAILED control run marks its registered analyzer qc_failed and OUT_OF_SERVICE; a later PASSED run clears that (and only
-- that) cause. Result entry for a qc_failed analyzer is refused by the service while the lab-settings switch is on.
-- Settings are versioned rows: each change is a new row carrying its reason, the latest version is in force, and with no
-- row the registered industry defaults apply (STAT turnaround 60 minutes; stop on failed control ON) - see
-- registers/facility-settings.d/lab-turnaround.json. The two second-person rules (receive, validate) are NOT settings:
-- they stay enforced in the database exactly as before (V091/V092).

CREATE TABLE lab_qc_runs (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 qc_run_id uuid NOT NULL,
 command_id uuid NOT NULL,
 analyzer_code text NOT NULL CHECK (analyzer_code ~ '^[A-Za-z0-9][A-Za-z0-9._:\-]{0,63}$'),
 control_level text NOT NULL CHECK (control_level ~ '^[A-Za-z0-9][A-Za-z0-9._:\-]{0,63}$'),
 control_lot text CHECK (control_lot IS NULL OR length(btrim(control_lot)) BETWEEN 1 AND 80),
 measured_value numeric,
 target_value numeric,
 tolerance numeric CHECK (tolerance IS NULL OR tolerance >= 0),
 unit text CHECK (unit IS NULL OR unit ~ '^[^\s]{1,64}$'),
 outcome text NOT NULL CHECK (outcome IN ('PASSED','WARNING','FAILED')),
 note text CHECK (note IS NULL OR length(btrim(note)) BETWEEN 1 AND 300),
 observed_at timestamptz NOT NULL,
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, qc_run_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 CHECK (measured_value IS NULL OR target_value IS NOT NULL)
);
CREATE INDEX lab_qc_runs_recent_idx ON lab_qc_runs(tenant_id, facility_id, recorded_at DESC);
CREATE INDEX lab_qc_runs_analyzer_idx ON lab_qc_runs(tenant_id, facility_id, analyzer_code, recorded_at DESC);
ALTER TABLE lab_qc_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_qc_runs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON lab_qc_runs FROM PUBLIC;
CREATE TRIGGER lab_qc_runs_append_only BEFORE UPDATE OR DELETE ON lab_qc_runs FOR EACH ROW EXECUTE FUNCTION lab_append_only_guard();

CREATE TABLE lab_analyzers (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 analyzer_id uuid NOT NULL,
 command_id uuid NOT NULL,
 analyzer_code text NOT NULL CHECK (analyzer_code ~ '^[A-Za-z0-9][A-Za-z0-9._:\-]{0,63}$'),
 display text NOT NULL CHECK (length(btrim(display)) BETWEEN 1 AND 200),
 location_text text CHECK (location_text IS NULL OR length(btrim(location_text)) BETWEEN 1 AND 200),
 status text NOT NULL DEFAULT 'ONLINE' CHECK (status IN ('ONLINE','IN_USE','OUT_OF_SERVICE','MAINTENANCE')),
 qc_failed boolean NOT NULL DEFAULT false,
 next_service_on date,
 version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
 registered_by uuid NOT NULL,
 registered_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, analyzer_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, analyzer_code),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE INDEX lab_analyzers_status_idx ON lab_analyzers(tenant_id, facility_id, status);
ALTER TABLE lab_analyzers ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_analyzers FORCE ROW LEVEL SECURITY;
REVOKE ALL ON lab_analyzers FROM PUBLIC;

-- Identity is immutable; only the status facts move, one version step at a time. Never deleted.
CREATE FUNCTION lab_analyzers_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'laboratory analyzers are never deleted' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.analyzer_id,NEW.command_id,NEW.analyzer_code,NEW.display,NEW.location_text,NEW.registered_by,NEW.registered_at)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.analyzer_id,OLD.command_id,OLD.analyzer_code,OLD.display,OLD.location_text,OLD.registered_by,OLD.registered_at) THEN
  RAISE EXCEPTION 'analyzer identity is immutable' USING ERRCODE = '23514';
 END IF;
 IF NEW.version <> OLD.version + 1 THEN RAISE EXCEPTION 'analyzer version must advance by one' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER lab_analyzers_guard BEFORE UPDATE OR DELETE ON lab_analyzers FOR EACH ROW EXECUTE FUNCTION lab_analyzers_guard();

CREATE TABLE lab_equipment_events (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 event_id uuid NOT NULL,
 command_id uuid NOT NULL,
 analyzer_id uuid NOT NULL,
 event_kind text NOT NULL CHECK (event_kind IN ('FAULT_REPORTED','RETURNED_TO_SERVICE','MAINTENANCE_DONE','NOTE')),
 usable boolean,
 note text CHECK (note IS NULL OR length(btrim(note)) BETWEEN 1 AND 300),
 performed_by uuid NOT NULL,
 performed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, event_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, analyzer_id) REFERENCES lab_analyzers(tenant_id, facility_id, analyzer_id),
 CHECK (event_kind <> 'FAULT_REPORTED' OR usable IS NOT NULL)
);
CREATE INDEX lab_equipment_events_analyzer_idx ON lab_equipment_events(tenant_id, facility_id, analyzer_id, performed_at DESC);
ALTER TABLE lab_equipment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_equipment_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON lab_equipment_events FROM PUBLIC;
CREATE TRIGGER lab_equipment_events_append_only BEFORE UPDATE OR DELETE ON lab_equipment_events FOR EACH ROW EXECUTE FUNCTION lab_append_only_guard();

CREATE TABLE lab_settings_versions (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 settings_id uuid NOT NULL,
 command_id uuid NOT NULL,
 version integer NOT NULL CHECK (version >= 1),
 stat_turnaround_minutes integer NOT NULL CHECK (stat_turnaround_minutes BETWEEN 1 AND 1440),
 qc_stop_on_fail boolean NOT NULL,
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, settings_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, version),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
ALTER TABLE lab_settings_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_settings_versions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON lab_settings_versions FROM PUBLIC;
CREATE TRIGGER lab_settings_versions_append_only BEFORE UPDATE OR DELETE ON lab_settings_versions FOR EACH ROW EXECUTE FUNCTION lab_append_only_guard();
