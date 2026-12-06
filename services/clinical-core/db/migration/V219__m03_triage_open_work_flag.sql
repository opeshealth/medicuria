-- MEDICURIA V219 - M03 triage lists: a plaintext, non-clinical flag saying whether a case can appear on any facility triage list
-- (in the queue, on a safety hold, escalated, awaiting reassessment or an unacknowledged handover). Additive only, authority-free.
-- No clinical content: the case itself stays in the encrypted snapshot. Written in the same transaction as the case row.
-- Lets list reads skip finished cases instead of decrypting every case of every patient. Existing rows start TRUE (listed) and are
-- corrected the first time a list read sees them, so nothing is ever hidden by the default.
ALTER TABLE medicuria_triage_secure_cases_quarantine ADD COLUMN open_work boolean NOT NULL DEFAULT true;
CREATE INDEX medicuria_triage_cases_open_work ON medicuria_triage_secure_cases_quarantine (tenant_id, facility_id, patient_id) WHERE open_work;
