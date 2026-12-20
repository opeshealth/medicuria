-- MEDICURIA M13 V562 (additive): governed configuration also accepts kind DISPENSING, the hospital's partial-dispense rules
-- (config keys PARTIAL_REASON_REQUIRED, body {"required":true|false}, and PARTIAL_REASONS, body {"codes":[...]}).
-- Same table, same maker-checker: proposed by one person, ACTIVE only when a different person approves it. Until then the
-- documented defaults apply (a reason is required, from LOW_STOCK, PATIENT_ASKED_PART, DOCTOR_CHANGED, ALLERGY_DOCTOR_ASKED).
-- Only the kind list widens.
BEGIN;
ALTER TABLE medicuria_pharmacy.governed_config_versions
 DROP CONSTRAINT governed_config_versions_kind_check,
 ADD CONSTRAINT governed_config_versions_kind_check
  CHECK(kind IN ('PRODUCT_CONTROL','MOVEMENT_REASONS','RECIPIENT_CHECKS','PREPARATION_CHECKS','RELEASE_TIMING','STATISTICS','COUNT_REASONS','DISPENSING'));
COMMIT;
