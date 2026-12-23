-- MEDICURIA R1393 (runtime-authority overlay) - the question whether a death mark rests only on a corrected emergency case (V1393). Apply straight AFTER V1393.
-- It reads tables the role reads already, under the same row rules. No table right changes.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1393';
 END IF;
END $guard$;
GRANT EXECUTE ON FUNCTION patient_death_rests_on_case(uuid,uuid,uuid,uuid) TO medicuria_clinical_runtime;
COMMIT;
