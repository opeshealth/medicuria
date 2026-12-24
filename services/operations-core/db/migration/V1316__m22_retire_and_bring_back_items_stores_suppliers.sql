-- V1316 (M22 and M21, additive): taking a stock item, a store or a bin out of use and bringing it back, and the drawn "Request suspension" /
-- "Request reinstatement" of a supplier (owner request, 22 December 2026).
--  * stock_retirements: one row each time something is taken out of use, with the reason, the person and the stock that was left. Bringing
--    it back fills the restore columns of that same row, once. Nothing is ever deleted: items, lots, prices and documents stay readable.
--  * The database itself refuses to order, request or receive a retired item, to raise its ward level or put it in a kit, and to receive
--    or transfer stock into a retired store or bin. Issue, transfer out, return, adjustment and disposal stay open, so what is left on
--    the shelf can be used up.
--  * retire_with_stock_allowed is a hospital setting. Its value is stamped on the row and the check reads the stamp.
--  * procurement_office_forms: new kind SUPPLIER_STATUS, one open request for each supplier; the existing checks refuse the requester as signer.
-- No existing row changes. FORCE row-level security on the new table.
BEGIN;

CREATE TABLE medicuria_operations.stock_retirements(
 retirement_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 subject_kind varchar(8) NOT NULL CHECK(subject_kind IN('ITEM','STORE','BIN')),
 item_id uuid,                       -- ITEM: the stock item
 subject_ref varchar(160),           -- STORE: id of its "Add store" form; BIN: the bin code in capitals
 reason varchar(500) NOT NULL CHECK(length(btrim(reason))>=5),
 with_stock_allowed boolean NOT NULL,
 on_hand_left bigint NOT NULL DEFAULT 0 CHECK(on_hand_left>=0),   -- counted by the trigger below, never taken from the caller
 retired_by uuid NOT NULL, retired_at timestamptz NOT NULL DEFAULT clock_timestamp(), command_id uuid NOT NULL,
 restored_by uuid, restored_at timestamptz, restore_reason varchar(500), restore_command_id uuid,
 UNIQUE(cell_id,facility_id,retired_by,command_id),
 FOREIGN KEY(cell_id,facility_id,item_id) REFERENCES medicuria_operations.items(cell_id,facility_id,id),
 CHECK((subject_kind='ITEM')=(item_id IS NOT NULL)),
 CHECK((subject_kind='ITEM')=(subject_ref IS NULL)),
 CHECK(subject_kind<>'BIN' OR subject_ref=upper(subject_ref)),
 CONSTRAINT m22_stock_left_on_shelf CHECK(on_hand_left=0 OR with_stock_allowed),
 CHECK((restored_at IS NULL)=(restored_by IS NULL) AND (restored_at IS NULL)=(restore_command_id IS NULL)
   AND (restored_at IS NULL)=(restore_reason IS NULL)),
 CHECK(restore_reason IS NULL OR length(btrim(restore_reason))>=5)
);
-- At most one open retirement for each item, store or bin.
CREATE UNIQUE INDEX stock_retirements_open ON medicuria_operations.stock_retirements
 (cell_id,facility_id,subject_kind,(COALESCE(item_id::text,subject_ref))) WHERE restored_at IS NULL;
CREATE INDEX stock_retirements_item ON medicuria_operations.stock_retirements(cell_id,facility_id,item_id,retired_at DESC);

ALTER TABLE medicuria_operations.stock_retirements ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.stock_retirements FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.stock_retirements FROM PUBLIC;
CREATE POLICY operations_scoped_access ON medicuria_operations.stock_retirements FOR ALL TO medicuria_operations_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid
    AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid
    AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_operations.stock_retirements TO medicuria_operations_runtime;
GRANT UPDATE(restored_by,restored_at,restore_reason,restore_command_id) ON medicuria_operations.stock_retirements TO medicuria_operations_runtime;

