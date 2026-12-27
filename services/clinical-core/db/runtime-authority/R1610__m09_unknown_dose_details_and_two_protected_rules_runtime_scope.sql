-- MEDICURIA R1610 (runtime-authority overlay) - the guard of the rules for giving medicines (V1610) asks whether new rules loosen the earlier ones.
-- The new columns need no right: R070 and R1060 grant the tables. Apply after V1610, only where the restricted runtime role exists.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1610';
 END IF;
END $guard$;
GRANT EXECUTE ON FUNCTION medication_admin_policy_loosens(jsonb,jsonb) TO medicuria_clinical_runtime;
COMMIT;
