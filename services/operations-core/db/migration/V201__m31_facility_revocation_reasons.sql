-- Medicuria V201 - M31 revocation reasons are a per-facility setting (SigningSettings, approved by a second officer). Forward-only; V181 is not edited.
-- The fixed lists become a shape check; the service accepts only the codes in the facility's approved settings. KEY_COMPROMISE keeps its fixed
-- effect (V181 trigger) and the settings cannot leave it out.
-- Rollback while only the former codes are stored: restore the two V181 IN-list checks.
BEGIN;
ALTER TABLE medicuria_operations.m31_signer_credentials DROP CONSTRAINT m31_signer_credentials_revoke_reason_check,
 ADD CONSTRAINT m31_signer_credentials_revoke_reason_check CHECK(revoke_reason ~ '^[A-Z][A-Z0-9_]{2,39}$');
ALTER TABLE medicuria_operations.m31_signature_revocations DROP CONSTRAINT m31_signature_revocations_reason_code_check,
 ADD CONSTRAINT m31_signature_revocations_reason_code_check CHECK(reason_code ~ '^[A-Z][A-Z0-9_]{2,39}$');
COMMIT;
