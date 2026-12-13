-- MEDICURIA V509 - M09 bedside co-signature of a controlled medicine (nurse drawing, Medication round, 13 December 2026). [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
-- The witness types their own staff ID and PIN on the administering nurse's screen. The PIN is checked by the staff sign-in service (same verifier,
-- same lockout as sign-in); this database never sees it. What is recorded here is who witnessed, who entered it on their screen, and that the
-- facility allowed bedside co-signature at that moment. The existing attestation made under the witness's own session (their queue) is unchanged.
-- Additive; authority-free (R509 holds the policies). Rollback while no BEDSIDE_PIN row exists: drop the two columns and the settings table, restore
-- medication_witness_guard from V070.
BEGIN;

-- Facility setting m09.bedsideWitnessPin.enabled (registers/facility-settings.d/medication-witness.json). Append-only versions; no row = the install
-- default, allowed (the drawing; industry practice for a controlled-drug co-signature at the bedside).
CREATE TABLE medication_witness_settings (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 version bigint NOT NULL CHECK (version >= 1),
 bedside_pin_enabled boolean NOT NULL,
 reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 5 AND 300),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, version),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
ALTER TABLE medication_witness_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_witness_settings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medication_witness_settings FROM PUBLIC;
CREATE FUNCTION medication_witness_settings_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'witness settings versions are append-only' USING ERRCODE = '23514'; END IF;
 IF NEW.version <> 1 AND NOT EXISTS (SELECT 1 FROM medication_witness_settings s WHERE s.tenant_id = NEW.tenant_id AND s.facility_id = NEW.facility_id AND s.version = NEW.version - 1) THEN
  RAISE EXCEPTION 'witness settings versions have no gaps' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER medication_witness_settings_guard BEFORE INSERT OR UPDATE OR DELETE ON medication_witness_settings FOR EACH ROW EXECUTE FUNCTION medication_witness_settings_guard();

-- The facility's current choice, read by the Java service AND by the guard below, so neither can be bypassed.
CREATE FUNCTION medication_bedside_witness_allowed(t uuid, f uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT COALESCE((SELECT s.bedside_pin_enabled FROM medication_witness_settings s WHERE s.tenant_id = t AND s.facility_id = f ORDER BY s.version DESC LIMIT 1), true)
$f$;

ALTER TABLE medication_dose_witness_attestations
 ADD COLUMN witness_method text NOT NULL DEFAULT 'OWN_SESSION' CHECK (witness_method IN ('OWN_SESSION','BEDSIDE_PIN')),
 ADD COLUMN recorded_by uuid,
 ADD COLUMN bedside_pin_allowed boolean,
 -- A bedside co-signature names who entered it (the administering nurse), is never entered by the witness themself, needs a check, and
 -- carries the facility setting it was made under. An attestation from the witness's own session carries none of these.
 ADD CONSTRAINT medication_witness_method_shape CHECK (
  (witness_method = 'OWN_SESSION' AND recorded_by IS NULL AND bedside_pin_allowed IS NULL)
  OR (witness_method = 'BEDSIDE_PIN' AND recorded_by IS NOT NULL AND recorded_by <> witness_id AND check_id IS NOT NULL AND purpose = 'ADMINISTRATION' AND bedside_pin_allowed));

-- V070 guard, extended: a bedside co-signature is allowed only while the facility allows it, only by the person who made the check's own
-- colleague (never the checker, never the person entering it), and only for a witness holding an active authority grant at this facility for
-- the active policy's privilege codes (the same grant an own-session witness needs).
CREATE OR REPLACE FUNCTION medication_witness_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE c record;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'witness attestations are append-only' USING ERRCODE = '23514'; END IF;
 IF NEW.check_id IS NOT NULL THEN
  SELECT k.dose_id, k.patient_id, k.checked_by INTO c FROM medication_dose_checks k WHERE k.tenant_id = NEW.tenant_id AND k.facility_id = NEW.facility_id AND k.check_id = NEW.check_id;
  IF NOT FOUND OR c.dose_id <> NEW.dose_id OR c.patient_id <> NEW.patient_id THEN RAISE EXCEPTION 'the attestation must name a check of the same dose and patient' USING ERRCODE = '23514'; END IF;
  IF c.checked_by = NEW.witness_id THEN RAISE EXCEPTION 'the witness must differ from the person who performed the check' USING ERRCODE = '23514'; END IF;
 END IF;
 IF NEW.witness_method = 'BEDSIDE_PIN' THEN
  IF NEW.bedside_pin_allowed IS DISTINCT FROM medication_bedside_witness_allowed(NEW.tenant_id, NEW.facility_id) OR NOT NEW.bedside_pin_allowed THEN
   RAISE EXCEPTION 'bedside co-signature is not allowed at this facility' USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (
   SELECT 1 FROM professional_authority_grants g
   JOIN medication_admin_policy p ON p.tenant_id = g.tenant_id AND p.status = 'ACTIVE'
   WHERE g.tenant_id = NEW.tenant_id AND g.facility_id = NEW.facility_id AND g.practitioner_id = NEW.witness_id
     AND g.revoked_at IS NULL AND g.valid_from <= NEW.attested_at AND (g.valid_until IS NULL OR g.valid_until > NEW.attested_at)
     AND g.privilege_code IN (SELECT jsonb_array_elements_text(p.payload -> 'requiredPrivilegeCodes'))) THEN
   RAISE EXCEPTION 'the witness holds no active authority to witness at this facility' USING ERRCODE = '23514';
  END IF;
 END IF;
 RETURN NEW;
END
$guard$;

DO $fence$
BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM public.m39_attach_cell_write_fence(); END IF;
END $fence$;
COMMIT;
