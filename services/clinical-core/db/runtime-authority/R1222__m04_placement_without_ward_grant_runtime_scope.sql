-- MEDICURIA R1222 (runtime-authority overlay) - who may place a patient in a ward (V1222) for medicuria_clinical_runtime. Apply AFTER V1222.
-- The function runs with the caller's rights: the R040 and R504 policies still limit what it reads to the caller's facility.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1222';
 END IF;
END $guard$;
GRANT EXECUTE ON FUNCTION ward_placement_allowed(uuid,uuid,uuid,uuid,text,timestamptz) TO medicuria_clinical_runtime;
COMMIT;
