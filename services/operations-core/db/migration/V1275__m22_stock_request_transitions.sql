-- V1275: M22 department stock requests, database guard of the request life cycle (2026-12-20, Reception "Save draft" and
-- "Confirm receipt"). StockRequestService already checks every transition; this trigger makes PostgreSQL enforce the same
-- map so no other writer (a later service, a manual psql session as the runtime role) can move a request sideways.
--
--   DRAFT          -> HEAD_APPROVAL | SUBMITTED | APPROVED | CANCELLED   (submit routes by the stamped approval settings)
--   HEAD_APPROVAL  -> SUBMITTED | APPROVED | REJECTED | CANCELLED
--   SUBMITTED      -> APPROVED | REJECTED | CANCELLED
--   APPROVED       -> PICKED | CANCELLED
--   PICKED         -> APPROVED | PART_ISSUED | ISSUED                    (undo pick returns to APPROVED or PART_ISSUED)
--   PART_ISSUED    -> PICKED | RECEIVED
--   ISSUED         -> RECEIVED                                          (department confirms receipt)
--   REJECTED, CANCELLED, RECEIVED are final.
-- An update that keeps the status (saving a draft, stamping) is allowed except on a final request.
-- Lines of a request may only be deleted while it is a DRAFT (saving a draft replaces its lines).
-- The self-receipt rule (receipt_by_other_required) stays the V522 CHECK on the row.

CREATE OR REPLACE FUNCTION medicuria_operations.m22_stock_request_transition_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
 -- Same status: only a live request may be touched.
 IF NEW.status = OLD.status THEN
  IF OLD.status IN ('REJECTED','CANCELLED','RECEIVED') THEN
   RAISE EXCEPTION 'stock request % is final (%)', OLD.request_no, OLD.status USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
 END IF;
 IF NOT (
     (OLD.status = 'DRAFT'         AND NEW.status IN ('HEAD_APPROVAL','SUBMITTED','APPROVED','CANCELLED'))
  OR (OLD.status = 'HEAD_APPROVAL' AND NEW.status IN ('SUBMITTED','APPROVED','REJECTED','CANCELLED'))
  OR (OLD.status = 'SUBMITTED'     AND NEW.status IN ('APPROVED','REJECTED','CANCELLED'))
  OR (OLD.status = 'APPROVED'      AND NEW.status IN ('PICKED','CANCELLED'))
  OR (OLD.status = 'PICKED'        AND NEW.status IN ('APPROVED','PART_ISSUED','ISSUED'))
  OR (OLD.status = 'PART_ISSUED'   AND NEW.status IN ('PICKED','RECEIVED'))
  OR (OLD.status = 'ISSUED'        AND NEW.status = 'RECEIVED')
 ) THEN
  RAISE EXCEPTION 'stock request % cannot move from % to %', OLD.request_no, OLD.status, NEW.status USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS m22_stock_request_transition_guard ON medicuria_operations.stock_requests;
CREATE TRIGGER m22_stock_request_transition_guard BEFORE UPDATE ON medicuria_operations.stock_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m22_stock_request_transition_guard();

-- Lines are replaced only while their request is a draft; afterwards they are only ever updated (approved/picked/issued/received).
CREATE OR REPLACE FUNCTION medicuria_operations.m22_stock_request_line_delete_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM medicuria_operations.stock_requests r WHERE r.request_id = OLD.request_id AND r.status = 'DRAFT') THEN
  RAISE EXCEPTION 'lines of a submitted stock request are never deleted' USING ERRCODE = '23514';
 END IF;
 RETURN OLD;
END $$;

DROP TRIGGER IF EXISTS m22_stock_request_line_delete_guard ON medicuria_operations.stock_request_lines;
CREATE TRIGGER m22_stock_request_line_delete_guard BEFORE DELETE ON medicuria_operations.stock_request_lines
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m22_stock_request_line_delete_guard();
