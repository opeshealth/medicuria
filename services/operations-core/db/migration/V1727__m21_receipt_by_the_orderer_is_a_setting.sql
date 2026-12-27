-- MEDICURIA V1727 (M21, additive): whether the person who asked for or ordered goods may also receive them into stock is the hospital's choice.
--  * Until now the service refused it in every case, so a store where one person orders and receives could never take in a delivery. The database had no such check; it has one now.
--  * Setting M21 receipt_needs_second_person (ships 1, as before). 0: the same person may, with the right to receive.
--  * The supplier bill is still matched by somebody who did not ask, receive or record the bill (V022), and paid under its own rules (V1327).
-- The rule in force is stamped on the row at the decision, always from the setting and never from what the writer sent; the check reads the stamp.
-- The earlier service keeps working: it refuses the same person in every case. Stored rows are not changed. Needs V1326 (hospital_setting). Undo: U1727.
BEGIN;
ALTER TABLE medicuria_operations.procurement_receipts
 ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.procurement_receipts.single_person_allowed IS 'M21 receipt_needs_second_person was 0 when the goods were received';
CREATE FUNCTION medicuria_operations.m21_receipt_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M21','receipt_needs_second_person',1)=0;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m21_receipt_person_rule() FROM PUBLIC;
CREATE TRIGGER a_m21_receipt_person_rule BEFORE INSERT ON medicuria_operations.procurement_receipts
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m21_receipt_person_rule();
-- Only lines that put goods in stock, as in the service. The first ORDER in the audit record names who ordered.
CREATE FUNCTION medicuria_operations.m21_receiver_is_orderer() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE g record;
BEGIN
 SELECT r.received_by,r.single_person_allowed INTO g FROM medicuria_operations.procurement_receipts r
  WHERE r.cell_id=NEW.cell_id AND r.facility_id=NEW.facility_id AND r.receipt_id=NEW.receipt_id;
 IF FOUND AND NOT g.single_person_allowed AND (
   EXISTS(SELECT 1 FROM medicuria_operations.items i WHERE i.cell_id=NEW.cell_id AND i.facility_id=NEW.facility_id AND i.id=NEW.item_id AND i.created_by=g.received_by)
   OR g.received_by=(SELECT e.actor_id FROM medicuria_operations.audit_events e WHERE e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id AND e.item_id=NEW.item_id
    AND e.action='ORDER' ORDER BY e.occurred_at LIMIT 1)) THEN
  RAISE EXCEPTION 'm21_receiver_is_orderer' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m21_receiver_is_orderer() FROM PUBLIC;
CREATE TRIGGER a_m21_receiver_is_orderer BEFORE INSERT ON medicuria_operations.procurement_receipt_lines
 FOR EACH ROW WHEN (NEW.stock_item_id IS NOT NULL AND NEW.quantity_accepted>0) EXECUTE FUNCTION medicuria_operations.m21_receiver_is_orderer();
COMMIT;
