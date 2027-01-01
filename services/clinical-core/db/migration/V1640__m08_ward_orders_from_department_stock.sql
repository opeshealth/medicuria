-- MEDICURIA V1640 (M08) - medicines for an admitted patient come from the stock of the department, not from the pharmacy (owner, 28 December 2026).
-- 1. Rule medication.ward_orders_from_department_stock, ON by default (a dose given lowers the stock of the department by itself: clinical V1641, operations V1851; the administrator may switch it off in the control panel). On: an order written for the ward (category INPATIENT, V1240) is supplied from the stock the
--    department holds and never reaches the pharmacy. Off: every signed order reaches the pharmacy, as before V1640. An order to take home (DISCHARGE) and an
--    outpatient's order always go to the pharmacy.
-- 2. medication_orders.supply_source: PHARMACY or DEPARTMENT_STOCK. The database stamps it when the order is written, from the category and the rule in force, never
--    from what a writer sent, and it never changes: a later change of the rule only counts for new orders. NULL = an order written before V1640: the pharmacy has it.
--    The event medication.order.changed carries it, and the pharmacy feed leaves a DEPARTMENT_STOCK order out.
-- Nothing about the checks of a prescription or a dose changes (allergy, interaction, dose, witness of a controlled medicine).
-- No stored row changes. Grants: none needed (R061 grants the table). Undo: U1640.
BEGIN;
SET LOCAL lock_timeout = '10s';
-- The catalogue is read as it stands and written again with the rule added, so a rule of another file is never lost, whatever the order.
CREATE TEMPORARY TABLE rules_before_v1640 ON COMMIT DROP AS SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue();
DO $add$
DECLARE body text;
BEGIN
 SELECT string_agg(format('(%L, %s)', rule_key, CASE WHEN default_on THEN 'true' ELSE 'false' END), E',\n  ' ORDER BY n) INTO STRICT body FROM (
  SELECT rule_key, default_on, row_number() OVER () AS n FROM rules_before_v1640 WHERE rule_key NOT IN ('medication.ward_orders_from_department_stock')
  UNION ALL VALUES ('medication.ward_orders_from_department_stock', true, 100000)) x;
 EXECUTE 'CREATE OR REPLACE FUNCTION clinical_workflow_rule_catalogue() RETURNS TABLE(rule_key text, default_on boolean) LANGUAGE sql IMMUTABLE AS '
  || quote_literal(E'\n VALUES\n  ' || body || E'\n');
END
$add$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;
DO $same$
BEGIN
 IF EXISTS (SELECT rule_key, default_on FROM rules_before_v1640 EXCEPT SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue()) THEN
  RAISE EXCEPTION 'V1640 would drop or change a workflow rule';
 END IF;
END
$same$;

ALTER TABLE medication_orders ADD COLUMN supply_source text CONSTRAINT medication_orders_supply_source_check
 CHECK (supply_source IS NULL OR supply_source = 'PHARMACY' OR (supply_source = 'DEPARTMENT_STOCK' AND category IS NOT DISTINCT FROM 'INPATIENT'));
COMMENT ON COLUMN medication_orders.supply_source IS 'Where the medicine of this order comes from: PHARMACY, or DEPARTMENT_STOCK for a ward order while the rule medication.ward_orders_from_department_stock is on (V1640); NULL on orders before V1640';
-- What the caller sent is ignored: the value follows the category of the row and the rule of the hospital.
CREATE FUNCTION medication_order_supply_source_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
BEGIN
 NEW.supply_source := 'PHARMACY';
 IF NEW.category = 'INPATIENT' THEN
  IF clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'medication.ward_orders_from_department_stock') THEN NEW.supply_source := 'DEPARTMENT_STOCK'; END IF;
 END IF;
 RETURN NEW;
END $stamp$;
REVOKE ALL ON FUNCTION medication_order_supply_source_stamp() FROM PUBLIC;
CREATE TRIGGER a_medication_order_supply_source_stamp BEFORE INSERT ON medication_orders FOR EACH ROW EXECUTE FUNCTION medication_order_supply_source_stamp();
-- The V1240 guard with the new column: neither the category nor the source of an order ever changes.
CREATE OR REPLACE FUNCTION medication_order_category_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF NEW.category IS DISTINCT FROM OLD.category THEN RAISE EXCEPTION 'the category of an order is immutable' USING ERRCODE = '23514'; END IF;
 IF NEW.supply_source IS DISTINCT FROM OLD.supply_source THEN RAISE EXCEPTION 'the supply source of an order is immutable' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $guard$;
REVOKE ALL ON FUNCTION medication_order_category_guard() FROM PUBLIC;
COMMIT;
