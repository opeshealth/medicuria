-- MEDICURIA V022 (M21 only, additive, authority-free): database backstop for the segregation-of-duties
-- rules that ProcurementGuards / OperationWorkflow / ProcurementService already enforce in service code.
-- No new business rule and no change to which roles may act: each trigger mirrors exactly one existing
-- code rule so a direct-SQL writer using the restricted runtime role cannot bypass it.
--   m21_requisition_sod      (items, M21 only)
--     * created_by (the requester) is immutable;
--     * entering APPROVED / REJECTED / MATCHED / SUPPLIER_QUALIFIED / SUPPLIER_SUSPENDED requires
--       last_actor <> created_by (maker-checker, OperationWorkflow.advance);
--     * entering APPROVED requires that last_actor has no conflict-of-interest declaration (ProcurementGuards.onApprove).
--   m21_match_sod            (procurement_matches insert, ProcurementGuards.onMatch)
--     * matcher is not the invoice recorder, not any receiver of the item, and not the requester.
--   m21_lines_requester_only (procurement_lines insert, ProcurementService.recordLines "requester_only")
-- Functions are SECURITY INVOKER; they only read rows inside the caller's own RLS scope.
-- CREATE POLICY / GRANT are intentionally absent (triggers need neither).
BEGIN;
CREATE FUNCTION medicuria_operations.m21_requisition_sod() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.module_id<>'M21' THEN RETURN NEW; END IF;
 IF NEW.created_by<>OLD.created_by THEN
  RAISE EXCEPTION 'm21_requester_immutable' USING ERRCODE='23514';
 END IF;
 IF NEW.status IS DISTINCT FROM OLD.status
    AND NEW.status IN('APPROVED','REJECTED','MATCHED','SUPPLIER_QUALIFIED','SUPPLIER_SUSPENDED')
    AND NEW.last_actor=NEW.created_by THEN
  RAISE EXCEPTION 'm21_maker_checker' USING ERRCODE='23514';
 END IF;
 IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status='APPROVED' AND EXISTS(
    SELECT 1 FROM medicuria_operations.procurement_conflict_declarations d
    WHERE d.cell_id=NEW.cell_id AND d.facility_id=NEW.facility_id AND d.item_id=NEW.id
      AND d.declarant=NEW.last_actor AND d.conflict) THEN
  RAISE EXCEPTION 'm21_conflict_of_interest' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m21_requisition_sod BEFORE UPDATE ON medicuria_operations.items
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m21_requisition_sod();

CREATE FUNCTION medicuria_operations.m21_match_sod() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.procurement_invoices i
     WHERE i.cell_id=NEW.cell_id AND i.facility_id=NEW.facility_id AND i.item_id=NEW.item_id
       AND i.recorded_by=NEW.matched_by)
    OR EXISTS(SELECT 1 FROM medicuria_operations.procurement_receipts r
     WHERE r.cell_id=NEW.cell_id AND r.facility_id=NEW.facility_id AND r.item_id=NEW.item_id
       AND r.received_by=NEW.matched_by)
    OR EXISTS(SELECT 1 FROM medicuria_operations.items q
     WHERE q.cell_id=NEW.cell_id AND q.facility_id=NEW.facility_id AND q.id=NEW.item_id
       AND q.created_by=NEW.matched_by) THEN
  RAISE EXCEPTION 'm21_match_segregation' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m21_match_sod BEFORE INSERT ON medicuria_operations.procurement_matches
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m21_match_sod();

CREATE FUNCTION medicuria_operations.m21_lines_requester_only() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.items q
     WHERE q.cell_id=NEW.cell_id AND q.facility_id=NEW.facility_id AND q.id=NEW.item_id
       AND q.created_by=NEW.recorded_by) THEN
  RAISE EXCEPTION 'm21_lines_requester_only' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m21_lines_requester_only BEFORE INSERT ON medicuria_operations.procurement_lines
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m21_lines_requester_only();
COMMIT;
