-- SYNQORIA V017 (M23 only, additive): spare-part / material usage references on maintenance work orders.
-- Administrative reference only: it does NOT decrement stock (M22 owns inventory) and implies no approval.
BEGIN;
CREATE TABLE synqoria_operations.pm_parts_usage(
 usage_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 work_order_ref uuid NOT NULL,
 part_ref varchar(160) NOT NULL CHECK(part_ref<>''),
 lot_ref varchar(160) NOT NULL DEFAULT '-',
 quantity numeric(12,3) NOT NULL CHECK(quantity>0 AND quantity<=1000000),
 unit varchar(16) NOT NULL CHECK(unit ~ '^[A-Za-z0-9._-]{1,16}$'),
 stock_movement_ref varchar(160),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,work_order_ref) REFERENCES synqoria_operations.items(cell_id,facility_id,id),
 UNIQUE(cell_id,facility_id,work_order_ref,part_ref,lot_ref)
);
CREATE INDEX pm_parts_usage_wo ON synqoria_operations.pm_parts_usage(cell_id,facility_id,work_order_ref,recorded_at,usage_id);
ALTER TABLE synqoria_operations.pm_parts_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE synqoria_operations.pm_parts_usage FORCE ROW LEVEL SECURITY;
REVOKE ALL ON synqoria_operations.pm_parts_usage FROM PUBLIC;
CREATE POLICY m23_scoped ON synqoria_operations.pm_parts_usage FOR ALL TO synqoria_operations_runtime
 USING (cell_id=NULLIF(current_setting('synqoria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('synqoria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('synqoria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('synqoria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON synqoria_operations.pm_parts_usage TO synqoria_operations_runtime;
COMMIT;
