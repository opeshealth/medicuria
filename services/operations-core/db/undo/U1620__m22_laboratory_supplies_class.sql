-- MEDICURIA U1620 (operations-core) - takes V1620 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- An item of the class could no longer be changed afterwards: with one stored this file stops and changes nothing.
-- The migrator's list (medicuria_migrator.applied) still names V1620 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
-- Row-level security would hide rows from the check: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.items WHERE module_id='M22' AND fields->>'stockClass'='LABORATORY_SUPPLIES')
 THEN RAISE EXCEPTION 'items are recorded in this class: keep V1620'; END IF;
END $u$;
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
COMMIT;
