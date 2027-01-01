-- MEDICURIA U1641 - takes V1641 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again.
-- It stops when the hospital decided about the rule, or when an order was written while controlled medicines came from department stock: without the
-- column nobody could tell that the pharmacy never received those orders.
-- The migrator's list (medicuria_migrator.applied) still names V1641 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout = '10s';
LOCK TABLE clinical_workflow_rules, clinical_workflow_rule_off_requests, medication_orders IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS (SELECT 1 FROM clinical_workflow_rules WHERE rule_key = 'medication.ward_controlled_from_department_stock')
    OR EXISTS (SELECT 1 FROM clinical_workflow_rule_off_requests WHERE rule_key = 'medication.ward_controlled_from_department_stock')
    OR EXISTS (SELECT 1 FROM medication_orders WHERE controlled_from_department_stock) THEN
  RAISE EXCEPTION 'an order was written with controlled medicines from department stock, or the hospital decided about the rule of V1641: keep V1641';
 END IF;
END $u$;
CREATE OR REPLACE FUNCTION medication_order_supply_source_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
BEGIN
 NEW.supply_source := 'PHARMACY';
 IF NEW.category = 'INPATIENT' THEN
  IF clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'medication.ward_orders_from_department_stock') THEN NEW.supply_source := 'DEPARTMENT_STOCK'; END IF;
 END IF;
 RETURN NEW;
END $stamp$;
REVOKE ALL ON FUNCTION medication_order_supply_source_stamp() FROM PUBLIC;
CREATE OR REPLACE FUNCTION medication_order_category_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF NEW.category IS DISTINCT FROM OLD.category THEN RAISE EXCEPTION 'the category of an order is immutable' USING ERRCODE = '23514'; END IF;
 IF NEW.supply_source IS DISTINCT FROM OLD.supply_source THEN RAISE EXCEPTION 'the supply source of an order is immutable' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $guard$;
REVOKE ALL ON FUNCTION medication_order_category_guard() FROM PUBLIC;
ALTER TABLE medication_orders DROP COLUMN controlled_from_department_stock;
-- The catalogue as it stands now, without the rule.
DO $drop$
DECLARE body text;
BEGIN
 SELECT string_agg(format('(%L, %s)', rule_key, CASE WHEN default_on THEN 'true' ELSE 'false' END), E',\n  ' ORDER BY n) INTO STRICT body FROM (
  SELECT rule_key, default_on, row_number() OVER () AS n FROM clinical_workflow_rule_catalogue()) x
  WHERE rule_key NOT IN ('medication.ward_controlled_from_department_stock');
 EXECUTE 'CREATE OR REPLACE FUNCTION clinical_workflow_rule_catalogue() RETURNS TABLE(rule_key text, default_on boolean) LANGUAGE sql IMMUTABLE AS '
  || quote_literal(E'\n VALUES\n  ' || body || E'\n');
END
$drop$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;
COMMIT;
