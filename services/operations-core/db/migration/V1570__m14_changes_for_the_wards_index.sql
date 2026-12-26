-- MEDICURIA V1570 (M14, additive): the clinical service asks once a minute for the operations moved, displaced or cancelled in the last day
-- (GET /api/v1/operations/M14/ward-changes). The index keeps that question small as the audit list grows. No row changes.
CREATE INDEX m14_audit_ward_changes ON medicuria_operations.m14_audit_events(cell_id,facility_id,occurred_at)
 WHERE action IN ('CASE_RESCHEDULED','CASE_DISPLACED','CASE_CANCELLED');
