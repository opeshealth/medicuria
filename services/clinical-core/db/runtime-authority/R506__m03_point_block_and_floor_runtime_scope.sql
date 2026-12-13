-- MEDICURIA R506 (runtime-authority overlay) - the runtime role may set the block and floor of a consultation point (V506), as it may set the
-- door (R490). Apply AFTER V506 and R421. Row policies are those of R421: own tenant and facility only.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R506';
 END IF;
END $guard$;
GRANT UPDATE (block_label,floor_label) ON consultation_points TO medicuria_clinical_runtime;
COMMIT;
