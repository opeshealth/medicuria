-- MEDICURIA R1643 (runtime-authority overlay) - M11, a result typed by hand after a failed control (V1643): the runtime role may call the two functions
-- that the entry of every result reads (the hospital's choice in force, and the analyser with a failed control that runs a test). No new table: the
-- new columns of lab_results are covered by its table-wide INSERT (R092) and are never updated.
-- Apply straight after V1643, in the same transaction (the V file says so): without it every result entry is refused. Safe to apply again.
BEGIN;
DO $guard$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1643';
 END IF;
END $guard$;
GRANT EXECUTE ON FUNCTION lab_manual_entry_when_qc_failed(uuid,uuid), lab_failed_control_analyzer(uuid,uuid,text) TO medicuria_clinical_runtime;
COMMIT;
