-- MEDICURIA V024 (M21 only, additive): supplier contract register (evidence of a contract reference,
-- validity window and optional ceiling). Append-only for the restricted runtime role. This table records
-- facts; it does not create an ordering rule and it contacts no external contract/ERP system.
BEGIN;
CREATE TABLE medicuria_operations.procurement_supplier_contracts(
 contract_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, supplier_id uuid NOT NULL,
 contract_ref varchar(160) NOT NULL CHECK(contract_ref ~ '^[A-Za-z0-9_.:/-]{1,160}$'),
 currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 ceiling_minor bigint CHECK(ceiling_minor IS NULL OR ceiling_minor>=0),
 valid_from date NOT NULL,
 valid_until date NOT NULL,
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(valid_until>=valid_from),
 UNIQUE(cell_id,facility_id,contract_ref),
 FOREIGN KEY(cell_id,facility_id,supplier_id) REFERENCES medicuria_operations.items(cell_id,facility_id,id)
);
ALTER TABLE medicuria_operations.procurement_supplier_contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.procurement_supplier_contracts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.procurement_supplier_contracts FROM PUBLIC;
CREATE POLICY operations_scoped_m21 ON medicuria_operations.procurement_supplier_contracts FOR ALL TO medicuria_operations_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND
        facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND
        facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_operations.procurement_supplier_contracts TO medicuria_operations_runtime;
COMMIT;
