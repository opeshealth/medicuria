-- MEDICURIA V1161 - M09: everything the nurse types when giving a medicine is kept, and the witness may confirm at the bedside with their own PIN
-- (drawing 3-nurse, Give medicines). Additive: new nullable columns, new checks and guards; no row is changed. R1161 holds the one new policy.
--
-- 1. Dose record: batch, expiry, rate, pain score, amount thrown away, comment (a dose that was given) and details (a dose that was not given).
--    NULL means the nurse did not enter it. No column has a DEFAULT. Records stay add-only (V070 guard); a correction is a separate row.
-- 2. Witness attestation: how the second person was verified.
--    OWN_SESSION  the witness confirmed from their own sign-in (V070; NULL on rows written before this migration means the same)
--    BEDSIDE_PIN  the witness typed their staff ID and PIN beside the nurse. The sign-in service checked the PIN and signed a short-lived proof for
--                 this witness and this check; clinical-core verified it. The row names the nurse who recorded it and keeps the SHA-256 of the proof,
--                 so one PIN entry serves one attestation. The PIN itself is never sent here and never stored.
--    The hospital may switch the bedside PIN off in its administration policy (bedsideWitnessPin, on unless the policy says false); the own-session
--    way always stays. The guard below reads the same policy as the service.
-- Never settings: a check that needs a witness cannot become a dose record without one, and the witness is never the nurse who gives the dose.
BEGIN;
ALTER TABLE medication_dose_records
 ADD COLUMN batch_number text CHECK (batch_number IS NULL OR length(btrim(batch_number)) BETWEEN 1 AND 64),
 ADD COLUMN product_expiry text CHECK (product_expiry IS NULL OR product_expiry ~ '^20[0-9]{2}-(0[1-9]|1[0-2])(-(0[1-9]|[12][0-9]|3[01]))?$'),
 ADD COLUMN infusion_rate text CHECK (infusion_rate IS NULL OR length(btrim(infusion_rate)) BETWEEN 1 AND 60),
 ADD COLUMN pain_score integer CHECK (pain_score IS NULL OR pain_score BETWEEN 0 AND 10),
 ADD COLUMN wasted_amount text CHECK (wasted_amount IS NULL OR length(btrim(wasted_amount)) BETWEEN 1 AND 60),
 ADD COLUMN comment_text text CHECK (comment_text IS NULL OR length(btrim(comment_text)) BETWEEN 1 AND 500),
 ADD COLUMN details_text text CHECK (details_text IS NULL OR length(btrim(details_text)) BETWEEN 1 AND 500);
ALTER TABLE medication_dose_records ADD CONSTRAINT medication_dose_records_entry_details_check CHECK (
 CASE WHEN outcome = 'ADMINISTERED' THEN details_text IS NULL
  ELSE batch_number IS NULL AND product_expiry IS NULL AND infusion_rate IS NULL AND pain_score IS NULL AND wasted_amount IS NULL AND comment_text IS NULL END);

ALTER TABLE medication_dose_witness_attestations
 ADD COLUMN verification_mode text CHECK (verification_mode IS NULL OR verification_mode IN ('OWN_SESSION','BEDSIDE_PIN')),
 ADD COLUMN recorded_by uuid,
 ADD COLUMN pin_proof_hash text CHECK (pin_proof_hash IS NULL OR pin_proof_hash ~ '^[0-9a-f]{64}$');
ALTER TABLE medication_dose_witness_attestations ADD CONSTRAINT medication_dose_witness_bedside_check CHECK (
 (verification_mode IS NOT DISTINCT FROM 'BEDSIDE_PIN') = (recorded_by IS NOT NULL)
 AND (recorded_by IS NULL) = (pin_proof_hash IS NULL)
 AND (recorded_by IS NULL OR (recorded_by <> witness_id AND purpose = 'ADMINISTRATION' AND check_id IS NOT NULL)));
CREATE UNIQUE INDEX medication_dose_witness_pin_proof_once ON medication_dose_witness_attestations (tenant_id, facility_id, pin_proof_hash) WHERE pin_proof_hash IS NOT NULL;

-- A bedside attestation is recorded by the nurse who made the check, while the check is valid, and only where the hospital's policy allows it.
CREATE FUNCTION medication_witness_bedside_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF NEW.verification_mode IS DISTINCT FROM 'BEDSIDE_PIN' THEN RETURN NEW; END IF;
 IF NOT EXISTS (SELECT 1 FROM medication_dose_checks k WHERE k.tenant_id = NEW.tenant_id AND k.facility_id = NEW.facility_id AND k.check_id = NEW.check_id
   AND k.checked_by = NEW.recorded_by AND k.valid_until >= NEW.attested_at) THEN
  RAISE EXCEPTION 'a bedside witness is recorded by the nurse who made the check, while it is valid' USING ERRCODE = '23514';
 END IF;
 IF EXISTS (SELECT 1 FROM medication_admin_policy p WHERE p.tenant_id = NEW.tenant_id AND p.status = 'ACTIVE' AND p.payload ->> 'bedsideWitnessPin' = 'false') THEN
  RAISE EXCEPTION 'the bedside witness PIN is switched off in the administration policy' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER medication_witness_bedside_guard BEFORE INSERT ON medication_dose_witness_attestations FOR EACH ROW EXECUTE FUNCTION medication_witness_bedside_guard();
REVOKE ALL ON FUNCTION medication_witness_bedside_guard() FROM PUBLIC;

-- V161 asks for the second person after a manual check. The same now holds for every check that was marked as needing a witness.
CREATE FUNCTION medication_dose_records_witness_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF NEW.check_id IS NOT NULL AND NEW.witness_id IS NULL AND EXISTS (SELECT 1 FROM medication_dose_checks k
   WHERE k.tenant_id = NEW.tenant_id AND k.facility_id = NEW.facility_id AND k.check_id = NEW.check_id AND k.witness_required) THEN
  RAISE EXCEPTION 'this dose needs a witness' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER medication_dose_records_witness_guard BEFORE INSERT ON medication_dose_records FOR EACH ROW EXECUTE FUNCTION medication_dose_records_witness_guard();
REVOKE ALL ON FUNCTION medication_dose_records_witness_guard() FROM PUBLIC;
COMMIT;
