-- Due delivery date of a purchase order (drawn stock office: order form "Delivery date", reports "On time delivery, %").
-- Each date is its own row, never edited or deleted: a change of date is a new row that must give a reason, so the history of
-- promised dates stays. Only an order that exists and is not closed takes a date, and never one before the day it was placed.
-- FORCE row-level security per hospital cell and facility.
BEGIN;

CREATE TABLE medicuria_operations.procurement_order_delivery_dates(
 delivery_date_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, item_id uuid NOT NULL,
 due_on date NOT NULL,
 reason varchar(500) CHECK(reason IS NULL OR (btrim(reason)<>'' AND reason !~ '[[:cntrl:]]')),
 recorded_by uuid NOT NULL,
 command_id uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,recorded_by,command_id),
 FOREIGN KEY(cell_id,facility_id,item_id) REFERENCES medicuria_operations.items(cell_id,facility_id,id)
);
CREATE INDEX procurement_order_delivery_dates_item ON medicuria_operations.procurement_order_delivery_dates(cell_id,facility_id,item_id,recorded_at);

CREATE TRIGGER procurement_order_delivery_dates_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.procurement_order_delivery_dates
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.procurement_supplier_append_only();

-- Database backstop for the service rules: order exists, is not closed, date not before the order day, a change gives a reason.
CREATE FUNCTION medicuria_operations.procurement_order_delivery_date_check() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE o record;
BEGIN
 SELECT state,ordered_at INTO o FROM medicuria_operations.procurement_orders
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND item_id=NEW.item_id;
 IF o IS NULL THEN RAISE EXCEPTION 'order_not_found' USING ERRCODE='23514'; END IF;
 IF o.state='CLOSED' THEN RAISE EXCEPTION 'order_closed' USING ERRCODE='23514'; END IF;
 IF NEW.due_on < o.ordered_at::date THEN RAISE EXCEPTION 'delivery_date_before_order' USING ERRCODE='23514'; END IF;
 IF NEW.reason IS NULL AND EXISTS(SELECT 1 FROM medicuria_operations.procurement_order_delivery_dates d
    WHERE d.cell_id=NEW.cell_id AND d.facility_id=NEW.facility_id AND d.item_id=NEW.item_id) THEN
  RAISE EXCEPTION 'delivery_date_change_reason_required' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER procurement_order_delivery_date_check BEFORE INSERT ON medicuria_operations.procurement_order_delivery_dates
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.procurement_order_delivery_date_check();

ALTER TABLE medicuria_operations.procurement_order_delivery_dates ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.procurement_order_delivery_dates FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.procurement_order_delivery_dates FROM PUBLIC;
CREATE POLICY operations_scoped_m21 ON medicuria_operations.procurement_order_delivery_dates FOR ALL TO medicuria_operations_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid
    AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid
    AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_operations.procurement_order_delivery_dates TO medicuria_operations_runtime;

SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
