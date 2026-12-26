-- MEDICURIA V1620 (M22, additive): the stores may hold laboratory supplies (tubes, slides, reagents) in a class of their own, LABORATORY_SUPPLIES.
-- Only the closed list of m22_guard_item (V027) grows by this one class; medicines and clinical consumables stay refused as before.
-- Run before the operations-core that offers the class; the service before it runs on unchanged. Undo: services/operations-core/db/undo/U1620.
BEGIN;
CREATE OR REPLACE FUNCTION medicuria_operations.m22_guard_item() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE med text; cls text;
BEGIN
 IF NEW.module_id <> 'M22' THEN RETURN NEW; END IF;
 med := NEW.fields->>'medication';
 cls := NEW.fields->>'stockClass';
 IF NEW.fields ? 'medication' AND med IS DISTINCT FROM 'false' THEN
  RAISE EXCEPTION 'm22_medication_item_refused' USING ERRCODE = '23514';
 END IF;
 IF cls IS NOT NULL AND cls NOT IN ('GENERAL_SUPPLIES','HOUSEKEEPING','LINEN','STATIONERY','MAINTENANCE_SPARES','LABORATORY_SUPPLIES') THEN
  IF upper(cls) ~ '(MEDIC|PHARM|DRUG|SYRINGE|DRESSING|IV_|INFUSION|GAS|NARCOTIC|CONTROLLED|VACCINE|STERILE)' THEN
   RAISE EXCEPTION 'm22_medication_item_refused' USING ERRCODE = '23514';
  END IF;
  RAISE EXCEPTION 'm22_stock_class_not_allowed' USING ERRCODE = '23514';
 END IF;
 IF TG_OP = 'INSERT' AND NEW.record_type = 'STOCK_ITEM' AND cls IS NULL THEN
  RAISE EXCEPTION 'm22_stock_class_required' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $$;
COMMIT;
