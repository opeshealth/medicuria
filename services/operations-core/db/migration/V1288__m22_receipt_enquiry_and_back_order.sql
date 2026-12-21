-- V1288 (M22, additive): what follows a department's receipt (7-stock-office.html, "Confirm receipt" and "Create back-order").
--  * stock_requests.back_order_of: the request whose missing quantity this request supplies. A receipt is final (V1275), so the rest of a
--    part delivery is owed by a new, already approved request, as drawn. One back-order per request.
--  * stock_request_short_deliveries: one open enquiry per line that arrived short, listed under Adjustments. The missing quantity already
--    left the store at issue, so closing an enquiry changes no balance. The person who reported it never closes it.
-- Existing rows stay valid: the new column is nullable and nothing else changes.
BEGIN;

ALTER TABLE medicuria_operations.stock_requests
 ADD COLUMN back_order_of varchar(16),
 ADD CONSTRAINT stock_requests_back_order_not_self CHECK(back_order_of IS NULL OR back_order_of<>request_no),
 ADD CONSTRAINT stock_requests_back_order_of_fk FOREIGN KEY(cell_id,facility_id,back_order_of)
  REFERENCES medicuria_operations.stock_requests(cell_id,facility_id,request_no);
CREATE UNIQUE INDEX stock_requests_one_back_order ON medicuria_operations.stock_requests(cell_id,facility_id,back_order_of)
 WHERE back_order_of IS NOT NULL;

CREATE TABLE medicuria_operations.stock_request_short_deliveries(
 enquiry_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 request_id uuid NOT NULL,
 line_no integer NOT NULL,
 stock_item_id uuid NOT NULL,
 -- The batch and bin the line was picked from (the first one when several were): where the enquiry starts looking.
 lot_code varchar(160), bin_code varchar(160), issue_ref varchar(160),
 quantity_issued bigint NOT NULL CHECK(quantity_issued>=1),
 quantity_missing bigint NOT NULL CHECK(quantity_missing>=1),
 reason varchar(500) NOT NULL CHECK(length(btrim(reason))>=5),
 state varchar(8) NOT NULL DEFAULT 'OPEN' CHECK(state IN('OPEN','CLOSED')),
 reported_by uuid NOT NULL,
 reported_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 closed_by uuid, closed_at timestamptz, finding varchar(500),
 CONSTRAINT stock_request_short_line UNIQUE(cell_id,facility_id,request_id,line_no),
 CONSTRAINT stock_request_short_line_fk FOREIGN KEY(cell_id,facility_id,request_id,line_no)
  REFERENCES medicuria_operations.stock_request_lines(cell_id,facility_id,request_id,line_no),
 CONSTRAINT stock_request_short_item_fk FOREIGN KEY(cell_id,facility_id,stock_item_id)
  REFERENCES medicuria_operations.items(cell_id,facility_id,id),
 CONSTRAINT stock_request_short_missing CHECK(quantity_missing<=quantity_issued),
 CONSTRAINT stock_request_short_closed CHECK((state='CLOSED')=(closed_by IS NOT NULL AND closed_at IS NOT NULL AND finding IS NOT NULL)),
 CONSTRAINT stock_request_short_other_person CHECK(closed_by IS NULL OR closed_by<>reported_by)
);
CREATE INDEX stock_request_short_deliveries_open ON medicuria_operations.stock_request_short_deliveries
 (cell_id,facility_id,state,reported_at DESC);
CREATE INDEX stock_request_short_deliveries_item ON medicuria_operations.stock_request_short_deliveries
 (cell_id,facility_id,stock_item_id);

-- An enquiry is closed once; what was reported never changes.
CREATE FUNCTION medicuria_operations.m22_short_delivery_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'short delivery enquiries are never deleted' USING ERRCODE='23514'; END IF;
 IF OLD.state<>'OPEN' OR NEW.state<>'CLOSED'
  OR (NEW.enquiry_id,NEW.cell_id,NEW.facility_id,NEW.request_id,NEW.line_no,NEW.stock_item_id,NEW.lot_code,NEW.bin_code,NEW.issue_ref,
      NEW.quantity_issued,NEW.quantity_missing,NEW.reason,NEW.reported_by,NEW.reported_at)
   IS DISTINCT FROM
     (OLD.enquiry_id,OLD.cell_id,OLD.facility_id,OLD.request_id,OLD.line_no,OLD.stock_item_id,OLD.lot_code,OLD.bin_code,OLD.issue_ref,
      OLD.quantity_issued,OLD.quantity_missing,OLD.reason,OLD.reported_by,OLD.reported_at) THEN
  RAISE EXCEPTION 'a short delivery enquiry can only be closed, once' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m22_short_delivery_guard BEFORE UPDATE OR DELETE ON medicuria_operations.stock_request_short_deliveries
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m22_short_delivery_guard();
REVOKE ALL ON FUNCTION medicuria_operations.m22_short_delivery_guard() FROM PUBLIC;

ALTER TABLE medicuria_operations.stock_request_short_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.stock_request_short_deliveries FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.stock_request_short_deliveries FROM PUBLIC;
CREATE POLICY operations_scoped_access ON medicuria_operations.stock_request_short_deliveries FOR ALL TO medicuria_operations_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid
    AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid
    AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
-- No DELETE: these records are kept.
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.stock_request_short_deliveries TO medicuria_operations_runtime;

-- M39 cell write fence on the new table (as V662 and V900).
SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
