-- MEDICURIA V400 (M35 only): partner types are a catalogue of the hospital (facility setting "partner_types", V008).
-- V001 still allowed only the five shipped codes, so a type added by an administrator could be listed but never saved.
-- The service accepts only a code in the facility's list; the database keeps the code shape.
BEGIN;
ALTER TABLE medicuria_integration.partners DROP CONSTRAINT partners_partner_type_check;
ALTER TABLE medicuria_integration.partners ADD CONSTRAINT partners_partner_type_code CHECK(partner_type ~ '^[A-Z][A-Z0-9_]{1,23}$');
COMMIT;
