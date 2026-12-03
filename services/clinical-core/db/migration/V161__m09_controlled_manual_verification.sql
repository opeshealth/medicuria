-- M09 controlled manual verification (owner decision 17). [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
-- Schema-only: no role or runtime authority is created here. R070 already lets the runtime read and add rows in both tables.
-- When scanning is unavailable, the nurse states why, and a second person confirms the same check under their own session before the dose is given.
-- Rows written before this migration keep their values; the rules below apply to new rows.
ALTER TABLE medication_dose_checks ADD COLUMN scan_unavailable_reason text
 CHECK (scan_unavailable_reason IS NULL OR scan_unavailable_reason IN ('SCANNER_UNAVAILABLE','WRISTBAND_UNREADABLE','PRODUCT_CODE_UNREADABLE','VERIFICATION_SERVICE_UNAVAILABLE'));

CREATE FUNCTION medication_dose_checks_manual_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF (NEW.verification_source = 'MANUAL') <> (NEW.scan_unavailable_reason IS NOT NULL) THEN
  RAISE EXCEPTION 'a manual check states why no scan was made, and a scanned check does not' USING ERRCODE = '23514';
 END IF;
 IF NEW.verification_source = 'MANUAL' AND NOT NEW.witness_required THEN RAISE EXCEPTION 'a manual check needs a second person' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER medication_dose_checks_manual_guard BEFORE INSERT ON medication_dose_checks FOR EACH ROW EXECUTE FUNCTION medication_dose_checks_manual_guard();

-- medication_dose_records_guard (V070) matches the witness with the attestation, the dose and the check.
CREATE FUNCTION medication_dose_records_manual_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF NEW.check_id IS NOT NULL AND NEW.witness_id IS NULL AND EXISTS (SELECT 1 FROM medication_dose_checks k
   WHERE k.tenant_id = NEW.tenant_id AND k.facility_id = NEW.facility_id AND k.check_id = NEW.check_id AND k.verification_source = 'MANUAL') THEN
  RAISE EXCEPTION 'a manually verified dose needs a second person' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER medication_dose_records_manual_guard BEFORE INSERT ON medication_dose_records FOR EACH ROW EXECUTE FUNCTION medication_dose_records_manual_guard();
