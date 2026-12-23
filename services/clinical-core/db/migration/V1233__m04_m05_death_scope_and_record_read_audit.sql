-- MEDICURIA V1233 - M04, M05, M11, M12: the signed death confirmations follow row security like every other clinical table, and the log of who read a
-- record names what was read (review of 22 December 2026).
-- 1. death_confirmations: R518 already holds the two policies of the runtime role (read: own tenant and facility; add: also the person's own name).
--    They now apply. Readers: AdtWorkflowJdbc and PatientMergeReversal, both on connections bound to tenant, facility and person. No other service reads it.
-- 2. clinical_read_audit: besides patient:read, one row for reading a chart, its notes or measurements, diagnoses, laboratory results, imaging reports.
--    Still append-only for the runtime role (R499: insert in one's own name, no read, no change). No existing row is touched.
-- Apply before the clinical service of the same release. No new grant, so there is no overlay R1233.
BEGIN;
ALTER TABLE death_confirmations ENABLE ROW LEVEL SECURITY;
ALTER TABLE death_confirmations FORCE ROW LEVEL SECURITY;

ALTER TABLE clinical_read_audit DROP CONSTRAINT clinical_read_audit_operation_check;
ALTER TABLE clinical_read_audit ADD CONSTRAINT clinical_read_audit_operation_check
 CHECK (operation IN ('patient:read','chart:read','chart_history:read','note:read','observation:read','diagnosis:read','lab_result:read','imaging_report:read'));
COMMIT;
