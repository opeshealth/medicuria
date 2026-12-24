-- MEDICURIA V1213 - M11 laboratory: may result lines be left empty (setting lab.emptyResultLinesAllowed).
-- A urine microscopy has 26 result lines. V143 asked for a verified value on every one before release. This hospital choice, ON by default, lets lines
-- stay empty when every ordered test has at least one verified line; empty lines are shown and printed as "Not reported". OFF keeps the V143 rule.
--
-- The choice in force is stamped on the order when it is requested, by this trigger and never by the caller, so a later change of the setting cannot
-- change what an order already in progress needs. Orders recorded before this migration keep the V143 rule they were requested under (stamp false).
-- Unchanged: a test of one line still needs its value, an ENTERED value still blocks release, a second qualified person still verifies every value, and
-- an unknown panel (recorded before V143) still never allows a first release.
-- No grant: lab_settings_versions and lab_orders already have table-wide SELECT and INSERT for the runtime role, which has no UPDATE on the stamp (R091).
BEGIN;
ALTER TABLE lab_settings_versions ADD COLUMN empty_lines_allowed boolean NOT NULL DEFAULT true;
COMMENT ON COLUMN lab_settings_versions.empty_lines_allowed IS 'lab.emptyResultLinesAllowed: true = a test may be released with empty lines when at least one line is verified; false = every line is needed';
ALTER TABLE lab_orders ADD COLUMN empty_lines_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN lab_orders.empty_lines_allowed IS 'lab.emptyResultLinesAllowed as it was when the order was requested; written by the database, never changed';

CREATE FUNCTION lab_orders_empty_lines_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
BEGIN
 IF TG_OP = 'INSERT' THEN
  NEW.empty_lines_allowed := coalesce((SELECT s.empty_lines_allowed FROM lab_settings_versions s
   WHERE s.tenant_id = NEW.tenant_id AND s.facility_id = NEW.facility_id ORDER BY s.version DESC LIMIT 1), true);
 ELSIF NEW.empty_lines_allowed IS DISTINCT FROM OLD.empty_lines_allowed THEN
  RAISE EXCEPTION 'the empty-line rule of an order is fixed when it is requested' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$stamp$;
REVOKE ALL ON FUNCTION lab_orders_empty_lines_stamp() FROM PUBLIC;
CREATE TRIGGER lab_orders_empty_lines_stamp BEFORE INSERT OR UPDATE ON lab_orders FOR EACH ROW EXECUTE FUNCTION lab_orders_empty_lines_stamp();

-- Same signature as V143, so its grant (R143) and the release guards that call it stay as they are.
CREATE OR REPLACE FUNCTION lab_panel_complete(t uuid,f uuid,o uuid,correction boolean DEFAULT false) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS (SELECT FROM lab_order_items i WHERE (i.tenant_id,i.facility_id,i.order_id)=(t,f,o))
 AND NOT EXISTS (
  SELECT FROM lab_order_items i JOIN lab_config_versions c
    ON (c.tenant_id,c.facility_id,c.config_id)=(i.tenant_id,i.facility_id,i.test_config_id)
   JOIN lab_orders d ON (d.tenant_id,d.facility_id,d.order_id)=(i.tenant_id,i.facility_id,i.order_id)
  WHERE (i.tenant_id,i.facility_id,i.order_id)=(t,f,o)
    AND CASE
     WHEN c.required_analytes IS NULL THEN NOT (correction AND EXISTS (
      SELECT FROM lab_results r WHERE (r.tenant_id,r.facility_id,r.order_id,r.test_code)=(t,f,o,i.test_code) AND r.status='VERIFIED'))
     -- empty lines allowed: one verified line of the test is enough
     WHEN d.empty_lines_allowed THEN NOT EXISTS (
      SELECT FROM lab_results r WHERE (r.tenant_id,r.facility_id,r.order_id,r.test_code)=(t,f,o,i.test_code)
       AND r.analyte_code=ANY(c.required_analytes) AND r.status='VERIFIED')
     ELSE EXISTS (
      SELECT FROM unnest(c.required_analytes) a WHERE NOT EXISTS (
       SELECT FROM lab_results r WHERE (r.tenant_id,r.facility_id,r.order_id,r.test_code,r.analyte_code)=(t,f,o,i.test_code,a)
        AND r.status='VERIFIED'))
    END)
 AND NOT EXISTS (SELECT FROM lab_results r WHERE (r.tenant_id,r.facility_id,r.order_id)=(t,f,o) AND r.status='ENTERED')
$$;
COMMIT;
