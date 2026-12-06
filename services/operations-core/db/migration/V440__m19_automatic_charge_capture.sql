-- M19 V440: automatic charge capture. Which hospital service carries which charge code (maker-checker, nothing ships), the idempotent intake of
-- billable services read from the clinical and pharmacy records, and the display name of the patients who have billing items.
-- Prices come only from the ACTIVE tariff of the mapped charge code. A service without one stays UNPRICED and visible; no price is assumed.
BEGIN;
CREATE TABLE medicuria_operations.m19_service_tariffs(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 mapping_id uuid NOT NULL,
 source_kind varchar(16) NOT NULL CHECK(source_kind IN('REGISTRATION','CONSULTATION','LAB_TEST','IMAGING','DISPENSE','BED')),
 source_code varchar(80) NOT NULL CHECK(length(btrim(source_code))>0),
 charge_code varchar(40) NOT NULL,
 status varchar(10) NOT NULL DEFAULT 'DRAFT' CHECK(status IN('DRAFT','ACTIVE','RETIRED')),
 created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 approved_by uuid,approved_at timestamptz,retired_at timestamptz,
 PRIMARY KEY(cell_id,facility_id,mapping_id),
 FOREIGN KEY(cell_id,facility_id,charge_code) REFERENCES medicuria_operations.m19_charge_codes(cell_id,facility_id,code),
 CONSTRAINT m19_st_shape CHECK((status='DRAFT')=(approved_by IS NULL) AND (status='RETIRED')=(retired_at IS NOT NULL)),
 CONSTRAINT m19_st_mc CHECK(approved_by IS NULL OR approved_by<>created_by)
);
CREATE UNIQUE INDEX m19_st_one_active ON medicuria_operations.m19_service_tariffs(cell_id,facility_id,source_kind,source_code) WHERE status='ACTIVE';

CREATE TABLE medicuria_operations.m19_billable_items(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 source_kind varchar(16) NOT NULL CHECK(source_kind IN('REGISTRATION','CONSULTATION','LAB_TEST','IMAGING','DISPENSE','BED')),
 source_ref uuid NOT NULL,
 source_code varchar(80) NOT NULL,
 source_label varchar(200) NOT NULL,
 patient_ref uuid NOT NULL,
 encounter_ref uuid,
 quantity numeric(18,4) NOT NULL CHECK(quantity>0),
 occurred_at timestamptz NOT NULL,
 status varchar(8) NOT NULL DEFAULT 'UNPRICED' CHECK(status IN('UNPRICED','CHARGED')),
 reason varchar(80),
 charge_id uuid,
 captured_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 tried_at timestamptz,
 PRIMARY KEY(cell_id,facility_id,source_kind,source_ref),
 CONSTRAINT m19_bi_shape CHECK((status='CHARGED')=(charge_id IS NOT NULL))
);
CREATE INDEX m19_bi_unpriced ON medicuria_operations.m19_billable_items(cell_id,facility_id,tried_at NULLS FIRST) WHERE status='UNPRICED';

CREATE TABLE medicuria_operations.m19_capture_cursors(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,source_kind varchar(16) NOT NULL,
 captured_until timestamptz NOT NULL,
 PRIMARY KEY(cell_id,facility_id,source_kind)
);
-- Display name only, only for patients that have a billing account or a billable item.
CREATE TABLE medicuria_operations.m19_patient_labels(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,patient_ref uuid NOT NULL,
 display_name varchar(200) NOT NULL,
 refreshed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,patient_ref)
);
CREATE INDEX m19_invoices_unpaid ON medicuria_operations.m19_invoices(cell_id,facility_id,issued_at,invoice_id) WHERE status='ISSUED';

DO $g$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['m19_service_tariffs','m19_billable_items','m19_capture_cursors','m19_patient_labels'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',t);
  EXECUTE format($p$CREATE POLICY operations_scoped_domain ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime
   USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
   WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)$p$,t);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE ON medicuria_operations.%I TO medicuria_operations_runtime',t);
 END LOOP;
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $g$;
COMMIT;
