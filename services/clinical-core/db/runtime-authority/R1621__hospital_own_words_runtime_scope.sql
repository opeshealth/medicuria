-- MEDICURIA R1621 (runtime-authority overlay) - the runtime role may ask whether a code is one of the hospital's own words (V1621). The function runs as the
-- caller, so row-level security of consultation_arrival_settings (R1157) still limits it to the facility of the session. Apply AFTER V1621. Safe to apply again.
BEGIN;
DO $guard$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1621';
 END IF;
END $guard$;
GRANT EXECUTE ON FUNCTION hospital_own_word(uuid,uuid,text,text) TO medicuria_clinical_runtime;
COMMIT;
