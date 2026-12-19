-- MEDICURIA V1061 - M06 "Device readings must be verified" (drawing 21, Settings > Records). A hospital setting, default OFF (an extra
-- approval step is a choice the hospital switches on). A change is a new version with its author, time and reason: the table is its own
-- audit trail (append-only) and each change writes a clinical_outbox event in the same transaction. Without a row the default applies.
-- The database reads the same setting: every quarantined measurement is stamped with the value in force when it was held, and a hold for
-- an unverified device reading (DEVICE_READING_UNVERIFIED) is accepted only when the stamp says the setting was on.
CREATE FUNCTION observation_device_verification_default() RETURNS boolean LANGUAGE sql IMMUTABLE AS $d$ SELECT false $d$;
REVOKE ALL ON FUNCTION observation_device_verification_default() FROM PUBLIC;

CREATE TABLE observation_device_verification_settings (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 version bigint NOT NULL CHECK (version > 0),
 command_id uuid NOT NULL,
 required boolean NOT NULL,
 reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 3 AND 512),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE FUNCTION observation_device_verification_settings_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN RAISE EXCEPTION 'device verification settings are append-only' USING ERRCODE = '23514'; END $g$;
CREATE TRIGGER observation_device_verification_settings_guard BEFORE UPDATE OR DELETE ON observation_device_verification_settings FOR EACH ROW EXECUTE FUNCTION observation_device_verification_settings_guard();
CREATE TRIGGER observation_device_verification_settings_no_truncate BEFORE TRUNCATE ON observation_device_verification_settings FOR EACH STATEMENT EXECUTE FUNCTION observation_device_verification_settings_guard();
ALTER TABLE observation_device_verification_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE observation_device_verification_settings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON observation_device_verification_settings FROM PUBLIC;
REVOKE ALL ON FUNCTION observation_device_verification_settings_guard() FROM PUBLIC;

-- The setting in force for a facility (row-level security applies: the caller only sees its own facility).
CREATE FUNCTION observation_device_verification_required(p_tenant uuid, p_facility uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT COALESCE((SELECT s.required FROM observation_device_verification_settings s WHERE s.tenant_id = p_tenant AND s.facility_id = p_facility
  ORDER BY s.version DESC LIMIT 1), observation_device_verification_default())
$f$;
REVOKE ALL ON FUNCTION observation_device_verification_required(uuid, uuid) FROM PUBLIC;

-- The database check: stamp the setting on each held measurement; the stamp is set by the database, never by the caller.
ALTER TABLE observation_quarantine ADD COLUMN device_verification_required boolean NOT NULL DEFAULT false;
ALTER TABLE observation_quarantine ADD CONSTRAINT observation_quarantine_device_hold_needs_setting
 CHECK (reason_code <> 'DEVICE_READING_UNVERIFIED' OR device_verification_required);
CREATE FUNCTION observation_quarantine_stamp_device_setting() RETURNS trigger LANGUAGE plpgsql AS $s$
BEGIN
 NEW.device_verification_required := observation_device_verification_required(NEW.tenant_id, NEW.facility_id);
 RETURN NEW;
END $s$;
CREATE TRIGGER observation_quarantine_stamp_device_setting BEFORE INSERT ON observation_quarantine FOR EACH ROW EXECUTE FUNCTION observation_quarantine_stamp_device_setting();
REVOKE ALL ON FUNCTION observation_quarantine_stamp_device_setting() FROM PUBLIC;
