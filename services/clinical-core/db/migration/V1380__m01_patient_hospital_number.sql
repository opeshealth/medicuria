-- MEDICURIA V1380 - M01: every patient has a hospital patient number, for example SPH-0000123 (owner decision, 23 December 2026).
-- Prefix, a dash, then a number that counts up for the whole hospital. The database issues it in the statement that creates the patient record, so every
-- way in has it (desk, emergency, mass casualty, newborn, import, kiosk, offline sync) and a retry, which returns the first record, returns its number.
-- One counter row per facility is locked until the registration commits: two registrations at the same time never share a number, and one that fails takes
-- none. A number is never changed, removed or given again. After a merge both records keep theirs; the merged one leads to the record that was kept.
-- This is the record number of the hospital. It is not the national Health ID, which comes only from OHN.
-- Settings (reception settings, a new version per change): m01.registration.patientNumberPrefix and m01.registration.patientNumberDigits. A changed value
-- applies to the next registration; the count goes on.
-- Existing patients take their number here, in order of registration.
-- Apply R1380 straight after this file: between the two the clinical service cannot register a patient. Then the clinical service of the same release.
BEGIN;
ALTER TABLE patient_reception_settings
 ADD COLUMN patient_number_prefix text NOT NULL DEFAULT 'SPH' CHECK (patient_number_prefix ~ '^[A-Z0-9]{1,6}$'),
 ADD COLUMN patient_number_digits text NOT NULL DEFAULT '7' CHECK (patient_number_digits IN ('5','6','7','8','9','10'));
COMMENT ON COLUMN patient_reception_settings.patient_number_prefix IS 'm01.registration.patientNumberPrefix: letters or digits in front of the dash of a new patient number';
COMMENT ON COLUMN patient_reception_settings.patient_number_digits IS 'm01.registration.patientNumberDigits: how many digits a new patient number has; a larger count is never cut';

CREATE TABLE patient_number_counters (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 last_value bigint NOT NULL CHECK (last_value >= 1),
 PRIMARY KEY (tenant_id, facility_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE TABLE patient_hospital_numbers (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 sequence_value bigint NOT NULL CHECK (sequence_value >= 1),
 patient_number text NOT NULL CHECK (patient_number ~ '^[A-Z0-9]{1,6}-[0-9]{5,19}$'),
 issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY (tenant_id, patient_id),
 CONSTRAINT patient_hospital_numbers_once UNIQUE (tenant_id, facility_id, patient_number),
 CONSTRAINT patient_hospital_numbers_sequence UNIQUE (tenant_id, facility_id, sequence_value),
 FOREIGN KEY (tenant_id, patient_id, facility_id) REFERENCES patient_master_index(tenant_id, patient_id, home_facility_id)
);
ALTER TABLE patient_number_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_number_counters FORCE ROW LEVEL SECURITY;
ALTER TABLE patient_hospital_numbers ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_hospital_numbers FORCE ROW LEVEL SECURITY;
REVOKE ALL ON patient_number_counters, patient_hospital_numbers FROM PUBLIC;

-- lpad cuts a longer value, so the width is never smaller than the number itself.
CREATE FUNCTION patient_number_text(prefix text, digits integer, n bigint) RETURNS text LANGUAGE sql IMMUTABLE AS $text$
 SELECT prefix || '-' || lpad(n::text, GREATEST(digits, length(n::text)), '0')
$text$;
REVOKE ALL ON FUNCTION patient_number_text(text, integer, bigint) FROM PUBLIC;

-- Existing patients. No new record may appear in between. row_security=off makes the statements fail, instead of silently numbering nobody, when the role
-- that applies this file is itself limited by row policies.
LOCK TABLE patient_master_index IN SHARE ROW EXCLUSIVE MODE;
SET LOCAL row_security = off;
INSERT INTO patient_hospital_numbers (tenant_id, facility_id, patient_id, sequence_value, patient_number)
SELECT o.tenant_id, o.facility_id, o.patient_id, o.n, patient_number_text('SPH', 7, o.n) FROM (
 SELECT m.tenant_id, m.home_facility_id AS facility_id, m.patient_id,
  row_number() OVER (PARTITION BY m.tenant_id, m.home_facility_id ORDER BY COALESCE(a.at, d.recorded_at) NULLS LAST, m.patient_id) AS n
 FROM patient_master_index m
 LEFT JOIN (SELECT tenant_id, patient_id, min(recorded_at) AS at FROM patient_registration_audit GROUP BY tenant_id, patient_id) a
  ON a.tenant_id = m.tenant_id AND a.patient_id = m.patient_id
 LEFT JOIN patient_registration_demographics d ON d.tenant_id = m.tenant_id AND d.patient_id = m.patient_id) o;
INSERT INTO patient_number_counters (tenant_id, facility_id, last_value)
 SELECT tenant_id, facility_id, max(sequence_value) FROM patient_hospital_numbers GROUP BY tenant_id, facility_id;
SET LOCAL row_security = on;

CREATE FUNCTION patient_number_counters_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'INSERT' THEN
  IF NEW.last_value <> 1 THEN RAISE EXCEPTION 'a patient number count starts at one' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
 END IF;
 IF TG_OP = 'DELETE' OR NEW.tenant_id <> OLD.tenant_id OR NEW.facility_id <> OLD.facility_id OR NEW.last_value <> OLD.last_value + 1 THEN
  RAISE EXCEPTION 'the patient number count only goes up by one' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER patient_number_counters_guard BEFORE INSERT OR UPDATE OR DELETE ON patient_number_counters
 FOR EACH ROW EXECUTE FUNCTION patient_number_counters_guard();

-- The number is always the one computed here, whatever the statement supplied.
CREATE FUNCTION patient_hospital_numbers_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE prefix text; digits text;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'a patient number is never changed or removed' USING ERRCODE = '23514'; END IF;
 INSERT INTO patient_number_counters AS k (tenant_id, facility_id, last_value) VALUES (NEW.tenant_id, NEW.facility_id, 1)
  ON CONFLICT (tenant_id, facility_id) DO UPDATE SET last_value = k.last_value + 1 RETURNING k.last_value INTO NEW.sequence_value;
 SELECT s.patient_number_prefix, s.patient_number_digits INTO prefix, digits FROM patient_reception_settings s
  WHERE s.tenant_id = NEW.tenant_id AND s.facility_id = NEW.facility_id ORDER BY s.version DESC LIMIT 1;
 NEW.patient_number := patient_number_text(COALESCE(prefix, 'SPH'), COALESCE(digits, '7')::integer, NEW.sequence_value);
 NEW.issued_at := clock_timestamp();
 RETURN NEW;
END $guard$;
CREATE TRIGGER patient_hospital_numbers_guard BEFORE INSERT OR UPDATE OR DELETE ON patient_hospital_numbers
 FOR EACH ROW EXECUTE FUNCTION patient_hospital_numbers_guard();

CREATE FUNCTION patient_hospital_number_for_new_patient() RETURNS trigger LANGUAGE plpgsql AS $issue$
BEGIN
 INSERT INTO patient_hospital_numbers (tenant_id, facility_id, patient_id) VALUES (NEW.tenant_id, NEW.home_facility_id, NEW.patient_id);
 RETURN NULL;
END $issue$;
CREATE TRIGGER z_patient_hospital_number_for_new_patient AFTER INSERT ON patient_master_index
 FOR EACH ROW EXECUTE FUNCTION patient_hospital_number_for_new_patient();
REVOKE ALL ON FUNCTION patient_number_counters_guard(), patient_hospital_numbers_guard(), patient_hospital_number_for_new_patient() FROM PUBLIC;

DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
