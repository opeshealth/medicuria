BEGIN;
-- M22 fail-closed medication boundary (follow-up to the M13 boundary finding, PR #241).
-- Defence in depth under the service-layer StockClassGuard. No pharmacy classification is defined here:
-- the closed list below contains only clearly non-medication general-store classes and is provisional.
-- Pre-existing items have no stockClass and remain valid (default safe); an explicit medication flag or
-- unknown/medication-like class is refused on any insert/update, and NEW stock items must declare a class.
CREATE FUNCTION medicuria_operations.m22_guard_item() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE med text; cls text;
BEGIN
 IF NEW.module_id <> 'M22' THEN RETURN NEW; END IF;
 med := NEW.fields->>'medication';
 cls := NEW.fields->>'stockClass';
 IF NEW.fields ? 'medication' AND med IS DISTINCT FROM 'false' THEN
  RAISE EXCEPTION 'm22_medication_item_refused' USING ERRCODE = '23514';
 END IF;
 IF cls IS NOT NULL AND cls NOT IN ('GENERAL_SUPPLIES','HOUSEKEEPING','LINEN','STATIONERY','MAINTENANCE_SPARES') THEN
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
CREATE TRIGGER m22_guard_item BEFORE INSERT OR UPDATE ON medicuria_operations.items
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m22_guard_item();

-- Ledger-level refusal: no receipt/issue/transfer/adjustment row may reference a medication-flagged/classed item.
CREATE FUNCTION medicuria_operations.m22_guard_movement() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE f jsonb;
BEGIN
 SELECT fields INTO f FROM medicuria_operations.items
  WHERE cell_id = NEW.cell_id AND facility_id = NEW.facility_id AND id = NEW.item_id;
 IF f IS NOT NULL AND ((f ? 'medication' AND f->>'medication' IS DISTINCT FROM 'false')
    OR upper(coalesce(f->>'stockClass','')) ~ '(MEDIC|PHARM|DRUG|SYRINGE|DRESSING|IV_|INFUSION|GAS|NARCOTIC|CONTROLLED|VACCINE|STERILE)') THEN
  RAISE EXCEPTION 'm22_medication_item_refused' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER m22_guard_movement BEFORE INSERT ON medicuria_operations.stock_movements
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m22_guard_movement();
REVOKE ALL ON FUNCTION medicuria_operations.m22_guard_item() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_operations.m22_guard_movement() FROM PUBLIC;
COMMIT;
