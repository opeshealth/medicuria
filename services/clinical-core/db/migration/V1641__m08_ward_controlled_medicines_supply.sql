-- MEDICURIA V1641 (M08) - controlled medicines of a ward order stay with the pharmacy unless the hospital keeps them on the ward (owner, 28 December 2026).
-- 1. Rule medication.ward_controlled_from_department_stock, off as shipped: a controlled medicine prescribed for the ward is supplied by the pharmacy, as
--    before V1640, also while medication.ward_orders_from_department_stock is on. On: it comes from the stock of the department like the other medicines.
-- 2. medication_orders.controlled_from_department_stock: the rule in force when the order was written, stamped by the database and never changed. NULL = an
--    order written before V1641 (counts as off).
-- 3. Who supplies an order is then: DEPARTMENT_STOCK when the order is stamped so (V1640) and its medicine is not controlled or this stamp is on, else
--    PHARMACY. The services read exactly that (org.medicuria.medication.api.OrderSupply): the order event the pharmacy feed reads, the nurse's round and
--    the event of a dose given, which lowers the stock of the department.
-- 4. The rule medication.ward_orders_from_department_stock is on as shipped from here on, also where V1640 was applied while it still shipped off
--    (a hospital that chose a value keeps its choice: the catalogue only holds what counts when nothing was chosen).
-- The witness of a controlled medicine at the bedside and every other check of a prescription or a dose are unchanged.
-- No stored row changes. Grants: none needed (R061 grants the table, R1390 the function medication_name_is_controlled). Undo: U1641.
BEGIN;
SET LOCAL lock_timeout = '10s';
-- The catalogue is read as it stands and written again with the rule added, so a rule of another file is never lost, whatever the order.
CREATE TEMPORARY TABLE rules_before_v1641 ON COMMIT DROP AS SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue();
DO $add$
DECLARE body text;
BEGIN
 SELECT string_agg(format('(%L, %s)', rule_key, CASE WHEN default_on THEN 'true' ELSE 'false' END), E',\n  ' ORDER BY n) INTO STRICT body FROM (
  SELECT rule_key, (default_on OR rule_key = 'medication.ward_orders_from_department_stock') AS default_on, row_number() OVER () AS n
   FROM rules_before_v1641 WHERE rule_key NOT IN ('medication.ward_controlled_from_department_stock')
  UNION ALL VALUES ('medication.ward_controlled_from_department_stock', false, 100000)) x;
 EXECUTE 'CREATE OR REPLACE FUNCTION clinical_workflow_rule_catalogue() RETURNS TABLE(rule_key text, default_on boolean) LANGUAGE sql IMMUTABLE AS '
  || quote_literal(E'\n VALUES\n  ' || body || E'\n');
END
$add$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;
DO $same$
BEGIN
 IF EXISTS (SELECT rule_key, default_on FROM rules_before_v1641 EXCEPT SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue()) THEN
  RAISE EXCEPTION 'V1641 would drop or change a workflow rule';
 END IF;
END
$same$;

ALTER TABLE medication_orders ADD COLUMN controlled_from_department_stock boolean;
COMMENT ON COLUMN medication_orders.controlled_from_department_stock IS 'The rule medication.ward_controlled_from_department_stock when the order was written (V1641): a controlled medicine of a ward order comes from department stock only when true; NULL on orders before V1641';
-- The stamp of V1640 with the second rule. What the caller sent is ignored.
CREATE OR REPLACE FUNCTION medication_order_supply_source_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
BEGIN
 NEW.supply_source := 'PHARMACY';
 NEW.controlled_from_department_stock := false;
 IF NEW.category = 'INPATIENT' THEN
  IF clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'medication.ward_orders_from_department_stock') THEN
   NEW.supply_source := 'DEPARTMENT_STOCK';
   NEW.controlled_from_department_stock := clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'medication.ward_controlled_from_department_stock');
  END IF;
 END IF;
 RETURN NEW;
END $stamp$;
REVOKE ALL ON FUNCTION medication_order_supply_source_stamp() FROM PUBLIC;
-- The guard of V1640 with the new column: none of the three ever changes.
CREATE OR REPLACE FUNCTION medication_order_category_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF NEW.category IS DISTINCT FROM OLD.category THEN RAISE EXCEPTION 'the category of an order is immutable' USING ERRCODE = '23514'; END IF;
 IF NEW.supply_source IS DISTINCT FROM OLD.supply_source THEN RAISE EXCEPTION 'the supply source of an order is immutable' USING ERRCODE = '23514'; END IF;
 IF NEW.controlled_from_department_stock IS DISTINCT FROM OLD.controlled_from_department_stock THEN RAISE EXCEPTION 'the supply source of an order is immutable' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $guard$;
REVOKE ALL ON FUNCTION medication_order_category_guard() FROM PUBLIC;
COMMIT;
