-- MEDICURIA V821 - M04 ward settings of 14-wards-maternity.html (setupPage 'wards'): hours between nursing rounds, when a task is late, the
-- observation thresholds the ward record flags (fever, low oxygen, slow and fast pulse, fast breathing) and the bed rules (clean before reuse,
-- warn when an infectious patient gets an ordinary bed). Facility settings m04.wards.* (registers/facility-settings.d/ward-observation.json).
-- Install defaults follow NEWS2 (RCP 2017) trigger points and common ward practice; without an approved version the defaults apply.
-- Two people: one proposes a version, ANOTHER approves or declines it (the drawing: "A second person approves"). Append-only; the table is its
-- own audit trail and each row writes an outbox event (R821). The guard repeats the Java rules, so no caller can approve its own proposal.
CREATE TABLE adt_ward_observation_settings (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 version bigint NOT NULL CHECK (version > 0),
 command_id uuid NOT NULL,
 kind text NOT NULL CHECK (kind IN ('PROPOSED','APPROVED','DECLINED')),
 refers_version bigint,
 round_hours integer CHECK (round_hours BETWEEN 1 AND 24),
 task_late_minutes integer CHECK (task_late_minutes BETWEEN 5 AND 240),
 fever_tenths integer CHECK (fever_tenths BETWEEN 370 AND 400),
 low_spo2 integer CHECK (low_spo2 BETWEEN 85 AND 96),
 slow_pulse integer CHECK (slow_pulse BETWEEN 30 AND 60),
 fast_pulse integer CHECK (fast_pulse BETWEEN 90 AND 150),
 fast_breathing integer CHECK (fast_breathing BETWEEN 18 AND 35),
 clean_before_reuse boolean,
 isolation_warning boolean,
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 proposed_by uuid NOT NULL,
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, facility_id, refers_version) REFERENCES adt_ward_observation_settings(tenant_id, facility_id, version),
 CHECK ((kind='PROPOSED') = (refers_version IS NULL)),
 CHECK ((kind='PROPOSED') = (round_hours IS NOT NULL AND task_late_minutes IS NOT NULL AND fever_tenths IS NOT NULL AND low_spo2 IS NOT NULL
   AND slow_pulse IS NOT NULL AND fast_pulse IS NOT NULL AND fast_breathing IS NOT NULL AND clean_before_reuse IS NOT NULL AND isolation_warning IS NOT NULL)),
 CHECK (kind='PROPOSED' OR changed_by <> proposed_by),
 CHECK (kind<>'PROPOSED' OR changed_by = proposed_by),
 CHECK (slow_pulse IS NULL OR fast_pulse IS NULL OR slow_pulse < fast_pulse)
);
CREATE UNIQUE INDEX adt_ward_observation_settings_one_decision ON adt_ward_observation_settings(tenant_id, facility_id, refers_version) WHERE refers_version IS NOT NULL;
CREATE FUNCTION adt_ward_observation_settings_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE p record;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'ward observation settings are append-only' USING ERRCODE = '23514'; END IF;
 IF NEW.kind <> 'PROPOSED' THEN
  SELECT kind, changed_by INTO p FROM adt_ward_observation_settings
   WHERE tenant_id=NEW.tenant_id AND facility_id=NEW.facility_id AND version=NEW.refers_version;
  IF p.kind IS DISTINCT FROM 'PROPOSED' OR p.changed_by IS DISTINCT FROM NEW.proposed_by THEN
   RAISE EXCEPTION 'a decision refers to a proposal and names its author' USING ERRCODE = '23514';
  END IF;
 END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER adt_ward_observation_settings_guard BEFORE INSERT OR UPDATE OR DELETE ON adt_ward_observation_settings FOR EACH ROW EXECUTE FUNCTION adt_ward_observation_settings_guard();
ALTER TABLE adt_ward_observation_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE adt_ward_observation_settings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON adt_ward_observation_settings FROM PUBLIC;
REVOKE ALL ON FUNCTION adt_ward_observation_settings_guard() FROM PUBLIC;

DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
