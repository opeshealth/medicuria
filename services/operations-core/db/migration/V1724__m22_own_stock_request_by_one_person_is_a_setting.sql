-- MEDICURIA V1724 (M22, additive): whether a department's stock request is approved by another person than the one who asked is the hospital's choice.
--  * Until now nobody could decide their own request, as head of department or in the stock office, nor close the enquiry of a short delivery they reported (V522, V1288).
--  * Setting M22 stock_request_needs_second_person (ships 1, as before). 0: the same person may, with the role of head or the right to approve requests.
--  * Two stamps on a request, because the head and the stock office may decide on different days. The receipt keeps its own rule (receipt_by_other_required).
-- The rule in force is stamped on the row at the decision, always from the setting and never from what the writer sent; the check reads the stamp.
-- The earlier service keeps working: it refuses the same person in every case. Stored rows are not changed. Needs V1326 (hospital_setting). Undo: U1724.
BEGIN;
ALTER TABLE medicuria_operations.stock_requests
 ADD COLUMN head_single_person_allowed boolean NOT NULL DEFAULT false,
 ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_operations.stock_request_short_deliveries
 ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.stock_requests.head_single_person_allowed IS 'M22 stock_request_needs_second_person was 0 when the head of department approved';
COMMENT ON COLUMN medicuria_operations.stock_requests.single_person_allowed IS 'M22 stock_request_needs_second_person was 0 when the stock office approved, or when the request was refused';
COMMENT ON COLUMN medicuria_operations.stock_request_short_deliveries.single_person_allowed IS 'M22 stock_request_needs_second_person was 0 when the enquiry was closed';
CREATE FUNCTION medicuria_operations.stock_request_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN
  NEW.head_single_person_allowed:=false; NEW.single_person_allowed:=false;
  -- A back-order repeats the approval of its first request, with the rule that approval was made under.
  IF NEW.back_order_of IS NOT NULL THEN
   SELECT r.head_single_person_allowed,r.single_person_allowed INTO NEW.head_single_person_allowed,NEW.single_person_allowed
    FROM medicuria_operations.stock_requests r WHERE r.cell_id=NEW.cell_id AND r.facility_id=NEW.facility_id AND r.request_no=NEW.back_order_of
     AND r.requested_by=NEW.requested_by AND r.approved_by IS NOT DISTINCT FROM NEW.approved_by AND r.head_approved_by IS NOT DISTINCT FROM NEW.head_approved_by;
   NEW.head_single_person_allowed:=COALESCE(NEW.head_single_person_allowed,false); NEW.single_person_allowed:=COALESCE(NEW.single_person_allowed,false);
  END IF;
  RETURN NEW;
 END IF;
 NEW.head_single_person_allowed:=OLD.head_single_person_allowed;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF OLD.status='HEAD_APPROVAL' AND NEW.status IN('SUBMITTED','APPROVED') THEN
  NEW.head_single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M22','stock_request_needs_second_person',1)=0;
 END IF;
 IF (OLD.status='SUBMITTED' AND NEW.status='APPROVED') OR (OLD.status IN('HEAD_APPROVAL','SUBMITTED') AND NEW.status='REJECTED') THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M22','stock_request_needs_second_person',1)=0;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.stock_request_person_rule() FROM PUBLIC;
CREATE TRIGGER a_stock_request_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.stock_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.stock_request_person_rule();
CREATE FUNCTION medicuria_operations.stock_short_delivery_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF OLD.state='OPEN' AND NEW.state='CLOSED' THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M22','stock_request_needs_second_person',1)=0;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.stock_short_delivery_person_rule() FROM PUBLIC;
CREATE TRIGGER a_stock_short_delivery_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.stock_request_short_deliveries
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.stock_short_delivery_person_rule();
-- V522 gave these checks no name.
DO $do$
DECLARE n text; part text;
BEGIN
 FOREACH part IN ARRAY ARRAY['(approved_by <> requested_by)','(rejected_by <> requested_by)','(head_approved_by <> requested_by)'] LOOP
  SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid='medicuria_operations.stock_requests'::regclass AND contype='c' AND position(part IN pg_get_constraintdef(oid))>0;
  EXECUTE format('ALTER TABLE medicuria_operations.stock_requests DROP CONSTRAINT %I',n);
 END LOOP;
END $do$;
ALTER TABLE medicuria_operations.stock_requests
 ADD CONSTRAINT stock_requests_approver CHECK(approved_by IS NULL OR approved_by<>requested_by OR single_person_allowed),
 ADD CONSTRAINT stock_requests_refuser CHECK(rejected_by IS NULL OR rejected_by<>requested_by OR single_person_allowed),
 ADD CONSTRAINT stock_requests_head CHECK(head_approved_by IS NULL OR head_approved_by<>requested_by OR head_single_person_allowed);
ALTER TABLE medicuria_operations.stock_request_short_deliveries
 DROP CONSTRAINT stock_request_short_other_person;
ALTER TABLE medicuria_operations.stock_request_short_deliveries
 ADD CONSTRAINT stock_request_short_other_person CHECK(closed_by IS NULL OR closed_by<>reported_by OR single_person_allowed);
COMMIT;
