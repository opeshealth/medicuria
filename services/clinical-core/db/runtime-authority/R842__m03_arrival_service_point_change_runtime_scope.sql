-- MEDICURIA R842 (runtime-authority overlay) - V842 reception service-point change at identification: the runtime may set point_id and
-- point_changed_from only (the R484 row policy still binds the row to the session's tenant and facility).
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R842';
 END IF;
END $guard$;
GRANT UPDATE (point_id,point_changed_from) ON consultation_arrivals TO medicuria_clinical_runtime;
COMMIT;
