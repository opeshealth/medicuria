-- MEDICURIA M13 V008 (additive): governed configuration also accepts kind STATISTICS, the hospital's own statistics lists
-- (config keys TRACER_MEDICINES and LOSS_REASONS, body {"codes":[...]}). Same table, same maker-checker: a version is proposed by one person and
-- becomes ACTIVE only when a different person approves it; content stays immutable and nothing is shipped. Only the kind list widens.
BEGIN;
ALTER TABLE medicuria_pharmacy.governed_config_versions
 DROP CONSTRAINT governed_config_versions_kind_check,
 ADD CONSTRAINT governed_config_versions_kind_check
  CHECK(kind IN ('PRODUCT_CONTROL','MOVEMENT_REASONS','RECIPIENT_CHECKS','PREPARATION_CHECKS','RELEASE_TIMING','STATISTICS'));
COMMIT;
