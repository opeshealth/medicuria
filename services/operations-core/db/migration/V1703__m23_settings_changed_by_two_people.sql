-- MEDICURIA V1703 (additive): a setting of any operations module can wait for a second person.
--  * The table of proposals (V656, V1070) took only M14, M15 and M25. Switching off the second person for equipment maintenance (M23) needs a reason and
--    a second person too. Which settings wait for one is said in the service (FacilitySettings.TWO_PERSON_KEYS); the independence check of V656 is unchanged.
-- No stored row changes; the earlier service keeps working. Undo: U1703.
BEGIN;
SET LOCAL lock_timeout='10s';
ALTER TABLE medicuria_operations.facility_setting_proposals DROP CONSTRAINT facility_setting_proposals_module_id_check;
ALTER TABLE medicuria_operations.facility_setting_proposals ADD CONSTRAINT facility_setting_proposals_module_id_check CHECK(module_id ~ '^M[0-9]{2}$');
COMMIT;
