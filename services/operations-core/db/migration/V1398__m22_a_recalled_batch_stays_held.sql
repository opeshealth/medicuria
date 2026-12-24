-- V1398 (M22, additive): a recalled batch stays held until the recall itself is closed.
--  * Stock that was waiting for inspection, on its way between two bins, picked for a department or just received was not part of the recall hold.
--    When that step ended while the recall was open, the batch became usable again. The service now gives such stock to the recall hold; this
--    migration refuses the step in the database when it does not.
--  * A batch under an open recall, quarantine or excursion is not issued, also not when it was picked before.
--  * Stock of an open recall that became usable in this way before today is held again. Nothing is removed and no quantity on hand changes.
-- The service version before this one runs on: it is refused where it would free a recalled batch.
-- Undo: services/operations-core/db/undo/U1398.
BEGIN;

-- ---------------------------------------------------------------- stock that slipped out of an open recall
-- FORCE row-level security would hide the rows from a migration owner that is not a superuser. It is lifted for the owner inside this transaction only.
ALTER TABLE medicuria_operations.stock_balances NO FORCE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.stock_recalls NO FORCE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.stock_recall_holds NO FORCE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.stock_return_holds NO FORCE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.stock_intake_holds NO FORCE ROW LEVEL SECURITY;
WITH loose AS (
 SELECT b.cell_id,b.facility_id,b.item_id,b.lot_code,b.bin_code,b.on_hand-b.reserved-b.held AS free,
   (SELECT r.recall_id FROM medicuria_operations.stock_recalls r WHERE r.cell_id=b.cell_id AND r.facility_id=b.facility_id
     AND r.lot_code=b.lot_code AND r.status='OPEN' ORDER BY r.created_at LIMIT 1) AS recall_id
  FROM medicuria_operations.stock_balances b WHERE b.on_hand-b.reserved-b.held>0
), balance AS (
 UPDATE medicuria_operations.stock_balances b SET held=b.held+l.free,version=b.version+1 FROM loose l
  WHERE l.recall_id IS NOT NULL AND (b.cell_id,b.facility_id,b.item_id,b.lot_code,b.bin_code)=(l.cell_id,l.facility_id,l.item_id,l.lot_code,l.bin_code)
), hold AS (
 INSERT INTO medicuria_operations.stock_recall_holds AS h (recall_id,cell_id,facility_id,item_id,lot_code,bin_code,quantity)
  SELECT recall_id,cell_id,facility_id,item_id,lot_code,bin_code,free FROM loose WHERE recall_id IS NOT NULL
  ON CONFLICT (recall_id,item_id,lot_code,bin_code) DO UPDATE SET quantity=h.quantity+EXCLUDED.quantity
)
UPDATE medicuria_operations.stock_recalls r SET held_quantity=r.held_quantity+t.free
 FROM (SELECT recall_id,sum(free)::bigint AS free FROM loose WHERE recall_id IS NOT NULL GROUP BY recall_id) t WHERE r.recall_id=t.recall_id;
-- The held-quantity checks of V1294 look at the result now, while the rows can be seen.
SET CONSTRAINTS ALL IMMEDIATE;
ALTER TABLE medicuria_operations.stock_balances FORCE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.stock_recalls FORCE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.stock_recall_holds FORCE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.stock_return_holds FORCE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.stock_intake_holds FORCE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------- nothing of a recalled batch becomes usable
-- Looked at when the step is complete: usable stock (on hand, less reserved, less held) may not be more than before while a recall of the batch is open.
CREATE FUNCTION medicuria_operations.m22_recalled_batch_held() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE before bigint:=0; now_usable bigint;
BEGIN
 IF TG_OP='UPDATE' THEN before:=OLD.on_hand-OLD.reserved-OLD.held; END IF;
 SELECT b.on_hand-b.reserved-b.held INTO now_usable FROM medicuria_operations.stock_balances b
  WHERE (b.cell_id,b.facility_id,b.item_id,b.lot_code,b.bin_code)=(NEW.cell_id,NEW.facility_id,NEW.item_id,NEW.lot_code,NEW.bin_code);
 IF now_usable>before AND EXISTS(SELECT 1 FROM medicuria_operations.stock_recalls r WHERE r.cell_id=NEW.cell_id AND r.facility_id=NEW.facility_id
   AND r.lot_code=NEW.lot_code AND r.status='OPEN')
 THEN RAISE EXCEPTION 'm22_recalled_batch_held' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER m22_recalled_batch_held AFTER INSERT OR UPDATE OF on_hand,reserved,held ON medicuria_operations.stock_balances
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m22_recalled_batch_held();

-- ---------------------------------------------------------------- and nothing of it is handed out
CREATE FUNCTION medicuria_operations.m22_recalled_batch_not_issued() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.stock_recalls r WHERE r.cell_id=NEW.cell_id AND r.facility_id=NEW.facility_id
   AND r.lot_code=NEW.lot_code AND r.status='OPEN')
 THEN RAISE EXCEPTION 'm22_recalled_batch_held' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER m22_recalled_batch_not_issued BEFORE INSERT ON medicuria_operations.stock_movements
 FOR EACH ROW WHEN (NEW.movement='ISSUE') EXECUTE FUNCTION medicuria_operations.m22_recalled_batch_not_issued();
REVOKE ALL ON FUNCTION medicuria_operations.m22_recalled_batch_held() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_operations.m22_recalled_batch_not_issued() FROM PUBLIC;
COMMIT;