-- The store a bin belongs to: the latest "Add bin" or "Add store" (first bin) form that names it. NULL when the bin was never registered.
CREATE FUNCTION medicuria_operations.m22_store_of_bin(p_cell uuid,p_facility uuid,p_bin text) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
 SELECT CASE WHEN f.form_kind='STORE' THEN f.form_id::text ELSE f.subject_ref END
 FROM medicuria_operations.stock_office_forms f
 WHERE f.cell_id=p_cell AND f.facility_id=p_facility AND f.form_kind IN('BIN','STORE') AND f.state<>'REFUSED'
  AND upper(btrim(f.fields->>'b'))=upper(btrim(p_bin))
 ORDER BY f.recorded_at DESC,f.form_id LIMIT 1
$$;

-- Holds the row of the item (or a lock for the bins of the facility) so that a retirement and a new order, request or receipt cannot
-- pass each other unseen.
CREATE FUNCTION medicuria_operations.m22_refuse_retired_item(p_cell uuid,p_facility uuid,p_item uuid) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
 IF p_item IS NULL THEN RETURN; END IF;
 PERFORM 1 FROM medicuria_operations.items i WHERE i.cell_id=p_cell AND i.facility_id=p_facility AND i.id=p_item FOR SHARE;
 IF EXISTS(SELECT 1 FROM medicuria_operations.stock_retirements r WHERE r.cell_id=p_cell AND r.facility_id=p_facility
   AND r.item_id=p_item AND r.restored_at IS NULL) THEN
  RAISE EXCEPTION 'm22_item_retired' USING ERRCODE='23514';
 END IF;
END $$;
CREATE FUNCTION medicuria_operations.m22_refuse_retired_bin(p_cell uuid,p_facility uuid,p_bin text) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE owner_store text;
BEGIN
 IF p_bin IS NULL THEN RETURN; END IF;
 PERFORM pg_advisory_xact_lock_shared(hashtextextended(p_cell::text||':'||p_facility::text||':m22-bins',0));
 owner_store := medicuria_operations.m22_store_of_bin(p_cell,p_facility,p_bin);
 IF EXISTS(SELECT 1 FROM medicuria_operations.stock_retirements r WHERE r.cell_id=p_cell AND r.facility_id=p_facility AND r.restored_at IS NULL
   AND ((r.subject_kind='BIN' AND r.subject_ref=upper(btrim(p_bin))) OR (r.subject_kind='STORE' AND r.subject_ref=owner_store))) THEN
  RAISE EXCEPTION 'm22_bin_retired' USING ERRCODE='23514';
 END IF;
END $$;

-- Written once, brought back once, never deleted; the stock left is counted here.
CREATE FUNCTION medicuria_operations.m22_stock_retirement_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm22_retirement_never_deleted' USING ERRCODE='42501'; END IF;
 IF TG_OP='UPDATE' THEN
  IF OLD.restored_at IS NOT NULL OR NEW.restored_at IS NULL
   OR (NEW.retirement_id,NEW.cell_id,NEW.facility_id,NEW.subject_kind,NEW.item_id,NEW.subject_ref,NEW.reason,NEW.with_stock_allowed,
       NEW.on_hand_left,NEW.retired_by,NEW.retired_at,NEW.command_id)
      IS DISTINCT FROM
      (OLD.retirement_id,OLD.cell_id,OLD.facility_id,OLD.subject_kind,OLD.item_id,OLD.subject_ref,OLD.reason,OLD.with_stock_allowed,
       OLD.on_hand_left,OLD.retired_by,OLD.retired_at,OLD.command_id) THEN
   RAISE EXCEPTION 'm22_retirement_append_only' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
 END IF;
 IF NEW.restored_at IS NOT NULL THEN RAISE EXCEPTION 'm22_retirement_append_only' USING ERRCODE='42501'; END IF;
 IF NEW.subject_kind='ITEM' THEN
  PERFORM 1 FROM medicuria_operations.items i WHERE i.cell_id=NEW.cell_id AND i.facility_id=NEW.facility_id AND i.id=NEW.item_id
   AND i.module_id='M22' AND i.record_type='STOCK_ITEM' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'm22_retirement_subject_unknown' USING ERRCODE='23514'; END IF;
  SELECT COALESCE(sum(b.on_hand),0) INTO NEW.on_hand_left FROM medicuria_operations.stock_balances b
   WHERE b.cell_id=NEW.cell_id AND b.facility_id=NEW.facility_id AND b.item_id=NEW.item_id;
 ELSE
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.cell_id::text||':'||NEW.facility_id::text||':m22-bins',0));
  SELECT COALESCE(sum(b.on_hand),0) INTO NEW.on_hand_left FROM medicuria_operations.stock_balances b
   WHERE b.cell_id=NEW.cell_id AND b.facility_id=NEW.facility_id
    AND CASE WHEN NEW.subject_kind='BIN' THEN upper(btrim(b.bin_code))=NEW.subject_ref
         ELSE medicuria_operations.m22_store_of_bin(b.cell_id,b.facility_id,b.bin_code)=NEW.subject_ref END;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER m22_stock_retirement_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_operations.stock_retirements
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m22_stock_retirement_guard();

