-- MEDICURIA V1545: which identity document the number of a staff file is from (national identity card or passport, as drawn on the onboarding page).
-- Additive: files recorded before have no kind, which means "not recorded"; it is never guessed. The row-level security, the grants and the
-- editing rules of staff_identity (V536, V1531, V1532) cover the new column. Safe to apply again.
BEGIN;
ALTER TABLE medicuria_hr.staff_identity ADD COLUMN IF NOT EXISTS id_document_type varchar(24)
 CONSTRAINT staff_identity_document_type CHECK(id_document_type IN ('NATIONAL_ID_CARD','PASSPORT'));
COMMIT;
