-- M19 V1332: an antenatal visit becomes a billable service, like the birth (V1330). Nothing is charged until the hospital prices it.
-- Rows stored before this migration are not changed.
BEGIN;
ALTER TABLE medicuria_operations.m19_service_tariffs DROP CONSTRAINT m19_service_tariffs_source_kind_check;
ALTER TABLE medicuria_operations.m19_service_tariffs ADD CONSTRAINT m19_service_tariffs_source_kind_check
 CHECK(source_kind IN('REGISTRATION','CONSULTATION','LAB_TEST','IMAGING','DISPENSE','BED','TRIAGE_ARRIVAL','BED_DAY','EMAR_DOSE','WARD_ROUND','PROCEDURE','BIRTH','TRANSFUSION','AMBULANCE','MORTUARY','ANTENATAL'));
ALTER TABLE medicuria_operations.m19_billable_items DROP CONSTRAINT m19_billable_items_source_kind_check;
ALTER TABLE medicuria_operations.m19_billable_items ADD CONSTRAINT m19_billable_items_source_kind_check
 CHECK(source_kind IN('REGISTRATION','CONSULTATION','LAB_TEST','IMAGING','DISPENSE','BED','TRIAGE_ARRIVAL','BED_DAY','EMAR_DOSE','WARD_ROUND','PROCEDURE','BIRTH','TRANSFUSION','AMBULANCE','MORTUARY','ANTENATAL'));
COMMIT;
