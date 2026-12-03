-- MEDICURIA V186 - M07 to M26 delivery receipts name a patient of the registry, as the feed projection (V141) already does.
-- Existing rows are checked: a receipt for an unknown patient stops this migration for review and is never removed.
ALTER TABLE m07_nutrition_delivery.receipts
 ADD CONSTRAINT receipts_patient_fkey FOREIGN KEY (tenant_id, patient_id) REFERENCES public.patient_master_index(tenant_id, patient_id);
