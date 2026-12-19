-- MEDICURIA V781: "Record consent" on a theatre case (13-theatre.html). The surgeon records the signed consent form; it becomes a consent
-- proof that the readiness check (V082 m14_review_guard) already accepts. Valid from the moment it is recorded for the facility setting
-- m14_consent_valid_days. The runtime role may add proofs but never change or remove one: a correction is a new proof, a withdrawal is
-- the issuer's revocation. Audit and outbox are written by M14Service in the same transaction (m14_audit_events / m14_outbox, V080).
BEGIN;

ALTER TABLE medicuria_operations.m14_consent_proofs ADD COLUMN IF NOT EXISTS recorded_by uuid;
COMMENT ON COLUMN medicuria_operations.m14_consent_proofs.recorded_by IS 'Staff member who recorded the consent in theatre (null for proofs from an outside consent system).';

CREATE OR REPLACE FUNCTION medicuria_operations.m14_consent_proof_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 -- Only revocation may change a proof, and only once; nothing else about it ever changes.
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm14_consent_proof_immutable' USING ERRCODE='23514'; END IF;
 IF OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL OR
    ROW(NEW.proof_id,NEW.cell_id,NEW.facility_id,NEW.case_id,NEW.external_ref,NEW.issuer_ref,NEW.valid_from,NEW.valid_until,NEW.digest_sha256,NEW.created_at,NEW.recorded_by)
    IS DISTINCT FROM ROW(OLD.proof_id,OLD.cell_id,OLD.facility_id,OLD.case_id,OLD.external_ref,OLD.issuer_ref,OLD.valid_from,OLD.valid_until,OLD.digest_sha256,OLD.created_at,OLD.recorded_by)
 THEN RAISE EXCEPTION 'm14_consent_proof_immutable' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $g$;
DROP TRIGGER IF EXISTS m14_consent_proof_guard ON medicuria_operations.m14_consent_proofs;
CREATE TRIGGER m14_consent_proof_guard BEFORE UPDATE OR DELETE ON medicuria_operations.m14_consent_proofs
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_consent_proof_guard();

-- A proof recorded in theatre names who recorded it and its issuer is that person.
ALTER TABLE medicuria_operations.m14_consent_proofs ADD CONSTRAINT m14_consent_recorded_issuer
 CHECK(recorded_by IS NULL OR issuer_ref='M14:'||recorded_by::text) NOT VALID;

GRANT INSERT ON medicuria_operations.m14_consent_proofs TO medicuria_operations_runtime;

COMMIT;
