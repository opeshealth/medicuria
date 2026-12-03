BEGIN;
-- M22 custody annotations: where an issue went (requesting unit/destination) and the condition of a return.
-- Append-only companion to the immutable stock_movements ledger; never changes quantities.
CREATE TABLE medicuria_operations.stock_custody_records(
 custody_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 movement_id uuid NOT NULL REFERENCES medicuria_operations.stock_movements(movement_id),
 item_id uuid NOT NULL,
 kind varchar(8) NOT NULL CHECK(kind IN ('ISSUE','RETURN')),
 reference_code varchar(160) NOT NULL,
 unit_ref varchar(160) NOT NULL CHECK(length(unit_ref)>0),
 condition_code varchar(24),
 note varchar(500),
 actor_id uuid NOT NULL,
 command_id uuid NOT NULL,
 request_hash char(64) NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(movement_id),
 UNIQUE(cell_id,facility_id,actor_id,command_id),
 CHECK((kind='RETURN' AND condition_code IN('SERVICEABLE','DAMAGED','EXPIRED','OPENED_OR_USED','QUARANTINE_REVIEW'))
    OR (kind='ISSUE' AND condition_code IS NULL))
);
CREATE INDEX stock_custody_reference ON medicuria_operations.stock_custody_records(cell_id,facility_id,reference_code,kind);
ALTER TABLE medicuria_operations.stock_custody_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.stock_custody_records FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.stock_custody_records FROM PUBLIC;
CREATE POLICY operations_scoped_access ON medicuria_operations.stock_custody_records
 FOR ALL TO medicuria_operations_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid
  AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid
  AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_operations.stock_custody_records TO medicuria_operations_runtime;
COMMIT;
