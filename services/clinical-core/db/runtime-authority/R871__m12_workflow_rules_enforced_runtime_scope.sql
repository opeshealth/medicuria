-- MEDICURIA R871 (runtime-authority overlay) - M12 workflow rules enforced (V871). The new column sits on imaging_requests, whose
-- scoped policies and UPDATE grant come from earlier overlays; this only lets the runtime role run the rule functions. Apply AFTER V871.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R871';
 END IF;
END $guard$;
GRANT EXECUTE ON FUNCTION imaging_risky_screening_second_person(uuid,uuid) TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION imaging_payment_before_scan_guard() TO medicuria_clinical_runtime;
GRANT UPDATE (payment_receipt_ref) ON imaging_requests TO medicuria_clinical_runtime;
COMMIT;