-- ---------------------------------------------------------------- where a retired item, store or bin is refused
CREATE FUNCTION medicuria_operations.m22_retired_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE line record;
BEGIN
 CASE TG_TABLE_NAME
  WHEN 'stock_request_lines','procurement_lines' THEN
   PERFORM medicuria_operations.m22_refuse_retired_item(NEW.cell_id,NEW.facility_id,NEW.stock_item_id);
  WHEN 'stock_requests' THEN
   -- A draft written before the item was retired cannot be sent any more.
   FOR line IN SELECT l.stock_item_id FROM medicuria_operations.stock_request_lines l WHERE l.request_id=NEW.request_id ORDER BY l.stock_item_id LOOP
    PERFORM medicuria_operations.m22_refuse_retired_item(NEW.cell_id,NEW.facility_id,line.stock_item_id);
   END LOOP;
  WHEN 'items' THEN
   -- A requisition written before the item was retired cannot be ordered any more.
   FOR line IN SELECT DISTINCT l.stock_item_id FROM medicuria_operations.procurement_lines l WHERE l.cell_id=NEW.cell_id AND l.facility_id=NEW.facility_id
     AND l.item_id=NEW.id AND l.stock_item_id IS NOT NULL ORDER BY l.stock_item_id LOOP
    PERFORM medicuria_operations.m22_refuse_retired_item(NEW.cell_id,NEW.facility_id,line.stock_item_id);
   END LOOP;
  WHEN 'stock_movements' THEN
   PERFORM medicuria_operations.m22_refuse_retired_item(NEW.cell_id,NEW.facility_id,NEW.item_id);
   PERFORM medicuria_operations.m22_refuse_retired_bin(NEW.cell_id,NEW.facility_id,NEW.bin_code);
  WHEN 'stock_transfers' THEN
   PERFORM medicuria_operations.m22_refuse_retired_bin(NEW.cell_id,NEW.facility_id,NEW.to_bin);
  WHEN 'stock_office_forms' THEN
   -- A new bin cannot be added to a retired store.
   PERFORM pg_advisory_xact_lock_shared(hashtextextended(NEW.cell_id::text||':'||NEW.facility_id::text||':m22-bins',0));
   IF EXISTS(SELECT 1 FROM medicuria_operations.stock_retirements r WHERE r.cell_id=NEW.cell_id AND r.facility_id=NEW.facility_id
     AND r.subject_kind='STORE' AND r.subject_ref=NEW.subject_ref AND r.restored_at IS NULL) THEN
    RAISE EXCEPTION 'm22_bin_retired' USING ERRCODE='23514';
   END IF;
  ELSE
   PERFORM medicuria_operations.m22_refuse_retired_item(NEW.cell_id,NEW.facility_id,NEW.item_id);
 END CASE;
 RETURN NEW;
END $$;
CREATE TRIGGER m22_retired_guard BEFORE INSERT ON medicuria_operations.stock_request_lines
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m22_retired_guard();
CREATE TRIGGER m22_retired_guard BEFORE UPDATE ON medicuria_operations.stock_requests FOR EACH ROW
 WHEN (OLD.status='DRAFT' AND NEW.status NOT IN('DRAFT','CANCELLED')) EXECUTE FUNCTION medicuria_operations.m22_retired_guard();
