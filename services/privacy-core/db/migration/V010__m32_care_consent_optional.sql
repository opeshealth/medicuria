-- M32: consent for care is optional unless the hospital switches it on.
-- Owner decision, 22 December 2026: a missing consent never keeps a doctor or nurse out of a patient's record. "required" is a facility setting, off by
-- default. While it is off, consents and refusals can still be recorded and are still shown; they close nothing for the hospital's own care team.
-- Consent for every other purpose (sharing outside, portal, research) is not touched.
-- Settings rows written before this migration get false as well: no hospital had asked for the closed record.
BEGIN;
ALTER TABLE medicuria_privacy.care_consent_settings ADD COLUMN required boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_privacy.care_consent_settings.required IS 'true: the care team opens a patient record only with consent or inside the emergency period; false (default): consent is recorded but never stops care';
COMMIT;
