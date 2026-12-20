-- MEDICURIA V1222 (operations, additive): "Ask for more information" on a request waiting for the director (drawing 12).
-- No owning module records a request for information, so it is a governance follow-up action given to the requester and linked to
-- the item it is about (subject_ref, e.g. M21:REQUISITION:<id>); the requester is told through M37 in the same transaction.
-- Its due date is today plus the M19 setting director_info_request_days (default 3). Audit and outbox as V610.
BEGIN;
ALTER TABLE medicuria_operations.gov_actions ADD COLUMN subject_ref varchar(120) CHECK(subject_ref IS NULL OR subject_ref ~ '^[A-Z0-9]{2,4}:[A-Z_]{2,30}:[A-Za-z0-9._-]{1,80}$');
CREATE INDEX gov_actions_subject ON medicuria_operations.gov_actions(cell_id,facility_id,subject_ref) WHERE subject_ref IS NOT NULL;
COMMIT;
