-- MEDICURIA V1215 - M01 registration: must the identity document type be chosen (setting m01.reception.identityDocumentType).
-- REQUIRED (default, owner 22 December 2026): a desk registration without a type is refused by the service; "No document presented" is a valid
-- choice, so a person without papers is still registered. OPTIONAL: the type may be left empty. Emergency, mass casualty, unknown patient, newborn
-- and import registrations are never refused for it, whatever this says.
-- One more column of the versioned reception settings, as V1156 did: existing versions take the default and the previous version of the service keeps
-- working. No grant: the runtime role already has table-wide SELECT and INSERT (R1148). No patient row is read or changed, so there is no database
-- check on the registration itself: records from emergency intake, imports and earlier dates may lack a document.
BEGIN;
ALTER TABLE patient_reception_settings
 ADD COLUMN identity_document_type text NOT NULL DEFAULT 'REQUIRED' CHECK (identity_document_type IN ('REQUIRED','OPTIONAL'));
COMMENT ON COLUMN patient_reception_settings.identity_document_type IS 'm01.reception.identityDocumentType: REQUIRED = the identity document type must be chosen at registration (No document presented is a choice); OPTIONAL = it may be left empty';
COMMIT;
