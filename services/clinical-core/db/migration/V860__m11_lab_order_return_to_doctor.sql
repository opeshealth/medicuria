-- MEDICURIA V860 - M11 "Return to doctor" (drawing 6-laboratory.html, Samples > New requests > Accept dialog). Additive; grants and row
-- policies are R860. A REQUESTED order the laboratory cannot accept as written goes back to the ordering doctor: the order closes as
-- CANCELLED with cancel_reason_code RETURNED_TO_DOCTOR (the V091 status machine is untouched) and one append-only return row keeps the
-- laboratory's reason and note for the doctor. Written in one transaction with the audit row and the lab.order.returned outbox event by
-- org.medicuria.laboratory.LabOrderService.returnToDoctor. Append-only: the runtime role gets SELECT + INSERT.
CREATE TABLE lab_order_returns (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 order_id uuid NOT NULL,
 command_id uuid NOT NULL,
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 note text CHECK (note IS NULL OR (note = btrim(note) AND length(note) BETWEEN 3 AND 300)),
 returned_by uuid NOT NULL,
 returned_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, order_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, order_id) REFERENCES lab_orders(tenant_id, facility_id, order_id)
);
ALTER TABLE lab_order_returns ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_order_returns FORCE ROW LEVEL SECURITY;
REVOKE ALL ON lab_order_returns FROM PUBLIC;
