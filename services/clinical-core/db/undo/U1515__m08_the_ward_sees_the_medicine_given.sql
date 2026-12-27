-- MEDICURIA U1515 - takes V1515 back. Run by a person, after the earlier clinical-core runs again. It stops when a hand-over names another medicine: that record stays.
BEGIN;
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS (SELECT 1 FROM medication_release_handovers WHERE given_display IS NOT NULL) THEN RAISE EXCEPTION 'hand-overs name the medicine given: keep V1515'; END IF;
END $u$;
CREATE OR REPLACE FUNCTION medication_dose_is_controlled(t uuid, dose uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path = public, pg_temp AS $c$
 SELECT EXISTS (SELECT 1 FROM medication_order_doses d
  JOIN medication_orders o ON o.tenant_id = d.tenant_id AND o.order_id = d.order_id
  JOIN medication_order_versions v ON v.tenant_id = o.tenant_id AND v.order_id = o.order_id AND v.version = o.current_version
  WHERE d.tenant_id = t AND d.dose_id = dose AND (COALESCE(v.controlled, false) OR medication_name_is_controlled(v.medication_display)))
$c$;
CREATE OR REPLACE FUNCTION medication_dose_on_witness_list(t uuid, dose uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path = public, pg_temp AS $c$
 SELECT EXISTS (SELECT 1 FROM medication_order_doses d
  JOIN medication_orders o ON o.tenant_id = d.tenant_id AND o.order_id = d.order_id
  JOIN medication_order_versions v ON v.tenant_id = o.tenant_id AND v.order_id = o.order_id AND v.version = o.current_version
  WHERE d.tenant_id = t AND d.dose_id = dose AND medication_name_on_witness_list(o.tenant_id, o.facility_id, v.medication_display))
$c$;
DROP FUNCTION medication_given_product(uuid,uuid);
ALTER TABLE medication_release_handovers DROP CONSTRAINT medication_handover_given_complete, DROP COLUMN given_display, DROP COLUMN given_dose_value, DROP COLUMN given_dose_unit_code;
COMMIT;
