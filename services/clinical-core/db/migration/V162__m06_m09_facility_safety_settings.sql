-- MEDICURIA V162 - per-facility operational settings of the M06 alerts and the M09 bedside scan (product owner, 3 December 2026). Additive and authority-free; see R162.
-- Append-only versions: the newest row applies at once, without a restart. No row means the documented defaults. Operational values only: no dose, critical limit or second-person rule is here.
CREATE TABLE clinical_safety_settings (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 version bigint NOT NULL CHECK (version >= 1),
 command_id uuid NOT NULL,
 on_duty_role text NOT NULL CHECK (on_duty_role ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 alert_template text NOT NULL CHECK (alert_template ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 reminder_minutes integer NOT NULL CHECK (reminder_minutes BETWEEN 1 AND 240),
 retry_max_seconds integer NOT NULL CHECK (retry_max_seconds BETWEEN 10 AND 900),
 scan_max_age_seconds integer CHECK (scan_max_age_seconds IS NULL OR scan_max_age_seconds BETWEEN 10 AND 900),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
ALTER TABLE clinical_safety_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinical_safety_settings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON clinical_safety_settings FROM PUBLIC;
CREATE FUNCTION clinical_safety_settings_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'settings versions are append-only' USING ERRCODE = '23514'; END IF;
 IF NEW.version <> 1 AND NOT EXISTS (SELECT 1 FROM clinical_safety_settings s WHERE s.tenant_id = NEW.tenant_id AND s.facility_id = NEW.facility_id AND s.version = NEW.version - 1) THEN
  RAISE EXCEPTION 'settings versions have no gaps' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER clinical_safety_settings_guard BEFORE INSERT OR UPDATE OR DELETE ON clinical_safety_settings FOR EACH ROW EXECUTE FUNCTION clinical_safety_settings_guard();

-- V145 (M39 cell write fence) may or may not be present. When it is, this later table must be covered by it.
DO $fence$
BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END
$fence$;
