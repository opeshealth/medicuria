-- V1289 (M22, additive): the pharmacy's own "Request from stores" for medicines (5-pharmacy.html, Procurement: SR numbers, Waiting for
-- stores, Approved, Received). Medicines stay refused in the general stock office (V027, StockClassGuard): this table holds only the
-- request, the stores' answer and the receipt. It names no stock item and has no batch, balance or movement. The pharmacy records the
-- delivery in its own inventory (M13), as drawn.
-- Which request units may ask is the hospital setting M22 medicine_request_units (default PHARMACY); the trigger below reads it, so
-- PostgreSQL refuses a request from any other unit even if a later writer forgets the check.
BEGIN;

ALTER TABLE medicuria_operations.stock_request_counters
 ADD COLUMN next_medicine_number bigint NOT NULL DEFAULT 1 CHECK(next_medicine_number>=1);

CREATE TABLE medicuria_operations.stock_request_medicines(
 supply_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 request_no varchar(16) NOT NULL CHECK(request_no ~ '^SR-[0-9]{3,9}$'),
 unit_code varchar(32) NOT NULL,
 -- The pharmacy's own code and name of the medicine, as text: M22 keeps no medicine record.
 medicine_code varchar(160) CHECK(medicine_code IS NULL OR medicine_code ~ '^[A-Za-z0-9_.:/-]{1,160}$'),
 medicine_name varchar(240) NOT NULL CHECK(length(btrim(medicine_name))>=2),
 quantity bigint NOT NULL CHECK(quantity>=1 AND quantity<=1000000000),
 unit varchar(40) CHECK(unit IS NULL OR btrim(unit)<>''),
 status varchar(10) NOT NULL DEFAULT 'WAITING' CHECK(status IN('WAITING','APPROVED','REJECTED','RECEIVED')),
 requested_by uuid NOT NULL,
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 decided_by uuid, decided_at timestamptz, decision_note varchar(500),
 received_by uuid, received_at timestamptz,
 quantity_received bigint CHECK(quantity_received IS NULL OR quantity_received>=0),
 receipt_note varchar(500),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 CONSTRAINT stock_request_medicines_no UNIQUE(cell_id,facility_id,request_no),
 CONSTRAINT stock_request_medicines_unit_fk FOREIGN KEY(cell_id,facility_id,unit_code)
  REFERENCES medicuria_operations.stock_request_units(cell_id,facility_id,unit_code),
 -- Nobody approves or refuses their own request.
 CONSTRAINT stock_request_medicines_other_person CHECK(decided_by IS NULL OR decided_by<>requested_by),
 CONSTRAINT stock_request_medicines_decided CHECK((status='WAITING')=(decided_by IS NULL) AND (decided_by IS NULL)=(decided_at IS NULL)),
 CONSTRAINT stock_request_medicines_refusal CHECK(status<>'REJECTED' OR length(btrim(COALESCE(decision_note,'')))>=5),
 CONSTRAINT stock_request_medicines_received CHECK((status='RECEIVED')=(received_by IS NOT NULL AND received_at IS NOT NULL AND quantity_received IS NOT NULL)),
 CONSTRAINT stock_request_medicines_short CHECK(quantity_received IS NULL OR quantity_received=quantity
  OR (quantity_received<quantity AND length(btrim(COALESCE(receipt_note,'')))>=5))
);
CREATE INDEX stock_request_medicines_queue ON medicuria_operations.stock_request_medicines(cell_id,facility_id,status,requested_at DESC);
CREATE INDEX stock_request_medicines_unit ON medicuria_operations.stock_request_medicines(cell_id,facility_id,unit_code,requested_at DESC);

CREATE FUNCTION medicuria_operations.m22_medicine_request_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE allowed jsonb;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'medicine requests are never deleted' USING ERRCODE='23514'; END IF;
 IF TG_OP='INSERT' THEN
  SELECT value INTO allowed FROM medicuria_operations.facility_settings
   WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND module_id='M22' AND setting_key='medicine_request_units';
  IF NEW.status<>'WAITING' THEN RAISE EXCEPTION 'a medicine request starts waiting for the stores' USING ERRCODE='23514'; END IF;
  -- No stored row means the shipped default: the pharmacy only.
  IF (allowed IS NULL AND NEW.unit_code<>'PHARMACY')
   OR (allowed IS NOT NULL AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(allowed) e WHERE e->>'code'=NEW.unit_code)) THEN
   RAISE EXCEPTION 'unit % may not request medicines', NEW.unit_code USING ERRCODE='23514';
  END IF;
  RETURN NEW;
 END IF;
 IF NOT((OLD.status='WAITING' AND NEW.status IN('APPROVED','REJECTED')) OR (OLD.status='APPROVED' AND NEW.status='RECEIVED'))
  OR (NEW.supply_id,NEW.cell_id,NEW.facility_id,NEW.request_no,NEW.unit_code,NEW.medicine_code,NEW.medicine_name,NEW.quantity,NEW.unit,
      NEW.requested_by,NEW.requested_at)
   IS DISTINCT FROM
     (OLD.supply_id,OLD.cell_id,OLD.facility_id,OLD.request_no,OLD.unit_code,OLD.medicine_code,OLD.medicine_name,OLD.quantity,OLD.unit,
      OLD.requested_by,OLD.requested_at)
  OR (OLD.decided_by IS NOT NULL AND (NEW.decided_by,NEW.decided_at,NEW.decision_note) IS DISTINCT FROM (OLD.decided_by,OLD.decided_at,OLD.decision_note)) THEN
  RAISE EXCEPTION 'medicine request % cannot move from % to %', OLD.request_no, OLD.status, NEW.status USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m22_medicine_request_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_operations.stock_request_medicines
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m22_medicine_request_guard();
REVOKE ALL ON FUNCTION medicuria_operations.m22_medicine_request_guard() FROM PUBLIC;

ALTER TABLE medicuria_operations.stock_request_medicines ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.stock_request_medicines FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.stock_request_medicines FROM PUBLIC;
CREATE POLICY operations_scoped_access ON medicuria_operations.stock_request_medicines FOR ALL TO medicuria_operations_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid
    AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid
    AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
-- No DELETE: these records are kept.
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.stock_request_medicines TO medicuria_operations_runtime;

-- M39 cell write fence on the new table (as V662 and V900).
SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
