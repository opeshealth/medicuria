-- MEDICURIA U1694 - takes V1694 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again.
-- The hospital's choice in mri_implant_note_required is lost. The migrator's list (medicuria_migrator.applied) still names V1694: remove that line by hand.
BEGIN;
DROP TRIGGER imaging_arrival_screenings_implant ON imaging_arrival_screenings;
DROP FUNCTION imaging_arrival_implant_guard();
ALTER TABLE imaging_settings DROP COLUMN mri_implant_note_required;
COMMIT;
