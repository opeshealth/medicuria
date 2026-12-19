-- MEDICURIA V1070 (M14, additive): theatre settings may change only with a second person (drawing 13-theatre.html Settings:
-- "A second person approves", "Send for approval", "Change waiting for a second person", "You proposed it.", "Refuse").
-- The M14 facility setting settings_second_person (default 0 = off, an extra approval a hospital switches on) routes a change of any M14
-- setting through medicuria_operations.facility_setting_proposals (V656) instead of applying it. The table's own checks keep
-- decided_by <> proposed_by. This widens the module list of that table to M14 (and M25, whose register_single_person_allowed key
-- FacilitySettings already proposes there).
BEGIN;
ALTER TABLE medicuria_operations.facility_setting_proposals DROP CONSTRAINT IF EXISTS facility_setting_proposals_module_id_check;
ALTER TABLE medicuria_operations.facility_setting_proposals ADD CONSTRAINT facility_setting_proposals_module_id_check CHECK(module_id IN('M14','M15','M25'));
COMMIT;
