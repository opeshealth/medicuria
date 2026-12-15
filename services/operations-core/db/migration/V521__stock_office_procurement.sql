-- MEDICURIA V521: stock office procurement registers (supplier categories; budget provisioning).
-- Budgets could never be created through the application before (V020 granted the runtime role
-- SELECT and committed_minor UPDATE only, so every ORDER failed budget_not_provisioned). Provisioning
-- now inserts an unconmitted budget row under m21:configure; the V020 monotonic trigger still stops
-- any later change of limit_minor, and committed_minor still only moves upward.
BEGIN;

CREATE TABLE medicuria_operations.procurement_supplier_categories(
 category_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 name_en varchar(160) NOT NULL CHECK(btrim(name_en)<>''),
 name_fr varchar(160) NOT NULL CHECK(btrim(name_fr)<>''),
 item_categories varchar(1000) NOT NULL DEFAULT '',
 state varchar(20) NOT NULL DEFAULT 'ACTIVE' CHECK(state IN('ACTIVE','RETIRED')),
 created_by uuid NOT NULL,
 command_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,created_by,command_id)
);
ALTER TABLE medicuria_operations.procurement_supplier_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.procurement_supplier_categories FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.procurement_supplier_categories FROM PUBLIC;
CREATE POLICY operations_scoped_m21 ON medicuria_operations.procurement_supplier_categories FOR ALL TO medicuria_operations_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid
    AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid
    AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE(state) ON medicuria_operations.procurement_supplier_categories TO medicuria_operations_runtime;

-- Budget provisioning by the finance authority; no committed amount is created here.
GRANT INSERT ON medicuria_operations.procurement_budgets TO medicuria_operations_runtime;
COMMIT;
