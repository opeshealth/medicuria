-- MEDICURIA V861 - M11 quality control "Action taken" (drawing 6-laboratory.html, Reports > Quality control, column "Action taken").
-- Additive: one optional corrective-action text on a QC run, written once with the run by org.medicuria.laboratory.LabQcService.record
-- (audit and outbox in that transaction, as V512). QC runs stay append-only (R512 grants SELECT and INSERT only); no grant change needed.
ALTER TABLE lab_qc_runs ADD COLUMN action_taken text CHECK (action_taken IS NULL OR length(btrim(action_taken)) BETWEEN 1 AND 300);
