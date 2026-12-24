-- MEDICURIA V1415 (governance, additive): an announcement reaches the staff, and a question is kept whole.
--  * gov_announcements.message_id: the M37 message the announcement went out as; recipient_count: how many people it was given to.
--    Both stay empty for announcements recorded before this migration, which reached nobody.
--  * gov_actions.question: the director's question as written. The title holds 200 characters, a question up to 500.
-- The service version before this one runs on unchanged: the new columns are empty for it.
-- Undo: services/operations-core/db/undo/U1415.
BEGIN;
ALTER TABLE medicuria_operations.gov_announcements
 ADD COLUMN message_id uuid,
 ADD COLUMN recipient_count integer CHECK(recipient_count IS NULL OR recipient_count>0),
 ADD CONSTRAINT gov_announcement_sent CHECK((message_id IS NULL)=(recipient_count IS NULL));
ALTER TABLE medicuria_operations.gov_actions
 ADD COLUMN question varchar(500) CHECK(question IS NULL OR (length(btrim(question))>=3 AND subject_ref IS NOT NULL));
COMMIT;
