-- V1296 (M21, additive): the quantities on a supplier's invoice, line by line (7-stock-office.html, "Invoice for ...": quantity invoiced and
-- unit price per ordered line). The drawn three-way match compares ordered, received and invoiced QUANTITIES; until now only the invoice
-- total was kept (V020), so the invoiced quantity could not be shown. The total stays in procurement_invoices, unchanged.
-- Rows are only ever added: an invoice line is evidence and is never edited or deleted.
BEGIN;

CREATE TABLE medicuria_operations.procurement_invoice_lines(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, item_id uuid NOT NULL,
 line_no integer NOT NULL,
 quantity bigint NOT NULL CHECK(quantity BETWEEN 0 AND 1000000),
 unit_price_minor bigint NOT NULL CHECK(unit_price_minor BETWEEN 0 AND 1000000000000),
 recorded_by uuid NOT NULL,
 command_id uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,item_id,line_no),
 -- One invoice per order (V020), and only for a line that was really ordered.
 FOREIGN KEY(cell_id,facility_id,item_id) REFERENCES medicuria_operations.procurement_invoices(cell_id,facility_id,item_id),
 FOREIGN KEY(cell_id,facility_id,item_id,line_no) REFERENCES medicuria_operations.procurement_lines(cell_id,facility_id,item_id,line_no)
);

ALTER TABLE medicuria_operations.procurement_invoice_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.procurement_invoice_lines FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.procurement_invoice_lines FROM PUBLIC;
CREATE POLICY operations_scoped_m21 ON medicuria_operations.procurement_invoice_lines FOR ALL TO medicuria_operations_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid
    AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid
    AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
-- No UPDATE and no DELETE.
GRANT SELECT,INSERT ON medicuria_operations.procurement_invoice_lines TO medicuria_operations_runtime;

-- M39 cell write fence on the new table (as V900, V980 and V1289).
SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