CREATE TRIGGER m22_retired_guard BEFORE INSERT ON medicuria_operations.procurement_lines
 FOR EACH ROW WHEN (NEW.stock_item_id IS NOT NULL) EXECUTE FUNCTION medicuria_operations.m22_retired_guard();
CREATE TRIGGER m22_retired_guard BEFORE UPDATE ON medicuria_operations.items FOR EACH ROW
 WHEN (NEW.module_id='M21' AND NEW.record_type='REQUISITION' AND NEW.status='ORDERED' AND OLD.status IS DISTINCT FROM 'ORDERED')
 EXECUTE FUNCTION medicuria_operations.m22_retired_guard();
-- A delivery refused at inspection is a RECEIVE row that takes stock away; it stays possible.
CREATE TRIGGER m22_retired_guard BEFORE INSERT ON medicuria_operations.stock_movements FOR EACH ROW
 WHEN (NEW.movement='RECEIVE' AND NEW.direction IS DISTINCT FROM 'DECREASE') EXECUTE FUNCTION medicuria_operations.m22_retired_guard();
CREATE TRIGGER m22_retired_guard BEFORE INSERT ON medicuria_operations.stock_transfers
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m22_retired_guard();
CREATE TRIGGER m22_retired_guard BEFORE INSERT ON medicuria_operations.stock_par_levels
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m22_retired_guard();
CREATE TRIGGER m22_retired_guard BEFORE INSERT ON medicuria_operations.stock_kit_lines
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m22_retired_guard();
CREATE TRIGGER m22_retired_guard BEFORE INSERT ON medicuria_operations.stock_loans FOR EACH ROW
 WHEN (NEW.kind<>'LEND' AND NEW.item_id IS NOT NULL) EXECUTE FUNCTION medicuria_operations.m22_retired_guard();
CREATE TRIGGER m22_retired_guard BEFORE INSERT ON medicuria_operations.stock_office_forms
 FOR EACH ROW WHEN (NEW.form_kind='BIN') EXECUTE FUNCTION medicuria_operations.m22_retired_guard();

REVOKE ALL ON FUNCTION medicuria_operations.m22_store_of_bin(uuid,uuid,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_operations.m22_refuse_retired_item(uuid,uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_operations.m22_refuse_retired_bin(uuid,uuid,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_operations.m22_stock_retirement_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_operations.m22_retired_guard() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_operations.m22_store_of_bin(uuid,uuid,text) TO medicuria_operations_runtime;
GRANT EXECUTE ON FUNCTION medicuria_operations.m22_refuse_retired_item(uuid,uuid,uuid) TO medicuria_operations_runtime;
GRANT EXECUTE ON FUNCTION medicuria_operations.m22_refuse_retired_bin(uuid,uuid,text) TO medicuria_operations_runtime;

-- ---------------------------------------------------------------- suppliers: suspension and reinstatement asked for, then confirmed
DO $kind$
DECLARE def text;
BEGIN
 -- The list of kinds is extended from what it is now, so a kind added by an earlier migration is never lost.
 SELECT pg_get_constraintdef(oid) INTO def FROM pg_constraint
  WHERE conrelid='medicuria_operations.procurement_office_forms'::regclass AND conname='procurement_office_forms_form_kind_check';
 ALTER TABLE medicuria_operations.procurement_office_forms DROP CONSTRAINT procurement_office_forms_form_kind_check;
 EXECUTE 'ALTER TABLE medicuria_operations.procurement_office_forms ADD CONSTRAINT procurement_office_forms_form_kind_check CHECK (form_kind=''SUPPLIER_STATUS'' OR '
  ||substring(def FROM 7)||')';
END $kind$;
ALTER TABLE medicuria_operations.procurement_office_forms ADD CONSTRAINT procurement_supplier_status_form CHECK(form_kind<>'SUPPLIER_STATUS'
 OR (fields->>'to' IN('SUPPLIER_SUSPENDED','SUPPLIER_QUALIFIED') AND length(btrim(COALESCE(fields->>'reason','')))>=5));
CREATE UNIQUE INDEX procurement_office_forms_status_open ON medicuria_operations.procurement_office_forms(cell_id,facility_id,subject_id)
 WHERE form_kind='SUPPLIER_STATUS' AND state='PENDING';

SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
