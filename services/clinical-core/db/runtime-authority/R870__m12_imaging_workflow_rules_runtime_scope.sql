-- MEDICURIA R870 (runtime-authority overlay) - M12 imaging workflow rules (V870). The new columns sit on imaging_settings, whose scoped
-- SELECT/INSERT policies and grants come from R509; this overlay only lets the runtime role read the rule functions. Apply AFTER V870.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R870';
 END IF;
END $guard$;
GRANT EXECUTE ON FUNCTION imaging_only_ordering_doctor_acknowledges(uuid,uuid) TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION imaging_payment_before_scan(uuid,uuid) TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION imaging_critical_ack_rule_guard() TO medicuria_clinical_runtime;
COMMIT;
