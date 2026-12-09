-- M19 V486: consultation fee before triage (owner patient-arrival flow, 2026-12-09).
-- A triage arrival (M03 case, revision-one ARRIVAL event of the triage outbox) is a billable service of the new kind TRIAGE_ARRIVAL.
-- Its price comes only from the ACTIVE service mapping TRIAGE_ARRIVAL/ARRIVAL and the ACTIVE tariff of the mapped charge code: nothing ships,
-- so until the hospital maps it the arrival stays UNPRICED ("consultation fee not set up") and M19 never clears the visit for a routine call.
-- The account opened for it carries the triage case as visit_ref, so the existing visit clearance answers for it.
-- Row-level security, grants and the cell write fence of m19_service_tariffs and m19_billable_items are unchanged (V440).
BEGIN;
ALTER TABLE medicuria_operations.m19_service_tariffs DROP CONSTRAINT m19_service_tariffs_source_kind_check;
ALTER TABLE medicuria_operations.m19_service_tariffs ADD CONSTRAINT m19_service_tariffs_source_kind_check
 CHECK(source_kind IN('REGISTRATION','CONSULTATION','LAB_TEST','IMAGING','DISPENSE','BED','TRIAGE_ARRIVAL'));
ALTER TABLE medicuria_operations.m19_billable_items DROP CONSTRAINT m19_billable_items_source_kind_check;
ALTER TABLE medicuria_operations.m19_billable_items ADD CONSTRAINT m19_billable_items_source_kind_check
 CHECK(source_kind IN('REGISTRATION','CONSULTATION','LAB_TEST','IMAGING','DISPENSE','BED','TRIAGE_ARRIVAL'));
-- The cashier's consultation-fee list reads the arrivals of one facility, newest window first.
CREATE INDEX m19_bi_arrivals ON medicuria_operations.m19_billable_items(cell_id,facility_id,occurred_at) WHERE source_kind='TRIAGE_ARRIVAL';
COMMIT;
