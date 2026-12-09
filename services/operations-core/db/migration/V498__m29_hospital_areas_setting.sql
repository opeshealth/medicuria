-- MEDICURIA V498 (M29, additive): the per-facility settings of V200 also accept module M29, for one setting: hospital_areas, the
-- hospital's own list of areas (duty room, outpatients, inpatient wards, emergency, theatre, maternity and others) with the wards,
-- consultation points and HR departments each area shows. The list is administrator data (HospitalAreas), never shipped: no row means
-- "no area set up yet". Only the module list widens: the existing modules, the history, its permanence, the row level security and the
-- grants of V200 stay as they are. A later migration that changes this list again must keep 'M29'.
BEGIN;
ALTER TABLE medicuria_operations.facility_settings
 DROP CONSTRAINT facility_settings_module_id_check,
 ADD CONSTRAINT facility_settings_module_id_check CHECK(module_id IN('M19','M21','M22','M23','M25','M27','M29'));
ALTER TABLE medicuria_operations.facility_setting_history
 DROP CONSTRAINT facility_setting_history_module_id_check,
 ADD CONSTRAINT facility_setting_history_module_id_check CHECK(module_id IN('M19','M21','M22','M23','M25','M27','M29'));
COMMIT;
