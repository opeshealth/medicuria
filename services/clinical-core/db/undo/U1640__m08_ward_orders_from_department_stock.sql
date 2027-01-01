-- MEDICURIA U1640 - takes V1640 back. Run by a person, never by the migrator, and only after the earlier clinical-core and pharmacy feed relay run again.
-- It stops when the hospital decided about the rule, or when an order is supplied from department stock: the pharmacy never received that order, and
-- without the column nobody could tell which orders those are.
-- The migrator's list (medicuria_migrator.applied) still names V1640 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout = '10s';
LOCK TABLE clinical_workflow_rules, clinical_workflow_rule_off_requests, medication_orders IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS (SELECT 1 FROM clinical_workflow_rules WHERE rule_key = 'medication.ward_orders_from_department_stock')
    OR EXISTS (SELECT 1 FROM clinical_workflow_rule_off_requests WHERE rule_key = 'medication.ward_orders_from_department_stock')
    OR EXISTS (SELECT 1 FROM medication_orders WHERE supply_source = 'DEPARTMENT_STOCK') THEN
  RAISE EXCEPTION 'an order is supplied from department stock, or the hospital decided about the rule of V1640: keep V1640';
 END IF;
END $u$;
DROP TRIGGER a_medication_order_supply_source_stamp ON medication_orders;
DROP FUNCTION medication_order_supply_source_stamp();
CREATE OR REPLACE FUNCTION medication_order_category_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF NEW.category IS DISTINCT FROM OLD.category THEN RAISE EXCEPTION 'the category of an order is immutable' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $guard$;
REVOKE ALL ON FUNCTION medication_order_category_guard() FROM PUBLIC;
ALTER TABLE medication_orders DROP COLUMN supply_source;
-- The catalogue as it stands now, without the rule.
DO $drop$
DECLARE body text;
BEGIN
 SELECT string_agg(format('(%L, %s)', rule_key, CASE WHEN default_on THEN 'true' ELSE 'false' END), E',\n  ' ORDER BY n) INTO STRICT body FROM (
  SELECT rule_key, default_on, row_number() OVER () AS n FROM clinical_workflow_rule_catalogue()) x
  WHERE rule_key NOT IN ('medication.ward_orders_from_department_stock');
 EXECUTE 'CREATE OR REPLACE FUNCTION clinical_workflow_rule_catalogue() RETURNS TABLE(rule_key text, default_on boolean) LANGUAGE sql IMMUTABLE AS '
  || quote_literal(E'\n VALUES\n  ' || body || E'\n');
END
$drop$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;
COMMIT;
