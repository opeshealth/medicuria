DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='synqoria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision synqoria_clinical_runtime before applying R143';
 END IF;
END $guard$;
GRANT EXECUTE ON FUNCTION lab_panel_complete(uuid,uuid,uuid,boolean) TO synqoria_clinical_runtime;
