-- MEDICURIA V1151: three more reception desk settings (M01-S01), stored as new versions of patient_reception_settings like V1148/V1150.
--  unsaved_changes_warning: ON warns before leaving a reception form with unsaved changes; OFF (default) does not. The owner has not yet
--   been asked to switch it on, so the install default keeps today's behaviour.
--  display_locale_fr / display_locale_en: the BCP 47 tag used to format dates and numbers on screens shown in French / English
--   (defaults fr-CM and en-CM, Cameroon). Settings m01.facility.displayLocaleFr / m01.facility.displayLocaleEn.
-- Existing versions keep the defaults. The append-only trigger (V1148) does not fire for ADD COLUMN; new versions are still only inserted.
BEGIN;
ALTER TABLE patient_reception_settings
 ADD COLUMN unsaved_changes_warning text NOT NULL DEFAULT 'OFF' CHECK (unsaved_changes_warning IN ('ON','OFF')),
 ADD COLUMN display_locale_fr text NOT NULL DEFAULT 'fr-CM' CHECK (display_locale_fr ~ '^fr-[A-Z]{2}$'),
 ADD COLUMN display_locale_en text NOT NULL DEFAULT 'en-CM' CHECK (display_locale_en ~ '^en-[A-Z]{2}$');
COMMIT;
