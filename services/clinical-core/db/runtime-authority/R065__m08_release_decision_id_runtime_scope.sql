-- MEDICURIA R065 (runtime-authority overlay) - M08 release decision id. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
-- Apply AFTER V065. No authority change: the table-wide INSERT grant of R063 already covers the new column. This overlay proves it, so a narrowed grant fails the deployment.
BEGIN;
DO $guard$
BEGIN
 IF NOT has_column_privilege('medicuria_clinical_runtime','medication_release_decisions','decision_id','INSERT') THEN
  RAISE EXCEPTION 'medicuria_clinical_runtime must be able to insert medication_release_decisions.decision_id';
 END IF;
END $guard$;
COMMIT;
