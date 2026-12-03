DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R143';
 END IF;
END $guard$;
GRANT EXECUTE ON FUNCTION lab_panel_complete(uuid,uuid,uuid,boolean) TO medicuria_clinical_runtime;
