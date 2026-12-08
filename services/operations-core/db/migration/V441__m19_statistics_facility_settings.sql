-- MEDICURIA V441 (M19, additive): the per-facility settings of V200 also accept module M19, for the two statistics settings of billing
-- (statistics_payer_categories and statistics_ageing_days). Only the module list widens: the existing modules, the history, its permanence, the
-- row level security and the grants of V200 stay as they are. No value is stored by this migration; no row means the figure keeps its shipped
-- behaviour (payer categories: not defined by the hospital; ageing bands: 30, 60 and 90 days).
BEGIN;
ALTER TABLE medicuria_operations.facility_settings
 DROP CONSTRAINT facility_settings_module_id_check,
 ADD CONSTRAINT facility_settings_module_id_check CHECK(module_id IN('M19','M21','M22','M23','M25','M27'));
ALTER TABLE medicuria_operations.facility_setting_history
 DROP CONSTRAINT facility_setting_history_module_id_check,
 ADD CONSTRAINT facility_setting_history_module_id_check CHECK(module_id IN('M19','M21','M22','M23','M25','M27'));
COMMIT;
